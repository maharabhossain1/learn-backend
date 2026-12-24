'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { MessageSquare, Power, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Mesh } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type Vec3 = [number, number, number];
type ServerId = 'A' | 'B';

const NAMES = ['Alice', 'Bob', 'Chen', 'Dana', 'Eve', 'Femi'];
const CLIENT_POS: Vec3[] = NAMES.map((_, i) => [-4.8, 1.9 - i * 0.76, 0]);
const LB: Vec3 = [-1.6, 0, 0];
const SERVER_POS: Record<ServerId, Vec3> = { A: [1.7, 1.25, 0], B: [1.7, -1.25, 0] };
const REDIS: Vec3 = [4.6, 0, 0];
const SERVER_COLOR: Record<ServerId, string> = { A: SCENE_COLORS.accent, B: SCENE_COLORS.violet };
const INITIAL: ServerId[] = ['A', 'B', 'A', 'B', 'A', 'B']; // round-robin at connect time
const PHASE_MS = 1100;
const MAX_PARTICLES = 7;

type Delivery = 'got' | 'missed' | null;

function msgText(phase: number, from: ServerId, to: ServerId): string {
  if (phase === 0) return `Alice sends "hi" up her socket to server ${from}…`;
  if (phase === 1)
    return `Server ${from} pushes the message down every socket it holds — no request from the receivers needed.`;
  if (phase === 2)
    return `Server ${from} published to Redis; Redis fans it out to server ${to}, a subscriber.`;
  return `Server ${to} pushes it down its own sockets.`;
}

const pipe = (i: number, s: ServerId): Vec3[] => [CLIENT_POS[i], LB, SERVER_POS[s]];
const reverse = (p: Vec3[]) => [...p].reverse();

function along(points: Vec3[], t: number): Vec3 {
  const lens = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let d = t * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const k = lens[i] === 0 ? 1 : Math.min(1, d / lens[i]);
      const a = points[i];
      const b = points[i + 1];
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
    d -= lens[i];
  }
  return points[points.length - 1];
}

function Particles({
  paths,
  phaseKey,
  color,
  reducedMotion,
}: {
  paths: Vec3[][];
  phaseKey: string;
  color: string;
  reducedMotion: boolean;
}) {
  const refs = useRef<Array<Mesh | null>>([]);
  const progress = useRef({ key: '', t: 0 });
  useFrame((_, dt) => {
    const p = progress.current;
    if (p.key !== phaseKey) {
      p.key = phaseKey;
      p.t = 0;
    }
    p.t = reducedMotion ? 1 : Math.min(1, p.t + dt / ((PHASE_MS * 0.85) / 1000));
    refs.current.forEach((m, i) => {
      if (!m) return;
      const path = paths[i];
      m.visible = !!path;
      if (path) m.position.set(...along(path, p.t));
    });
  });
  return Array.from({ length: MAX_PARTICLES }, (_, i) => (
    <mesh
      key={i}
      ref={el => {
        refs.current[i] = el;
      }}
      visible={false}
    >
      <sphereGeometry args={[0.11, 14, 10]} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={2.2}
        toneMapped={false}
      />
    </mesh>
  ));
}

function Box({
  pos,
  color,
  size,
  dim = false,
}: {
  pos: Vec3;
  color: string;
  size: Vec3;
  dim?: boolean;
}) {
  return (
    <mesh position={pos}>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={dim ? 0.02 : 0.25}
        transparent
        opacity={dim ? 0.1 : 0.35}
        depthWrite={false}
      />
      <Edges color={dim ? SCENE_COLORS.border : color} />
    </mesh>
  );
}

