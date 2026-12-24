'use client';

import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { DoubleSide, type Mesh, MathUtils } from 'three';

import {
  buildSchedule,
  type Mode,
  type Schedule,
  STREAMS,
  type StreamId,
  summary,
  TRAVEL,
} from '@/components/features/learn/three/http/schedule';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

const TUBE_L = -3.4;
const TUBE_R = 3.4;
const GAP = 0.26;
const SERVER_BIN_X = 3.95;
const BROWSER_BIN_X = -3.95;
const HELD_X = -3.1;
const HELD_Y = 0.85;
const ROW_Y: Record<StreamId, number> = { report: 0.7, css: 0, js: -0.7 };
const LANE_Y: Record<StreamId, number> = { report: 0.17, css: 0, js: -0.17 };
const COLOR = Object.fromEntries(STREAMS.map(s => [s.id, s.color])) as Record<StreamId, string>;

const TUBE_TEXT: Record<Mode, string> = {
  h1: '1 TCP connection · one response at a time',
  h2: '1 TCP connection · bytes handed over strictly in order',
  h3: '1 QUIC connection (UDP) · each stream ordered on its own',
};

function Frames({
  schedule,
  mode,
  clockRef,
  reducedMotion,
}: {
  schedule: Schedule;
  mode: Mode;
  clockRef: RefObject<number>;
  reducedMotion: boolean;
}) {
  const refs = useRef<Array<Mesh | null>>([]);
  const lostRef = useRef<Mesh>(null);

  useFrame((_, dt) => {
    const t = clockRef.current;
    const k = reducedMotion ? 1 : 1 - Math.exp(-14 * dt);
    schedule.frames.forEach((f, i) => {
      const m = refs.current[i];
      if (!m) return;
      const row = ROW_Y[f.stream];
      let x = SERVER_BIN_X + f.idx * GAP;
      let y = row;
      let visible = true;
      if (t < f.depart) {
        if (f.retransmit) visible = schedule.lostAt !== null && t >= schedule.lostAt;
      } else if (f.lost && t >= f.depart + TRAVEL / 2) {
        visible = false;
      } else if (t < f.arrive) {
        const p = (t - f.depart) / TRAVEL;
        m.position.set(TUBE_R - p * (TUBE_R - TUBE_L), mode === 'h3' ? LANE_Y[f.stream] : 0, 0);
        m.visible = true;
        return;
      } else if (t < f.deliver) {
        x = HELD_X + f.heldSlot * GAP;
        y = HELD_Y;
      } else {
        x = BROWSER_BIN_X - f.idx * GAP;
      }
      m.visible = visible;
      m.position.x = MathUtils.lerp(m.position.x, x, k);
      m.position.y = MathUtils.lerp(m.position.y, y, k);
      m.position.z = 0;
    });
    if (lostRef.current) {
      const { lostAt, retransmitArrive } = schedule;
      lostRef.current.visible =
        lostAt !== null && retransmitArrive !== null && t >= lostAt && t < retransmitArrive;
    }
  });

  return (
    <>
      {schedule.frames.map((f, i) => (
        <mesh
          key={f.key}
          ref={el => {
            refs.current[i] = el;
          }}
          position={[SERVER_BIN_X + f.idx * GAP, ROW_Y[f.stream], 0]}
        >
          <boxGeometry args={[0.19, 0.19, 0.19]} />
          <meshStandardMaterial
            color={COLOR[f.stream]}
            emissive={COLOR[f.stream]}
            emissiveIntensity={f.retransmit ? 1.8 : 0.9}
            toneMapped={!f.retransmit}
          />
        </mesh>
      ))}
      <mesh ref={lostRef} position={[0, 0, 0]} visible={false}>
        <octahedronGeometry args={[0.2]} />
        <meshStandardMaterial
          color={SCENE_COLORS.danger}
          emissive={SCENE_COLORS.danger}
          emissiveIntensity={2}
          toneMapped={false}
        />
      </mesh>
    </>
  );
}

