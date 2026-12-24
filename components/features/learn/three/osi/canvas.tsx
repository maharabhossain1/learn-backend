'use client';

import { Edges, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type Group, MathUtils } from 'three';

import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

type Layer = { n: number; name: string; header: string | null; pdu: string; color: string };

// top (L7) → bottom (L1)
const LAYERS: Layer[] = [
  { n: 7, name: 'Application', header: 'HTTP', pdu: 'data', color: '#a78bfa' },
  { n: 6, name: 'Presentation', header: 'TLS', pdu: 'data', color: '#c084fc' },
  { n: 5, name: 'Session', header: null, pdu: 'data', color: '#e879f9' },
  { n: 4, name: 'Transport', header: 'TCP', pdu: 'segment', color: '#7c9eff' },
  { n: 3, name: 'Network', header: 'IP', pdu: 'packet', color: '#22d3ee' },
  { n: 2, name: 'Data link', header: 'Ethernet', pdu: 'frame', color: '#4ade80' },
  { n: 1, name: 'Physical', header: null, pdu: 'bits', color: '#fbbf24' },
];

const SENDER_X = -3.6;
const RECEIVER_X = 3.6;
const TOP_Y = 2.55;
const GAP = 0.85;
const WIRE_Y = TOP_Y - GAP * 7 - 0.25;
const layerY = (i: number) => TOP_Y - i * GAP;

/**
 * Steps 0–6: down the sender (layer i wraps its header)
 * Step 7: on the wire
 * Steps 8–14: up the receiver (layer 6..0 strips its header)
 */
const LAST_STEP = 14;

function stepInfo(step: number) {
  if (step <= 6) {
    const layer = LAYERS[step];
    const headers = LAYERS.slice(0, step + 1).filter(l => l.header);
    const text = layer.header
      ? `L${layer.n} ${layer.name} wraps a ${layer.header} header → ${layer.pdu}`
      : layer.n === 1
        ? 'L1 Physical turns the frame into signals — bits on the wire'
        : `L${layer.n} ${layer.name} adds no separate header (lives inside TLS / the app)`;
    return { x: SENDER_X, y: layerY(step), headers, layerIndex: step, side: 'sender', text };
  }
  if (step === 7) {
    const headers = LAYERS.filter(l => l.header);
    return {
      x: 0,
      y: WIRE_Y,
      headers,
      layerIndex: -1,
      side: 'wire',
      text: 'On the wire — routers along the way only unwrap up to L3 to read the IP',
    };
  }
  const i = 14 - step; // receiver climbs L1 (6) → L7 (0)
  const layer = LAYERS[i];
  const headers = LAYERS.slice(0, i).filter(l => l.header);
  const text = layer.header
    ? `L${layer.n} ${layer.name} reads and strips the ${layer.header} header`
    : layer.n === 1
      ? 'L1 Physical turns signals back into bits'
      : `L${layer.n} ${layer.name} — nothing to strip`;
  return {
    x: RECEIVER_X,
    y: layerY(i),
    headers,
    layerIndex: i,
    side: 'receiver',
    text: i === 0 ? `${text} — your handler gets the bare request` : text,
  };
}

function Stack({
  x,
  activeIndex,
  side,
}: {
  x: number;
  activeIndex: number;
  side: 'left' | 'right';
}) {
  return (
    <group position={[x, 0, 0]}>
      {LAYERS.map((l, i) => {
        const active = i === activeIndex;
        return (
          <group key={l.n} position={[0, layerY(i), 0]}>
            <mesh>
              <boxGeometry args={[2.3, 0.28, 1.5]} />
              <meshStandardMaterial
                color={l.color}
                emissive={l.color}
                emissiveIntensity={active ? 1.6 : 0.12}
                transparent
                opacity={active ? 0.55 : 0.22}
                toneMapped={!active}
                depthWrite={false}
              />
              <Edges color={l.color} />
            </mesh>
            <Label3D position={[side === 'left' ? -1.8 : 1.8, 0, 0]}>
              <span
                className={side === 'left' ? 'block -translate-x-1/2' : 'block translate-x-1/2'}
                style={{ color: active ? l.color : SCENE_COLORS.muted }}
              >
                L{l.n} {l.name}
              </span>
            </Label3D>
          </group>
        );
      })}
    </group>
  );
}

