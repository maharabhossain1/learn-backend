'use client';

import { Edges, Line } from '@react-three/drei';
import { Clock, CornerDownLeft, Laptop, RotateCcw, ShieldAlert, Waypoints } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  Device,
  type Hop,
  HOSTS,
  type HostId,
  HOP_MS,
  Packet,
  PUBLIC_IP,
  ROUTER,
  type Row,
  SERVER,
  SERVER_POS,
  SRC_PORT,
  STRANGER,
  STRANGER_POS,
  TABLE_X,
  TABLE_Y,
} from '@/components/features/learn/three/nat-firewalls/parts';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

export default function NatTableScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [rows, setRows] = useState<Row[]>([]);
  const [nextPort, setNextPort] = useState(61001);
  const [lastConn, setLastConn] = useState<{ host: HostId; pub: string } | null>(null);
  const [forward, setForward] = useState(false);
  const [lit, setLit] = useState<string | null>(null);
  const [hops, setHops] = useState<Hop[] | null>(null);
  const [hopIndex, setHopIndex] = useState(0);
  const [runId, setRunId] = useState(0);
  const [status, setStatus] = useState(
    'A private LAN behind one public IP. The conntrack table above the router is empty — nothing has gone out yet.',
  );

  const hop = hops?.[hopIndex] ?? null;
  const mapping = (h: HostId) => rows.find(r => r.key === h);

  useEffect(() => {
    if (!hops || !inView) return;
    const t = setTimeout(
      () => {
        hops[hopIndex].done?.();
        if (hopIndex < hops.length - 1) setHopIndex(i => i + 1);
        else {
          setStatus(hops[hopIndex].text);
          setHops(null);
        }
      },
      reducedMotion ? HOP_MS * 1.5 : HOP_MS,
    );
    return () => clearTimeout(t);
  }, [hops, hopIndex, inView, reducedMotion]);

  const run = (h: Hop[]) => {
    setLit(null);
    setHops(h);
    setHopIndex(0);
    setRunId(r => r + 1);
  };

  const connect = (h: HostId) => {
    const existing = mapping(h);
    const pub = existing ? existing.pub : `${PUBLIC_IP}:${nextPort}`;
    const inside = `${HOSTS[h].ip}:${SRC_PORT}`;
    run([
      {
        from: HOSTS[h].pos,
        to: ROUTER,
        src: inside,
        dst: SERVER,
        tone: 'out',
        text: `${HOSTS[h].name} sends from its private address. On the internet, 192.168.x.x means nothing.`,
        done: () => {
          if (!existing) {
            setRows(r => [...r, { key: h, inside, pub }]);
            setNextPort(p => p + 1);
          }
          setLit(h);
          setLastConn({ host: h, pub });
        },
      },
      {
        from: ROUTER,
        to: ROUTER,
        src: pub,
        dst: SERVER,
        tone: 'rewrite',
        text: `The router swaps the source for ${pub} and writes the mapping into its table.`,
      },
      {
        from: ROUTER,
        to: SERVER_POS,
        src: pub,
        dst: SERVER,
        tone: 'out',
        text:
          rows.length > 0 && !existing
            ? `Both laptops used source port ${SRC_PORT}, but the router gave them different public ports — that's how replies can be told apart.`
            : `The server only ever sees ${PUBLIC_IP}. It has no idea ${HOSTS[h].name} exists.`,
      },
    ]);
  };

  const reply = () => {
    if (!lastConn) return;
    const m = mapping(lastConn.host);
    const pub = lastConn.pub;
    const first: Hop = {
      from: SERVER_POS,
      to: ROUTER,
      src: SERVER,
      dst: pub,
      tone: 'in',
      text: 'The reply is addressed to the only address the server saw: the router.',
      done: () => setLit(m ? m.key : null),
    };
    run(
      m
        ? [
            first,
            {
              from: ROUTER,
              to: ROUTER,
              src: SERVER,
              dst: m.inside,
              tone: 'rewrite',
              text: `Table lookup: ${pub} → ${m.inside}. The router rewrites the destination.`,
            },
            {
              from: ROUTER,
              to: HOSTS[lastConn.host].pos,
              src: SERVER,
              dst: m.inside,
              tone: 'in',
              text: `Delivered to ${HOSTS[lastConn.host].name}. Both ends think they are talking directly.`,
            },
          ]
        : [
            first,
            {
              from: ROUTER,
              to: [ROUTER[0] + 1.2, ROUTER[1], 0],
              src: SERVER,
              dst: pub,
              tone: 'drop',
              text: `The mapping expired while the connection sat idle, so the reply is dropped. The app later sees a timeout or "connection reset" — keepalives or pool recycling prevent this.`,
            },
          ],
    );
  };

  const stranger = () => {
    const dst = `${PUBLIC_IP}:3000`;
    const first: Hop = {
      from: STRANGER_POS,
      to: ROUTER,
      src: STRANGER,
      dst,
      tone: 'in',
      text: 'Someone on the internet sends a brand-new packet to your public IP, port 3000.',
      done: () => setLit(forward ? 'fwd' : null),
    };
    run(
      forward
        ? [
            first,
            {
              from: ROUTER,
              to: ROUTER,
              src: STRANGER,
              dst: `${HOSTS.dev.ip}:3000`,
              tone: 'rewrite',
              text: `The static port-forward row matches: destination rewritten to ${HOSTS.dev.ip}:3000.`,
            },
            {
              from: ROUTER,
              to: HOSTS.dev.pos,
              src: STRANGER,
              dst: `${HOSTS.dev.ip}:3000`,
              tone: 'in',
              text: 'The static port-forward rule matched, so this unsolicited packet gets in — and so will everyone else’s. Only forward what you mean to expose.',
            },
          ]
        : [
            first,
            {
              from: ROUTER,
              to: [ROUTER[0] + 1.2, ROUTER[1] - 0.3, 0],
              src: STRANGER,
              dst,
              tone: 'drop',
              text: 'Unsolicited inbound packet: no table row matches :3000, so the router has nowhere to send it. NAT only lets in replies to conversations started from inside.',
            },
          ],
    );
  };

  const busy = hops !== null;
  const allRows: Row[] = [
    ...(forward
      ? [{ key: 'fwd', inside: `${HOSTS.dev.ip}:3000`, pub: `${PUBLIC_IP}:3000`, fwd: true }]
      : []),
    ...rows,
  ];

  return (
    <>
      <SceneCanvas camera={{ position: [-0.3, 1.1, 9.4], fov: 45 }} target={[-0.1, 0.45, 0]}>
        {/* the private LAN */}
        <mesh position={[-3.6, -0.25, 0]}>
          <boxGeometry args={[4.4, 3.6, 2]} />
          <meshStandardMaterial
            color={SCENE_COLORS.success}
            transparent
            opacity={0.04}
            depthWrite={false}
          />
          <Edges color={SCENE_COLORS.success} />
        </mesh>
        <Label3D position={[-3.6, -2.05, 1]} align="below">
          <span className="text-success/80">private LAN 192.168.1.0/24 · not routable</span>
        </Label3D>
        <Label3D position={[2.4, -2.05, 1]} align="below">
          <span className="text-muted-foreground">public internet</span>
        </Label3D>
        {(['A', 'B', 'dev'] as const).map(id => (
          <group key={id}>
            <Device pos={HOSTS[id].pos} color={SCENE_COLORS.text} />
            <Label3D position={[HOSTS[id].pos[0] + 0.5, HOSTS[id].pos[1], 0]}>
              <span className="block translate-x-1/2">
                {HOSTS[id].name}
                <span className="block text-[10px] text-muted-foreground">{HOSTS[id].ip}</span>
              </span>
            </Label3D>
          </group>
        ))}
        <Device pos={ROUTER} color={SCENE_COLORS.warning} size={[0.55, 1.1, 0.9]} />
        <Label3D position={[ROUTER[0], ROUTER[1] - 0.65, 0]} align="below">
          <span className="block text-center text-warning">
            NAT router
            <span className="block text-[10px] text-muted-foreground">public {PUBLIC_IP}</span>
          </span>
        </Label3D>
        <Device pos={SERVER_POS} color={SCENE_COLORS.accent} />
        <Label3D position={[SERVER_POS[0], SERVER_POS[1] + 0.35, 0]} align="above">
          <span className="text-accent">server {SERVER}</span>
        </Label3D>
        <Device pos={STRANGER_POS} color={SCENE_COLORS.danger} />
        <Label3D position={[STRANGER_POS[0], STRANGER_POS[1] - 0.35, 0]} align="below">
          <span className="text-danger">stranger {STRANGER.split(':')[0]}</span>
        </Label3D>
        {/* conntrack table: one slab per mapping, stacked above the router */}
        <Line
          points={[
            [ROUTER[0], ROUTER[1] + 0.55, 0],
            [ROUTER[0], TABLE_Y, 0],
          ]}
          color={SCENE_COLORS.warning}
          lineWidth={1}
          dashed
          dashSize={0.08}
          gapSize={0.08}
          transparent
          opacity={0.5}
        />
        <Label3D position={[TABLE_X, TABLE_Y + allRows.length * 0.42 + 0.05, 0]} align="above">
          <span className="text-[10px] text-muted-foreground">
            conntrack table {allRows.length === 0 && '(empty)'}
          </span>
        </Label3D>
        {allRows.map((r, i) => (
          <group key={r.key} position={[TABLE_X, TABLE_Y + i * 0.42 + 0.2, 0]}>
            <mesh>
              <boxGeometry args={[4.3, 0.34, 0.6]} />
              <meshStandardMaterial
                color={r.fwd ? SCENE_COLORS.violet : SCENE_COLORS.warning}
                emissive={r.fwd ? SCENE_COLORS.violet : SCENE_COLORS.warning}
                emissiveIntensity={lit === r.key ? 0.5 : 0.08}
                transparent
                opacity={lit === r.key ? 0.3 : 0.12}
                toneMapped
                depthWrite={false}
              />
            </mesh>
            <Label3D position={[0, 0, 0.32]}>
              <span className="text-[10px]">
                {r.inside} ↔ :{r.pub.split(':')[1]}
                <span className="ml-1.5 text-muted-foreground">
                  {r.fwd ? 'static forward' : 'outbound'}
                </span>
              </span>
            </Label3D>
          </group>
        ))}
        <Packet hop={hop} hopKey={runId * 10 + hopIndex} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton onClick={() => connect('A')} disabled={busy}>
          <Laptop className="size-3.5" />A → server
        </SceneButton>
        <SceneButton onClick={() => connect('B')} disabled={busy}>
          <Laptop className="size-3.5" />B → server
        </SceneButton>
        <SceneButton onClick={reply} disabled={busy || !lastConn}>
          <CornerDownLeft className="size-3.5" />
          Server replies{lastConn ? ` to ${lastConn.host}` : ''}
        </SceneButton>
        <SceneButton onClick={stranger} disabled={busy}>
          <ShieldAlert className="size-3.5" />
          Stranger → :3000
        </SceneButton>
        <SceneButton onClick={() => setForward(f => !f)} active={forward} disabled={busy}>
          <Waypoints className="size-3.5" />
          Port-forward :3000
        </SceneButton>
        <SceneButton
          onClick={() => {
            setRows([]);
            setLit(null);
            setStatus(
              'Ten idle minutes later: the outbound entries timed out and were deleted. Static forwards stay. Now try “Server replies”.',
            );
          }}
          disabled={busy || rows.length === 0}
        >
          <Clock className="size-3.5" />
          Idle 10 min
        </SceneButton>
        <SceneButton
          onClick={() => {
            setHops(null);
            setRows([]);
            setNextPort(61001);
            setLastConn(null);
            setForward(false);
            setLit(null);
            setStatus('Reset: empty table.');
          }}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <p className="min-w-0 basis-full text-sm text-secondary-foreground" aria-live="polite">
          {hop ? hop.text : status}
        </p>
      </SceneControls>
    </>
  );
}
