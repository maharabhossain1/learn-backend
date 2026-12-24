'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { FastForward, Ruler, RotateCcw, Send, ShieldOff, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Group, type Mesh, type MeshStandardMaterial, MathUtils } from 'three';

import {
  LAST,
  NODES,
  nodePos,
  type Opts,
  pmtuSend,
  probe,
  type Seg,
  SILENT_HOP,
  type TraceRow,
  TUNNEL_FROM,
  TUNNEL_MTU,
  WALL,
} from '@/components/features/learn/three/icmp-diagnostics/trace';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

const SEG_MS = 750;
const segMs = (s: Seg) =>
  s.kind === 'icmp' || s.kind === 'icmp-blocked'
    ? SEG_MS * Math.min(2.4, 0.5 + s.path.length * 0.35)
    : SEG_MS;

const KIND_COLOR = {
  probe: SCENE_COLORS.accent,
  delivered: SCENE_COLORS.success,
  expire: SCENE_COLORS.danger,
  icmp: SCENE_COLORS.cyan,
  'icmp-blocked': SCENE_COLORS.cyan,
} as const;

function Packet({
  seg,
  segKey,
  reducedMotion,
}: {
  seg: Seg;
  segKey: number;
  reducedMotion: boolean;
}) {
  const group = useRef<Group>(null);
  const mesh = useRef<Mesh>(null);
  const prog = useRef({ key: -1, t: 0 });
  const pts = seg.path.map(nodePos);
  const dur = segMs(seg) * 0.85;
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    if (prog.current.key !== segKey) prog.current = { key: segKey, t: 0 };
    const p = prog.current;
    p.t = reducedMotion ? 1 : Math.min(1, p.t + (dt * 1000) / dur);
    let x = pts[0][0];
    let y = 0.55;
    let z = pts[0][2];
    if (pts.length > 1) {
      const f = p.t * (pts.length - 1);
      const i = Math.min(Math.floor(f), pts.length - 2);
      const u = f - i;
      x = MathUtils.lerp(pts[i][0], pts[i + 1][0], u);
      z = MathUtils.lerp(pts[i][2], pts[i + 1][2], u);
      y = seg.kind === 'icmp' || seg.kind === 'icmp-blocked' ? -0.55 : 0.55;
    }
    let s = 1;
    if (seg.kind === 'expire') {
      y = 0.55 - p.t * 1.1;
      s = 1 - p.t * 0.6;
    }
    if (seg.kind === 'icmp-blocked' && p.t > 0.85) s = Math.max(0.05, 1 - (p.t - 0.85) * 6);
    g.position.set(x, y, z + 0.1);
    g.scale.setScalar(s);
    if (mesh.current && seg.kind !== 'expire' && !reducedMotion) mesh.current.rotation.y += dt * 2;
  });
  const color = KIND_COLOR[seg.kind];
  const below = seg.kind === 'icmp' || seg.kind === 'icmp-blocked';
  return (
    <group ref={group} position={[pts[0][0], 0.55, pts[0][2]]}>
      <mesh ref={mesh}>
        <boxGeometry args={[0.28, 0.2, 0.2]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.6}
          toneMapped={false}
        />
      </mesh>
      <Label3D position={[0, below ? -0.2 : 0.2, 0]} align={below ? 'below' : 'above'}>
        <span
          className="block rounded border bg-popover/95 px-1.5 py-0.5 text-[10px]"
          style={{ borderColor: color, color }}
        >
          {seg.tag}
        </span>
      </Label3D>
    </group>
  );
}

function Node({ i, lit, mode, silent }: { i: number; lit: boolean; mode: Mode; silent: boolean }) {
  const ref = useRef<MeshStandardMaterial>(null);
  const host = i === 0 || i === LAST;
  const base = host ? SCENE_COLORS.text : SCENE_COLORS.warning;
  const color = lit ? SCENE_COLORS.danger : base;
  useFrame((_, dt) => {
    const m = ref.current;
    if (m)
      m.emissiveIntensity = MathUtils.lerp(
        m.emissiveIntensity,
        lit ? 0.9 : 0.15,
        1 - Math.exp(-6 * dt),
      );
  });
  const [x, , z] = nodePos(i);
  return (
    <group position={[x, 0, z]}>
      <mesh>
        {host ? (
          <boxGeometry args={[0.7, 0.5, 0.5]} />
        ) : (
          <cylinderGeometry args={[0.36, 0.36, 0.3, 20]} />
        )}
        <meshStandardMaterial
          ref={ref}
          color={color}
          emissive={color}
          emissiveIntensity={0.15}
          transparent
          opacity={0.55}
        />
        <Edges color={color} />
      </mesh>
      <Label3D position={[0, -0.95, 0]} align="below">
        <span className="block text-center">
          <span className={host ? 'text-foreground' : 'text-warning'}>
            {host ? NODES[i].name : `hop ${i}`}
          </span>
          <span className="block text-[9px] text-muted-foreground">{NODES[i].ip}</span>
          {!host && <span className="block text-[9px] text-muted-foreground">{NODES[i].name}</span>}
          {silent && mode === 'trace' && i === SILENT_HOP && (
            <span className="block text-[9px] text-danger">no ICMP replies</span>
          )}
        </span>
      </Label3D>
    </group>
  );
}