function Packet({ step, reducedMotion }: { step: number; reducedMotion: boolean }) {
  const group = useRef<Group>(null);
  const info = stepInfo(step);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const k = reducedMotion ? 1 : 1 - Math.exp(-7 * dt);
    g.position.x = MathUtils.lerp(g.position.x, info.x, k);
    g.position.y = MathUtils.lerp(g.position.y, info.y + 0.05, k);
    if (!reducedMotion) g.rotation.y += dt * 0.6;
  });

  const onWire = step === 7;
  const bits = step === 6 || step === 7 || step === 8;

  return (
    <group ref={group} position={[SENDER_X, layerY(0), 0]}>
      {/* payload — the bytes your code wrote */}
      <mesh>
        <boxGeometry args={[0.22, 0.22, 0.22]} />
        <meshStandardMaterial
          color={SCENE_COLORS.text}
          emissive={SCENE_COLORS.text}
          emissiveIntensity={0.4}
        />
      </mesh>
      {/* one translucent shell per header, innermost = HTTP */}
      {info.headers.map((h, i) => {
        const s = 0.34 + i * 0.13;
        return (
          <mesh key={h.n}>
            <boxGeometry args={[s, s, s]} />
            <meshStandardMaterial
              color={h.color}
              emissive={h.color}
              emissiveIntensity={bits ? 2.2 : 0.5}
              transparent
              opacity={0.16}
              toneMapped={!bits}
              depthWrite={false}
            />
            <Edges color={h.color} />
          </mesh>
        );
      })}
      <Label3D position={[0, 0.62, 0]} align="above">
        <span className="rounded border border-border bg-popover/90 px-1.5 py-0.5 text-[10px] text-muted-foreground">
          {onWire ? 'bits' : (LAYERS[info.layerIndex]?.pdu ?? 'data')} · {info.headers.length}{' '}
          header
          {info.headers.length === 1 ? '' : 's'}
        </span>
      </Label3D>
    </group>
  );
}

export default function OsiEncapsulationScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const info = stepInfo(step);

  useEffect(() => {
    if (!playing || !inView) return;
    const t = setTimeout(
      () => {
        if (step >= LAST_STEP) setPlaying(false);
        else setStep(s => s + 1);
      },
      reducedMotion ? 1800 : 1250,
    );
    return () => clearTimeout(t);
  }, [playing, inView, step, reducedMotion]);

  return (
    <>
      <SceneCanvas camera={{ position: [0, 1.2, 10.5], fov: 48 }} target={[0, -0.3, 0]}>
        <Stack
          x={SENDER_X}
          side="left"
          activeIndex={info.side === 'sender' ? info.layerIndex : -1}
        />
        <Stack
          x={RECEIVER_X}
          side="right"
          activeIndex={info.side === 'receiver' ? info.layerIndex : -1}
        />
        <Line
          points={[
            [SENDER_X, WIRE_Y, 0],
            [RECEIVER_X, WIRE_Y, 0],
          ]}
          color={step === 7 ? SCENE_COLORS.warning : SCENE_COLORS.border}
          lineWidth={2}
          dashed
          dashSize={0.2}
          gapSize={0.12}
        />
        <Label3D position={[SENDER_X, TOP_Y + 0.65, 0]}>
          <span className="text-muted-foreground">SENDER</span>
        </Label3D>
        <Label3D position={[RECEIVER_X, TOP_Y + 0.65, 0]}>
          <span className="text-muted-foreground">RECEIVER</span>
        </Label3D>
        <Packet step={step} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton
          onClick={() => {
            if (step >= LAST_STEP) setStep(0);
            setPlaying(p => !p);
          }}
          active={playing}
        >
          {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          {playing ? 'Pause' : 'Send'}
        </SceneButton>
        <SceneButton
          onClick={() => {
            setPlaying(false);
            setStep(s => Math.min(s + 1, LAST_STEP));
          }}
          disabled={step >= LAST_STEP}
        >
          <StepForward className="size-3.5" />
          Step
        </SceneButton>
        <SceneButton
          onClick={() => {
            setPlaying(false);
            setStep(0);
          }}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </SceneButton>
        <p className="min-w-0 flex-1 text-sm text-secondary-foreground" aria-live="polite">
          <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
            {step + 1}/{LAST_STEP + 1}
          </span>
          {info.text}
        </p>
      </SceneControls>
    </>
  );
}
