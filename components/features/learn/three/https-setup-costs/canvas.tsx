'use client';

import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Play, UserCheck } from 'lucide-react';
import { type RefObject, useRef, useState } from 'react';
import type { Mesh } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type Kind = 'dns' | 'tcp' | 'tls' | 'merged' | 'req';
type Seg = { kind: Kind; dur: number };
type Lane = { name: string; note?: string; segs: Seg[]; total: number; rtts: number };

const KIND: Record<Kind, { color: string; label: string }> = {
  dns: { color: SCENE_COLORS.cyan, label: 'DNS lookup (resolver, ~30 ms)' },
  tcp: { color: SCENE_COLORS.accent, label: 'TCP handshake' },
  tls: { color: SCENE_COLORS.violet, label: 'TLS round trip' },
  merged: { color: SCENE_COLORS.pink, label: 'transport + TLS in one flight' },
  req: { color: SCENE_COLORS.success, label: 'request → first response byte' },
};

const DNS_MS = 30;
const MS_SCALE = 10 / 1100; // scene units per ms (fits TLS 1.2 at 250 ms + DNS)
const X0 = -5;
const LANE_GAP = 1.05;
const SPEED = 320; // simulated ms per real second

function buildLanes(rtt: number, returning: boolean, dns: boolean): Lane[] {
  const r = (...kinds: Kind[]) => kinds.map(kind => ({ kind, dur: rtt }));
  const defs: Array<[string, Seg[], string?]> = [
    ['TCP + TLS 1.2', r('tcp', 'tls', 'tls', 'req')],
    ['TCP + TLS 1.3', r('tcp', 'tls', 'req')],
    ['QUIC (HTTP/3)', r('merged', 'req')],
    returning
      ? ['TFO + TLS 1.3', r('merged', 'req')]
      : ['TFO + TLS 1.3', r('tcp', 'tls', 'req'), 'no TFO cookie yet'],
    returning
      ? ['TCP + TLS 1.3 0-RTT', r('tcp', 'req')]
      : ['TCP + TLS 1.3 0-RTT', r('tcp', 'tls', 'req'), 'no session ticket yet'],
    returning
      ? ['QUIC 0-RTT', r('req')]
      : ['QUIC 0-RTT', r('merged', 'req'), 'no session ticket yet'],
  ];
  return defs.map(([name, s, note]) => {
    const segs = dns ? [{ kind: 'dns' as const, dur: DNS_MS }, ...s] : s;
    return {
      name,
      note,
      segs,
      total: segs.reduce((a, b) => a + b.dur, 0),
      rtts: s.length,
    };
  });
}

const laneZ = (i: number) => (i - 2.5) * LANE_GAP;
const archH = (dur: number) => Math.min(0.55, dur * MS_SCALE * 0.6);

/** Point on lane path at time t (ms). */
function pathAt(lane: Lane, t: number): [number, number] {
  let t0 = 0;
  for (const s of lane.segs) {
    if (t <= t0 + s.dur) {
      const u = (t - t0) / s.dur;
      return [X0 + t * MS_SCALE, archH(s.dur) * Math.sin(Math.PI * u)];
    }
    t0 += s.dur;
  }
  return [X0 + lane.total * MS_SCALE, 0];
}