export default function WebSocketScaleScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [assign, setAssign] = useState<ServerId[]>(INITIAL);
  const [pubsub, setPubsub] = useState(false);
  const [msgPhase, setMsgPhase] = useState<number | null>(null);
  const [restartPhase, setRestartPhase] = useState<number | null>(null);
  const [delivery, setDelivery] = useState<Delivery[]>(NAMES.map(() => null));
  const [status, setStatus] = useState(
    'Six chat clients in #general, spread round-robin over two WebSocket servers. Each holds an open socket only to its own server.',
  );

  const onServer = (s: ServerId) => assign.flatMap((a, i) => (a === s ? [i] : []));
  const sender = 0;
  const senderServer = assign[sender];
  const other: ServerId = senderServer === 'A' ? 'B' : 'A';

  // Paths travelled in each phase of a chat message.
  const msgPaths: Vec3[][][] = [
    [pipe(sender, senderServer)],
    [
      ...onServer(senderServer)
        .filter(i => i !== sender)
        .map(i => reverse(pipe(i, senderServer))),
      ...(pubsub ? [[SERVER_POS[senderServer], REDIS]] : []),
    ],
    pubsub ? [[REDIS, SERVER_POS[other]]] : [],
    pubsub ? onServer(other).map(i => reverse(pipe(i, other))) : [],
  ];
  const lastMsgPhase = pubsub ? 3 : 1;

  useEffect(() => {
    if (msgPhase === null || !inView) return;
    const t = setTimeout(
      () => {
        if (msgPhase < lastMsgPhase) return setMsgPhase(msgPhase + 1);
        const result = assign.map((s, i) =>
          i === sender ? null : s === senderServer || pubsub ? 'got' : 'missed',
        );
        setDelivery(result);
        setMsgPhase(null);
        const missed = result.filter(r => r === 'missed').length;
        setStatus(
          missed > 0
            ? `${missed} people in #general never saw it. Server ${senderServer} pushed only down the sockets it holds; server ${other} never heard about the message. Turn on Redis pub/sub and send again.`
            : pubsub
              ? `Everyone got it. Server ${senderServer} published to Redis, every server is subscribed, and each one pushes to its own sockets — no client sent a request to receive it.`
              : `Everyone got it — but only because every socket now happens to live on server ${senderServer}. As soon as connections spread out again, messages go missing.`,
        );
      },
      reducedMotion ? PHASE_MS * 1.4 : PHASE_MS,
    );
    return () => clearTimeout(t);
  }, [msgPhase, inView, reducedMotion, lastMsgPhase, assign, senderServer, other, pubsub]);

  useEffect(() => {
    if (restartPhase === null || !inView) return;
    const t = setTimeout(
      () => {
        if (restartPhase === 0) {
          setAssign(a => a.map(() => 'A'));
          setRestartPhase(1);
          setStatus(
            'The orphaned clients reconnect with backoff. Server B is still down, so the load balancer sends every new handshake to A.',
          );
        } else {
          setRestartPhase(null);
          setStatus(
            'Server B is back — with zero connections. WebSockets are long-lived, so nothing rebalances until clients disconnect again. A carries all six.',
          );
        }
      },
      reducedMotion ? PHASE_MS * 1.6 : PHASE_MS * 1.4,
    );
    return () => clearTimeout(t);
  }, [restartPhase, inView, reducedMotion]);

  const busy = msgPhase !== null || restartPhase !== null;
  const bDown = restartPhase !== null;
  const particlePaths =
    msgPhase !== null
      ? msgPaths[msgPhase]
      : restartPhase === 1
        ? assign.flatMap((s, i) => (INITIAL[i] === 'B' ? [pipe(i, 'A')] : []))
        : [];

  return (
    <>
      <SceneCanvas camera={{ position: [0, 0.6, 9.4], fov: 44 }} target={[0, 0, 0]}>
        {NAMES.map((name, i) => {
          const s = assign[i];
          const broken = bDown && s === 'B';
          const d = delivery[i];
          return (
            <group key={name}>
              <Box pos={CLIENT_POS[i]} color={SCENE_COLORS.text} size={[0.42, 0.42, 0.42]} />
              <Line
                points={pipe(i, s)}
                color={broken ? SCENE_COLORS.danger : SERVER_COLOR[s]}
                lineWidth={broken ? 1 : 2}
                dashed={broken}
                dashSize={0.12}
                gapSize={0.1}
                transparent
                opacity={broken ? 0.7 : 0.45}
              />
              <Label3D position={[CLIENT_POS[i][0] - 0.35, CLIENT_POS[i][1], 0]}>
                <span className="block -translate-x-1/2 text-right">
                  {name}
                  <span className="ml-1 text-[10px]" style={{ color: SERVER_COLOR[s] }}>
                    →{s}
                  </span>
                  {broken && <span className="block text-[10px] text-danger">close 1006</span>}
                  {d && !broken && (
                    <span
                      className={`block text-[10px] ${d === 'got' ? 'text-success' : 'text-danger'}`}
                    >
                      {d === 'got' ? '✓ got it' : '✗ missed'}
                    </span>
                  )}
                  {i === sender && <span className="block text-[10px] text-warning">sender</span>}
                </span>
              </Label3D>
            </group>
          );
        })}
        <Box pos={LB} color={SCENE_COLORS.cyan} size={[0.5, 1.6, 0.6]} />
        <Label3D position={[LB[0], LB[1] - 0.95, 0]} align="below">
          <span className="text-muted-foreground">load balancer</span>
        </Label3D>
        {(['A', 'B'] as const).map(s => {
          const down = s === 'B' && bDown;
          return (
            <group key={s}>
              <Box
                pos={SERVER_POS[s]}
                color={down ? SCENE_COLORS.danger : SERVER_COLOR[s]}
                size={[1.1, 0.8, 0.8]}
                dim={down}
              />
              <Label3D
                position={[SERVER_POS[s][0], SERVER_POS[s][1] + (s === 'A' ? 0.5 : -0.5), 0]}
                align={s === 'A' ? 'above' : 'below'}
              >
                <span style={{ color: down ? SCENE_COLORS.danger : SERVER_COLOR[s] }}>
                  Server {s}
                  <span className="ml-1.5 text-[10px] text-muted-foreground">
                    {down ? 'restarting…' : `${onServer(s).length} sockets`}
                  </span>
                </span>
              </Label3D>
              <Line
                points={[SERVER_POS[s], REDIS]}
                color={pubsub ? SCENE_COLORS.danger : SCENE_COLORS.border}
                lineWidth={pubsub ? 1.5 : 1}
                dashed={!pubsub}
                dashSize={0.1}
                gapSize={0.12}
                transparent
                opacity={pubsub ? 0.6 : 0.3}
              />
            </group>
          );
        })}
        <Box pos={REDIS} color={SCENE_COLORS.danger} size={[0.8, 0.8, 0.8]} dim={!pubsub} />
        <Label3D position={[REDIS[0], REDIS[1] - 0.55, 0]} align="below">
          <span className={pubsub ? 'text-danger' : 'text-muted-foreground/60'}>
            Redis pub/sub
            <span className="block text-center text-[10px] text-muted-foreground">
              {pubsub ? 'both servers subscribed' : '(off)'}
            </span>
          </span>
        </Label3D>
        <Particles
          paths={particlePaths}
          phaseKey={`${msgPhase}-${restartPhase}`}
          color={restartPhase === 1 ? SCENE_COLORS.cyan : SCENE_COLORS.warning}
          reducedMotion={reducedMotion}
        />
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            setDelivery(NAMES.map(() => null));
            setMsgPhase(0);
          }}
          disabled={busy}
        >
          <MessageSquare className="size-3.5" />
          Alice sends to #general
        </SceneButton>
        <SceneButton onClick={() => setPubsub(p => !p)} active={pubsub} disabled={busy}>
          Redis pub/sub
        </SceneButton>
        <SceneButton
          onClick={() => {
            setDelivery(NAMES.map(() => null));
            setRestartPhase(0);
            setStatus(
              'Deploy: server B restarts. Its sockets die without a CLOSE frame — the browsers report close code 1006.',
            );
          }}
          disabled={busy || assign.every(s => s === 'A')}
        >
          <Power className="size-3.5" />
          Restart server B
        </SceneButton>
        <SceneButton
          onClick={() => {
            setAssign(INITIAL);
            setPubsub(false);
            setMsgPhase(null);
            setRestartPhase(null);
            setDelivery(NAMES.map(() => null));
            setStatus('Reset: connections spread round-robin again.');
          }}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <p className="min-w-0 basis-full text-sm text-secondary-foreground" aria-live="polite">
          {msgPhase === null ? status : msgText(msgPhase, senderServer, other)}
        </p>
      </SceneControls>
    </>
  );
}