type Mode = 'trace' | 'pmtu';
type Run = { segs: Seg[]; id: number };

const INTRO: Record<Mode, string> = {
  trace:
    'Six hops between you and the server. Send probes one TTL at a time and watch each one die exactly one router further away.',
  pmtu: `Every link carries 1500-byte packets except the amber tunnel after hop ${TUNNEL_FROM}, which carries ${TUNNEL_MTU}. Send a small packet, then a full-size one.`,
};

export default function TracerouteScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [mode, setMode] = useState<Mode>('trace');
  const [opts, setOpts] = useState<Opts>({ blockIcmp: false, silentHop: false });
  const [rows, setRows] = useState<TraceRow[]>([]);
  const [nextTtl, setNextTtl] = useState(1);
  const [arrived, setArrived] = useState(false);
  const [pmtu, setPmtu] = useState(1500);
  const [log, setLog] = useState<string[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [idx, setIdx] = useState(0);
  const [status, setStatus] = useState(INTRO.trace);

  const seg = run?.segs[idx] ?? null;

  useEffect(() => {
    if (!run || !inView) return;
    const s = run.segs[idx];
    const t = setTimeout(
      () => {
        s.done?.();
        if (idx < run.segs.length - 1) setIdx(i => i + 1);
        else {
          setStatus(s.text);
          setRun(null);
        }
      },
      reducedMotion ? segMs(s) * 1.4 : segMs(s),
    );
    return () => clearTimeout(t);
  }, [run, idx, inView, reducedMotion]);

  const start = (segs: Seg[]) => {
    setRun(r => ({ segs, id: (r?.id ?? 0) + 1 }));
    setIdx(0);
  };

  const probeSegs = (ttl: number) => {
    const p = probe(ttl, opts);
    const last = p.segs[p.segs.length - 1];
    last.done = () => {
      setRows(r => [...r, p.row]);
      setNextTtl(ttl + 1);
      if (p.final) setArrived(true);
    };
    return p;
  };

  const sendOne = () => start(probeSegs(nextTtl).segs);

  const runAll = () => {
    setRows([]);
    setArrived(false);
    const all: Seg[] = [];
    for (let ttl = 1; ttl <= LAST; ttl++) all.push(...probeSegs(ttl).segs);
    start(all);
  };

  const sendSized = (size: number) => {
    const r = pmtuSend(size, opts);
    const last = r.segs[r.segs.length - 1];
    last.done = () => {
      if (r.learned) setPmtu(TUNNEL_MTU);
      setLog(l =>
        [
          ...l,
          r.learned
            ? `${size} B → ICMP frag-needed · cached PMTU ${TUNNEL_MTU}`
            : last.kind === 'icmp-blocked'
              ? `${size} B → lost, no ICMP got back · retransmitting the same size…`
              : `${size} B → delivered`,
        ].slice(-4),
      );
    };
    start(r.segs);
  };

  const reset = (m: Mode = mode) => {
    setMode(m);
    setRun(null);
    setRows([]);
    setNextTtl(1);
    setArrived(false);
    setPmtu(1500);
    setLog([]);
    setStatus(INTRO[m]);
  };

  const toggle = (k: keyof Opts) => {
    const next = { ...opts, [k]: !opts[k] };
    setOpts(next);
    reset();
    setStatus(
      k === 'blockIcmp'
        ? next.blockIcmp
          ? 'Your host firewall now drops every inbound ICMP packet (the "secure" default some teams ship). Try both modes again.'
          : 'ICMP allowed again.'
        : next.silentHop
          ? `Hop ${SILENT_HOP} now refuses to generate Time Exceeded (very common on carrier routers). It still forwards traffic normally.`
          : `Hop ${SILENT_HOP} answers again.`,
    );
  };

  const busy = run !== null;
  const segKey = (run?.id ?? 0) * 1000 + idx;
  const tunnelA = nodePos(TUNNEL_FROM);
  const tunnelB = nodePos(TUNNEL_FROM + 1);

  return (
    <>
      <SceneCanvas camera={{ position: [0, 2.6, 10.8], fov: 45 }} target={[0, -0.2, -0.3]}>
        {Array.from({ length: LAST }, (_, i) => {
          const tunnel = mode === 'pmtu' && i === TUNNEL_FROM;
          return (
            <Line
              key={i}
              points={[nodePos(i), nodePos(i + 1)]}
              color={tunnel ? SCENE_COLORS.warning : SCENE_COLORS.border}
              lineWidth={tunnel ? 5 : 1.5}
            />
          );
        })}
        {mode === 'pmtu' && (
          <Label3D
            position={[(tunnelA[0] + tunnelB[0]) / 2, 0.25, (tunnelA[2] + tunnelB[2]) / 2]}
            align="above"
          >
            <span className="text-[10px] text-warning">tunnel · MTU {TUNNEL_MTU}</span>
          </Label3D>
        )}
        {NODES.map((_, i) => (
          <Node key={i} i={i} mode={mode} silent={opts.silentHop} lit={seg?.lit === i} />
        ))}
        {opts.blockIcmp && (
          <group position={nodePos(WALL)}>
            <mesh>
              <boxGeometry args={[0.08, 1.9, 1.4]} />
              <meshStandardMaterial
                color={SCENE_COLORS.danger}
                emissive={SCENE_COLORS.danger}
                emissiveIntensity={0.4}
                transparent
                opacity={0.35}
                depthWrite={false}
              />
              <Edges color={SCENE_COLORS.danger} />
            </mesh>
            <Label3D position={[0, 1.05, 0]} align="above">
              <span className="text-[10px] text-danger">firewall: drop all ICMP</span>
            </Label3D>
          </group>
        )}
        {seg && <Packet seg={seg} segKey={segKey} reducedMotion={reducedMotion} />}
      </SceneCanvas>
      <SceneControls>
        <SceneButton onClick={() => reset('trace')} active={mode === 'trace'} disabled={busy}>
          traceroute
        </SceneButton>
        <SceneButton onClick={() => reset('pmtu')} active={mode === 'pmtu'} disabled={busy}>
          <Ruler className="size-3.5" />
          path MTU
        </SceneButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {mode === 'trace' ? (
          <>
            <SceneButton onClick={sendOne} disabled={busy || arrived || nextTtl > LAST}>
              <Send className="size-3.5" />
              Send probe TTL={Math.min(nextTtl, LAST)}
            </SceneButton>
            <SceneButton onClick={runAll} disabled={busy}>
              <FastForward className="size-3.5" />
              Run full trace
            </SceneButton>
            <SceneButton
              onClick={() => toggle('silentHop')}
              active={opts.silentHop}
              disabled={busy}
            >
              <VolumeX className="size-3.5" />
              Hop {SILENT_HOP} silent
            </SceneButton>
          </>
        ) : (
          <>
            <SceneButton onClick={() => sendSized(600)} disabled={busy}>
              <Send className="size-3.5" />
              Send 600 B
            </SceneButton>
            <SceneButton onClick={() => sendSized(pmtu)} disabled={busy}>
              <Send className="size-3.5" />
              Send full-size ({pmtu} B)
            </SceneButton>
          </>
        )}
        <SceneButton onClick={() => toggle('blockIcmp')} active={opts.blockIcmp} disabled={busy}>
          <ShieldOff className="size-3.5" />
          Block all ICMP
        </SceneButton>
        <SceneButton onClick={() => reset()} disabled={busy}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <div className="grid w-full gap-3 sm:grid-cols-[1fr_minmax(0,17rem)]">
          <p className="min-h-[3rem] text-sm text-secondary-foreground" aria-live="polite">
            {seg ? seg.text : status}
          </p>
          <pre className="min-h-[3rem] overflow-x-auto rounded-md border border-border bg-background/60 px-3 py-2 font-mono text-[11px] leading-relaxed text-muted-foreground">
            {mode === 'trace'
              ? [
                  `$ traceroute -n ${NODES[LAST].ip}`,
                  ...rows.map(r => `${String(r.ttl).padStart(2)}  ${r.text}`),
                ].join('\n')
              : [`path MTU to server: ${pmtu}`, ...log].join('\n')}
          </pre>
        </div>
      </SceneControls>
    </>
  );
}