export default function HttpMultiplexScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [mode, setMode] = useState<Mode>('h1');
  const [slow, setSlow] = useState(true);
  const [loss, setLoss] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [shownT, setShownT] = useState(0);
  const clockRef = useRef(0);
  const schedule = buildSchedule(mode, slow, loss);

  useEffect(() => {
    if (!playing || !inView) return;
    // Wall-clock driven, so playback speed doesn't depend on the frame rate.
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      clockRef.current = Math.min(schedule.end, clockRef.current + (now - last) / 1000);
      last = now;
      setShownT(clockRef.current);
      if (clockRef.current >= schedule.end) setPlaying(false);
    }, 50);
    return () => clearInterval(id);
  }, [playing, inView, schedule.end]);

  const jump = (t: number) => {
    clockRef.current = t;
    setShownT(t);
  };
  const reconfigure = (fn: () => void) => {
    fn();
    setPlaying(false);
    jump(0);
  };
  const held = schedule.frames.some(
    f => f.heldSlot >= 0 && shownT >= f.arrive && shownT < f.deliver,
  );
  const finished = shownT >= schedule.end - 1e-6;

  return (
    <>
      <SceneCanvas camera={{ position: [-0.5, 1.2, 8.4], fov: 40 }} target={[-0.5, 0.2, 0]}>
        {/* the connection */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.34, 0.34, TUBE_R - TUBE_L, 24, 1, true]} />
          <meshStandardMaterial
            color={mode === 'h3' ? SCENE_COLORS.success : SCENE_COLORS.accent}
            transparent
            opacity={0.12}
            depthWrite={false}
            side={DoubleSide}
          />
        </mesh>
        {mode === 'h3' &&
          STREAMS.map(s => (
            <Line
              key={s.id}
              points={[
                [TUBE_L, LANE_Y[s.id], 0],
                [TUBE_R, LANE_Y[s.id], 0],
              ]}
              color={s.color}
              lineWidth={1}
              transparent
              opacity={0.35}
            />
          ))}
        <Label3D position={[0, -0.9, 0]} align="below">
          <span className="text-muted-foreground">{TUBE_TEXT[mode]}</span>
        </Label3D>
        <Label3D position={[0, 1.55, 0]} align="above">
          <span className="text-muted-foreground tabular-nums">t = {shownT.toFixed(1)}</span>
        </Label3D>
        <Label3D position={[SERVER_BIN_X + 0.6, 1.25, 0]} align="above">
          <span className="text-muted-foreground">SERVER · response frames</span>
        </Label3D>
        <Label3D position={[BROWSER_BIN_X - 0.6, 1.25, 0]} align="above">
          <span className="text-muted-foreground">BROWSER · received</span>
        </Label3D>
        <Label3D position={[HELD_X + 0.55, HELD_Y + 0.2, 0]} align="above" hidden={!held}>
          <span className="rounded border border-danger/50 bg-popover/90 px-1.5 py-0.5 text-[10px] text-danger">
            arrived, but held until the lost packet is resent
          </span>
        </Label3D>
        <Label3D
          position={[0, -0.3, 0]}
          align="below"
          hidden={
            schedule.lostAt === null ||
            schedule.retransmitArrive === null ||
            shownT < schedule.lostAt ||
            shownT >= schedule.retransmitArrive
          }
        >
          <span className="text-[10px] text-danger">packet lost → resent after a timeout</span>
        </Label3D>
        {STREAMS.map(s => {
          const done = shownT >= schedule.done[s.id] - 1e-6;
          return (
            <Label3D key={s.id} position={[BROWSER_BIN_X - 1.35, ROW_Y[s.id], 0]}>
              <span className="block -translate-x-1/2 text-right" style={{ color: s.color }}>
                {s.path}
                <span className="block text-[10px] text-muted-foreground tabular-nums">
                  {done ? `✓ done at t=${schedule.done[s.id].toFixed(1)}` : 'waiting…'}
                </span>
              </span>
            </Label3D>
          );
        })}
        <Frames schedule={schedule} mode={mode} clockRef={clockRef} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            if (reducedMotion) return jump(schedule.end);
            if (finished) jump(0);
            setPlaying(p => !p);
          }}
          active={playing}
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          {playing ? 'Pause' : 'Load page'}
        </SceneButton>
        <SceneButton
          onClick={() => {
            setPlaying(false);
            jump(Math.min(schedule.end, clockRef.current + 0.5));
          }}
          disabled={finished}
        >
          <StepForward className="size-3.5" />
          +0.5
        </SceneButton>
        <SceneButton onClick={() => reconfigure(() => {})}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {(['h1', 'h2', 'h3'] as const).map(m => (
          <SceneButton key={m} onClick={() => reconfigure(() => setMode(m))} active={mode === m}>
            {m === 'h1' ? 'HTTP/1.1' : m === 'h2' ? 'HTTP/2' : 'HTTP/3'}
          </SceneButton>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <SceneButton onClick={() => reconfigure(() => setSlow(v => !v))} active={slow}>
          Slow /report
        </SceneButton>
        <SceneButton onClick={() => reconfigure(() => setLoss(v => !v))} active={loss}>
          Drop a packet
        </SceneButton>
        <p className="min-w-0 basis-full text-sm text-secondary-foreground" aria-live="polite">
          {summary(mode, loss)}
        </p>
      </SceneControls>
    </>
  );
}