function LaneView({ lane, i, timeRef }: { lane: Lane; i: number; timeRef: RefObject<number> }) {
  const dot = useRef<Mesh>(null);
  const flag = useRef<Mesh>(null);
  const z = laneZ(i);
  useFrame(() => {
    const t = Math.min(timeRef.current, lane.total);
    const [x, y] = pathAt(lane, t);
    dot.current?.position.set(x, y, z);
    if (flag.current) flag.current.visible = timeRef.current >= lane.total;
  });
  const starts = lane.segs.map((_, k) => lane.segs.slice(0, k).reduce((a, b) => a + b.dur, 0));
  const arches = lane.segs.map((s, k) => {
    const t0 = starts[k];
    const pts: Array<[number, number, number]> = [];
    for (let j = 0; j <= 16; j++) {
      const u = j / 16;
      pts.push([X0 + (t0 + u * s.dur) * MS_SCALE, archH(s.dur) * Math.sin(Math.PI * u), z]);
    }
    return <Line key={k} points={pts} color={KIND[s.kind].color} lineWidth={2.5} />;
  });
  const endX = X0 + lane.total * MS_SCALE;
  return (
    <group>
      <Line
        points={[
          [X0, 0, z],
          [X0 + 10.2, 0, z],
        ]}
        color={SCENE_COLORS.border}
        lineWidth={1}
      />
      {arches}
      <mesh ref={dot}>
        <sphereGeometry args={[0.09, 16, 12]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive="#ffffff"
          emissiveIntensity={1.1}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={flag} position={[endX, 0.15, z]}>
        <boxGeometry args={[0.06, 0.3, 0.06]} />
        <meshStandardMaterial
          color={SCENE_COLORS.success}
          emissive={SCENE_COLORS.success}
          emissiveIntensity={1.5}
          toneMapped={false}
        />
      </mesh>
      <Label3D position={[X0 - 0.15, 0, z]}>
        <span className="block -translate-x-1/2 text-right text-[10px] text-secondary-foreground">
          {lane.name}
          {lane.note && <span className="block text-[9px] text-warning">{lane.note}</span>}
        </span>
      </Label3D>
      <Label3D position={[endX + 0.12, 0, z]}>
        <span className="block translate-x-1/2 text-[10px] text-success tabular-nums">
          {lane.total} ms <span className="text-muted-foreground">· {lane.rtts} RTT</span>
        </span>
      </Label3D>
    </group>
  );
}

function Clock({
  timeRef,
  running,
  max,
  readoutRef,
  onDone,
}: {
  timeRef: RefObject<number>;
  running: boolean;
  max: number;
  readoutRef: RefObject<HTMLSpanElement | null>;
  onDone: () => void;
}) {
  useFrame((_, dt) => {
    if (running) {
      timeRef.current = Math.min(timeRef.current + Math.min(dt, 0.1) * SPEED, max);
      if (timeRef.current >= max) onDone();
    }
    if (readoutRef.current)
      readoutRef.current.textContent = `${Math.round(Math.min(timeRef.current, max))} ms`;
  });
  return null;
}

const RTTS: Array<[number, string]> = [
  [20, 'same region'],
  [80, 'cross-continent'],
  [160, 'Singapore ↔ Frankfurt'],
  [250, 'far + mobile'],
];

export default function HttpsSetupRaceScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [rtt, setRtt] = useState(160);
  const [returning, setReturning] = useState(false);
  const [dns, setDns] = useState(false);
  const [running, setRunning] = useState(false);
  const timeRef = useRef(Number.POSITIVE_INFINITY);
  const readoutRef = useRef<HTMLSpanElement>(null);
  const lanes = buildLanes(rtt, returning, dns);
  const max = Math.max(...lanes.map(l => l.total));
  const ranked = [...lanes].sort((a, b) => a.total - b.total);
  const fastest = ranked[0];
  const slowest = ranked[ranked.length - 1];

  const change = (fn: () => void) => {
    fn();
    setRunning(false);
    timeRef.current = Number.POSITIVE_INFINITY;
  };

  return (
    <>
      <SceneCanvas camera={{ position: [-0.7, 7.4, 9.6], fov: 36 }} target={[-0.7, -0.1, -0.5]}>
        <Clock
          timeRef={timeRef}
          running={running && inView}
          max={max}
          readoutRef={readoutRef}
          onDone={() => setRunning(false)}
        />
        {lanes.map((l, i) => (
          <LaneView key={l.name} lane={l} i={i} timeRef={timeRef} />
        ))}
        <Label3D position={[X0, 0, laneZ(0) - 0.6]} align="above">
          <span className="text-[10px] text-muted-foreground">client starts →</span>
        </Label3D>
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            timeRef.current = reducedMotion ? max : 0;
            setRunning(!reducedMotion);
          }}
          active={running}
        >
          <Play className="size-3.5" />
          Race
        </SceneButton>
        <span className="font-mono text-xs text-accent tabular-nums" aria-hidden>
          t = <span ref={readoutRef}>0 ms</span>
        </span>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <span className="font-mono text-xs text-muted-foreground">RTT</span>
        {RTTS.map(([v, hint]) => (
          <SceneButton key={v} onClick={() => change(() => setRtt(v))} active={rtt === v}>
            <span title={hint}>{v} ms</span>
          </SceneButton>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <SceneButton onClick={() => change(() => setReturning(r => !r))} active={returning}>
          <UserCheck className="size-3.5" />
          returning visitor
        </SceneButton>
        <SceneButton onClick={() => change(() => setDns(d => !d))} active={dns}>
          + DNS lookup
        </SceneButton>
        <div className="flex w-full flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
          {(Object.keys(KIND) as Kind[]).map(k => (
            <span key={k} className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded" style={{ background: KIND[k].color }} />
              {KIND[k].label}
            </span>
          ))}
        </div>
        <p className="w-full text-sm text-secondary-foreground" aria-live="polite">
          {RTTS.find(([v]) => v === rtt)?.[1]}, {rtt} ms RTT: first response byte after{' '}
          {fastest.total} ms with {fastest.name}, {slowest.total} ms with {slowest.name} — a{' '}
          {slowest.total - fastest.total} ms gap made only of handshake round trips.
        </p>
      </SceneControls>
    </>
  );
}
