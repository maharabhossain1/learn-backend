'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Radar, RotateCcw, ShieldBan, ShieldOff, ShieldX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Group, MathUtils, type Mesh } from 'three';

import {
  type Fw,
  IDS_THRESHOLD,
  type Log,
  type LogSource,
  type PortState,
  portsFor,
  probe,
  type ProbeResult,
  SCANNER_IP,
  type ScanType,
  summary,
  TARGET_IP,
} from '@/components/features/learn/three/port-scan/sim';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type Vec3 = [number, number, number];

const PROBE_MS = 1000;
const SCANNER: Vec3 = [-4.7, 0, 0];
const WALL_X = -0.6;
const HOST: Vec3 = [4.7, 0, 0];
const R = 2.25;
const SLOTS: Vec3[] = Array.from({ length: 10 }, (_, i) => {
  const a = MathUtils.degToRad(112 + (i * 136) / 9);
  return [HOST[0] + R * Math.cos(a), R * Math.sin(a), 0];
});

const STATE_COLOR: Record<PortState, string> = {
  open: SCENE_COLORS.success,
  closed: SCENE_COLORS.accent,
  filtered: SCENE_COLORS.danger,
  'open|filtered': SCENE_COLORS.violet,
};
const REPLY_COLOR = {
  synack: SCENE_COLORS.success,
  rst: SCENE_COLORS.accent,
  'icmp-admin': SCENE_COLORS.warning,
  'icmp-port': SCENE_COLORS.warning,
  udp: SCENE_COLORS.success,
  none: SCENE_COLORS.muted,
} as const;
const LOG_STYLE: Record<LogSource, { tag: string; color: string }> = {
  fw: { tag: 'firewall', color: SCENE_COLORS.danger },
  app: { tag: 'app log ', color: SCENE_COLORS.success },
  ids: { tag: 'IDS     ', color: SCENE_COLORS.warning },
};
const FW_LABEL: Record<Fw, string> = {
  off: 'no firewall',
  drop: 'firewall · DROP all but 22, 80, 443',
  reject: 'firewall · REJECT all but 22, 80, 443',
};

type Run = {
  type: ScanType;
  fw: Fw;
  i: number;
  states: Array<PortState | null>;
  logs: Log[];
  nextLog: number;
  alerted: boolean;
  current: ProbeResult | null;
};

/** One probe out, one reply (or nothing) back. Position is driven by refs only. */
function Flight({ hopKey, res, slot, reducedMotion }: {
  hopKey: number;
  res: ProbeResult;
  slot: Vec3;
  reducedMotion: boolean;
}) {
  const outRef = useRef<Mesh>(null);
  const backRef = useRef<Mesh>(null);
  const hitRef = useRef<Mesh>(null);
  const prog = useRef({ key: -1, t: 0 });
  const frac = (WALL_X - SCANNER[0]) / (slot[0] - SCANNER[0]);
  const end: Vec3 = res.atWall ? [WALL_X - 0.08, slot[1] * frac, 0] : slot;

  useFrame((_, dt) => {
    const p = prog.current;
    if (p.key !== hopKey) prog.current = { key: hopKey, t: 0 };
    p.t = Math.min(1, prog.current.t + dt / ((PROBE_MS * 0.9) / 1000));
    const t = prog.current.t;
    const o = outRef.current;
    const b = backRef.current;
    const h = hitRef.current;
    if (!o || !b || !h) return;
    const k = Math.min(1, t / 0.5);
    o.position.set(
      MathUtils.lerp(SCANNER[0], end[0], k),
      MathUtils.lerp(SCANNER[1], end[1], k),
      0.1,
    );
    // no reply: the probe just dies where it stopped
    o.visible = t < 0.5 || (!res.back && t < 0.8);
    o.scale.setScalar(t < 0.5 ? 1 : Math.max(0.05, 1 - (t - 0.5) * 3));
    const kb = Math.max(0, (t - 0.5) / 0.5);
    b.visible = !!res.back && t >= 0.5 && t < 1;
    b.position.set(MathUtils.lerp(end[0], SCANNER[0], kb), MathUtils.lerp(end[1], SCANNER[1], kb), 0.1);
    h.visible = res.atWall && t >= 0.45 && t < 0.85;
    h.scale.setScalar(0.4 + (t - 0.45) * 3);
  });

  if (reducedMotion) return null;
  const backColor = REPLY_COLOR[res.reply];
  return (
    <>
      <mesh ref={outRef} visible={false}>
        <sphereGeometry args={[0.13, 12, 12]} />
        <meshStandardMaterial
          color={SCENE_COLORS.cyan}
          emissive={SCENE_COLORS.cyan}
          emissiveIntensity={2}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={backRef} visible={false}>
        <boxGeometry args={[0.24, 0.24, 0.24]} />
        <meshStandardMaterial
          color={backColor}
          emissive={backColor}
          emissiveIntensity={2}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={hitRef} position={end} visible={false}>
        <ringGeometry args={[0.25, 0.32, 24]} />
        <meshBasicMaterial color={SCENE_COLORS.danger} toneMapped={false} transparent opacity={0.9} />
      </mesh>
    </>
  );
}

function Slot({ pos, port, service, state, active }: {
  pos: Vec3;
  port: number;
  service: string;
  state: PortState | null;
  active: boolean;
}) {
  const color = state ? STATE_COLOR[state] : SCENE_COLORS.border;
  return (
    <group position={pos}>
      <mesh>
        <boxGeometry args={[0.3, 0.3, 0.3]} />
        <meshStandardMaterial
          color={state ? color : SCENE_COLORS.panel}
          emissive={color}
          emissiveIntensity={state ? 0.6 : 0.1}
        />
        <Edges color={active ? SCENE_COLORS.cyan : color} />
      </mesh>
      <Label3D position={[0.25, 0, 0]}>
        <span className="block translate-x-1/2 pl-1 text-[10px] leading-tight">
          <span className={active ? 'text-cyan-300' : undefined}>{port}</span>{' '}
          <span className="text-muted-foreground">{service}</span>
          {state && (
            <span className="ml-1" style={{ color }}>
              {state}
            </span>
          )}
        </span>
      </Label3D>
    </group>
  );
}

export default function PortScanScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [type, setType] = useState<ScanType>('syn');
  const [fw, setFw] = useState<Fw>('off');
  const [run, setRun] = useState<Run | null>(null);
  const [hopKey, setHopKey] = useState(0);

  const ports = portsFor(run?.type ?? type);
  const scanning = run !== null && run.current !== null;

  useEffect(() => {
    if (!run?.current || !inView) return;
    const t = setTimeout(
      () => {
        setRun(r => {
          if (!r?.current) return r;
          const list = portsFor(r.type);
          const states = [...r.states];
          states[r.i] = r.current.state;
          let nextLog = r.nextLog;
          const logs = [...r.logs, ...r.current.logs.map(l => ({ ...l, id: nextLog++ }))];
          let alerted = r.alerted;
          if (!alerted && r.i + 1 >= IDS_THRESHOLD) {
            alerted = true;
            logs.push({
              id: nextLog++,
              src: 'ids',
              text: `ALERT possible port scan: ${SCANNER_IP} → ${TARGET_IP}, ${r.i + 1} ${r.type === 'udp' ? 'UDP' : 'TCP'} ports in ${r.i + 1} s`,
            });
          }
          const i = r.i + 1;
          const current = i < list.length ? probe(list[i], r.type, r.fw) : null;
          return { ...r, i, states, logs, nextLog, alerted, current };
        });
        setHopKey(k => k + 1);
      },
      reducedMotion ? PROBE_MS * 0.6 : PROBE_MS,
    );
    return () => clearTimeout(t);
  }, [run, inView, reducedMotion]);

  const start = () => {
    const list = portsFor(type);
    setRun({
      type,
      fw,
      i: 0,
      states: list.map(() => null),
      logs: [],
      nextLog: 0,
      alerted: false,
      current: probe(list[0], type, fw),
    });
    setHopKey(k => k + 1);
  };

  const shownFw = run?.fw ?? fw;
  const wallOn = shownFw !== 'off';
  const wallColor = shownFw === 'reject' ? SCENE_COLORS.warning : SCENE_COLORS.danger;
  const done = run && !run.current;
  const states = run?.states ?? ports.map(() => null);
  const counts = (src: LogSource) => run?.logs.filter(l => l.src === src).length ?? 0;

  return (
    <>
      <SceneCanvas camera={{ position: [0.2, 0.9, 9.6], fov: 45 }} target={[0.2, 0, 0]}>
        {/* scanner */}
        <mesh position={SCANNER}>
          <boxGeometry args={[0.9, 0.55, 0.6]} />
          <meshStandardMaterial color={SCENE_COLORS.panel} emissive={SCENE_COLORS.cyan} emissiveIntensity={0.25} />
          <Edges color={SCENE_COLORS.cyan} />
        </mesh>
        <Label3D position={[SCANNER[0], -0.35, 0]} align="below">
          <span className="block text-center text-cyan-300">
            scanner (your laptop)
            <span className="block text-[10px] text-muted-foreground">{SCANNER_IP}</span>
          </span>
        </Label3D>
        {run?.current && (
          <Label3D position={[SCANNER[0], 0.4, 0]} align="above">
            <span className="block text-center text-[10px]">
              <span className="text-cyan-300">{run.current.out}</span>
              <span className="block" style={{ color: REPLY_COLOR[run.current.reply] }}>
                ← {run.current.back ?? '(nothing)'}
              </span>
            </span>
          </Label3D>
        )}

        {/* firewall wall */}
        <mesh position={[WALL_X, 0, 0]}>
          <boxGeometry args={[0.12, 5, 2.2]} />
          <meshStandardMaterial
            color={wallOn ? wallColor : SCENE_COLORS.border}
            emissive={wallOn ? wallColor : SCENE_COLORS.border}
            emissiveIntensity={wallOn ? 0.35 : 0.05}
            transparent
            opacity={wallOn ? 0.28 : 0.05}
            depthWrite={false}
          />
          <Edges color={wallOn ? wallColor : SCENE_COLORS.muted} />
        </mesh>
        <Label3D position={[WALL_X, 2.6, 0]} align="above">
          <span style={{ color: wallOn ? wallColor : SCENE_COLORS.muted }}>{FW_LABEL[shownFw]}</span>
        </Label3D>

        {/* target host + its port ring */}
        <mesh position={HOST}>
          <boxGeometry args={[0.55, 1.5, 0.8]} />
          <meshStandardMaterial color={SCENE_COLORS.panel} />
          <Edges color={SCENE_COLORS.text} />
        </mesh>
        <Label3D position={[HOST[0] + 0.2, -0.85, 0]} align="below">
          <span className="block text-center">
            lab VM
            <span className="block text-[10px] text-muted-foreground">{TARGET_IP}</span>
          </span>
        </Label3D>
        {SLOTS.map((pos, i) => (
          <Line
            key={`spoke-${i}`}
            points={[pos, HOST]}
            color={SCENE_COLORS.border}
            lineWidth={1}
            transparent
            opacity={0.4}
          />
        ))}
        {ports.map((p, i) => (
          <Slot
            key={`${p.port}-${run?.type ?? type}`}
            pos={SLOTS[i]}
            port={p.port}
            service={p.service}
            state={states[i]}
            active={scanning && run.i === i}
          />
        ))}
        {run?.current && (
          <Flight
            hopKey={hopKey}
            res={run.current}
            slot={SLOTS[run.i]}
            reducedMotion={reducedMotion}
          />
        )}
      </SceneCanvas>
      <SceneControls>
        {(['syn', 'connect', 'udp'] as const).map(s => (
          <SceneButton key={s} active={type === s} disabled={scanning} onClick={() => setType(s)}>
            {s === 'syn' ? 'SYN scan' : s === 'connect' ? 'Connect scan' : 'UDP scan'}
          </SceneButton>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {(['off', 'drop', 'reject'] as const).map(f => (
          <SceneButton key={f} active={fw === f} disabled={scanning} onClick={() => setFw(f)}>
            {f === 'off' ? (
              <ShieldOff className="size-3.5" />
            ) : f === 'drop' ? (
              <ShieldX className="size-3.5" />
            ) : (
              <ShieldBan className="size-3.5" />
            )}
            {f === 'off' ? 'No firewall' : f === 'drop' ? 'DROP' : 'REJECT'}
          </SceneButton>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <SceneButton onClick={start} disabled={scanning}>
          <Radar className="size-3.5" />
          Run scan
        </SceneButton>
        <SceneButton onClick={() => setRun(null)} disabled={!run}>
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <p className="min-w-0 basis-full text-sm text-secondary-foreground" aria-live="polite">
          {run?.current
            ? run.current.explain
            : done
              ? summary(run.type, run.fw, run.states.filter((s): s is PortState => s !== null))
              : 'Pick a scan type and a firewall mode, then run the scan against your own lab VM.'}
        </p>
        <div className="min-w-0 basis-full rounded-md border border-border bg-background/60 p-2.5">
          <p className="mb-1.5 flex flex-wrap gap-x-4 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
            <span>defender&apos;s view</span>
            <span>firewall {counts('fw')}</span>
            <span>app logs {counts('app')}</span>
            <span>IDS alerts {counts('ids')}</span>
          </p>
          <ol className="h-[7.5rem] overflow-hidden font-mono text-[11px] leading-[1.35rem]">
            {(run?.logs ?? []).slice(-5).map(l => (
              <li key={l.id} className="truncate">
                <span style={{ color: LOG_STYLE[l.src].color }}>[{LOG_STYLE[l.src].tag}]</span>{' '}
                {l.text}
              </li>
            ))}
            {run && run.logs.length === 0 && (
              <li className="text-muted-foreground">
                (nothing logged yet{run.type === 'syn' && run.fw === 'off' ? ' — a SYN scan never reaches the apps' : ''})
              </li>
            )}
          </ol>
        </div>
        <p className="basis-full font-mono text-[11px] text-muted-foreground">
          {(Object.keys(STATE_COLOR) as PortState[]).map(s => (
            <span key={s} className="mr-3">
              <span style={{ color: STATE_COLOR[s] }}>■</span> {s}
            </span>
          ))}
        </p>
      </SceneControls>
    </>
  );
}
