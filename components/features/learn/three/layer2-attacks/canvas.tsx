'use client';

import { Line } from '@react-three/drei';
import { Droplets, Lock, RotateCcw, Send, ShieldCheck, Skull } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  CAM_SLOTS,
  CamWall,
  Device,
  Frames,
  type Hop,
  HOP_MS,
  HOSTS,
  type HostId,
  SWITCH,
} from '@/components/features/learn/three/layer2-attacks/parts';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

const IDS: HostId[] = ['victim', 'hostB', 'gateway', 'attacker'];
const SW_IN: [number, number, number] = [SWITCH[0], SWITCH[1], 0.5];
const DROP_AT: [number, number, number] = [SWITCH[0] + 0.9, SWITCH[1] - 0.9, 0.5];
const INTRO =
  'An office LAN on one switch. The victim reaches the internet through the gateway; its ARP cache maps 192.168.1.1 to the gateway’s MAC. Send some traffic, then let the attacker try its tricks.';

export default function Layer2Scene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [poisoned, setPoisoned] = useState(false);
  const [flooded, setFlooded] = useState(false);
  const [portDown, setPortDown] = useState(false);
  const [dai, setDai] = useState(false);
  const [portSec, setPortSec] = useState(false);
  const [hops, setHops] = useState<Hop[] | null>(null);
  const [hopIndex, setHopIndex] = useState(0);
  const [runId, setRunId] = useState(0);
  const [status, setStatus] = useState(INTRO);

  const hop = hops?.[hopIndex] ?? null;
  const busy = hops !== null;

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
    setHops(h);
    setHopIndex(0);
    setRunId(r => r + 1);
  };

  const P = (id: HostId) => HOSTS[id].pos;

  const send = () => {
    const dstMac = poisoned ? HOSTS.attacker.mac : HOSTS.gateway.mac;
    const first: Hop = {
      from: P('victim'),
      to: [SW_IN],
      tag: `dst MAC ${dstMac} · to 1.1.1.1`,
      tone: 'normal',
      text: poisoned
        ? `The victim looks up 192.168.1.1 in its ARP cache and gets ${HOSTS.attacker.mac} — the attacker. It addresses the frame there without a second thought.`
        : 'The victim looks up 192.168.1.1 in its ARP cache, puts the gateway’s MAC on the frame and hands it to the switch.',
    };
    if (flooded) {
      run([
        first,
        {
          from: SW_IN,
          to: [P('hostB'), P('gateway'), P('attacker')],
          tag: 'unknown unicast → flood',
          tone: 'flood',
          text: 'The destination MAC aged out of the full table and can’t be re-learned, so the switch floods the frame out of every port in the VLAN — like a 1990s hub. The attacker now gets a copy of traffic that was never meant for it.',
        },
      ]);
      return;
    }
    if (poisoned) {
      run([
        first,
        {
          from: SW_IN,
          to: [P('attacker')],
          tag: `port ${HOSTS.attacker.port} (${HOSTS.attacker.mac})`,
          tone: 'arp',
          text: 'The switch does its job perfectly: the destination MAC lives on port 3, so it delivers there. The switch never looks at IPs.',
        },
        {
          from: P('attacker'),
          to: [SW_IN],
          tag: `re-sent to ${HOSTS.gateway.mac}`,
          tone: 'arp',
          text: 'The attacker reads (or edits) the frame, then forwards it to the real gateway so nothing breaks.',
        },
        {
          from: SW_IN,
          to: [P('gateway')],
          tag: 'delivered, one hop late',
          tone: 'normal',
          text: 'Traffic still works, so the victim notices nothing — but every byte detoured through the attacker. Poisoning the gateway’s cache as well gives the return path too. Only end-to-end encryption (TLS) keeps the content safe now.',
        },
      ]);
      return;
    }
    run([
      first,
      {
        from: SW_IN,
        to: [P('gateway')],
        tag: `MAC table: ${HOSTS.gateway.mac} → port 4`,
        tone: 'normal',
        text: 'The switch looks the destination MAC up in its table and sends the frame out of port 4 only. Nobody else sees it.',
      },
    ]);
  };

  const poison = () => {
    const first: Hop = {
      from: P('attacker'),
      to: [SW_IN],
      tag: `ARP reply: 192.168.1.1 is-at ${HOSTS.attacker.mac}`,
      tone: 'arp',
      text: 'The attacker sends an ARP reply nobody asked for, claiming the gateway’s IP lives at its own MAC.',
    };
    run(
      dai
        ? [
            first,
            {
              from: SW_IN,
              to: [DROP_AT],
              tag: 'DAI: IP/MAC not in binding table',
              tone: 'drop',
              text: 'Dynamic ARP Inspection checks the ARP packet against the DHCP snooping binding table: port 3 was leased 192.168.1.66 for …:66, not 192.168.1.1. Dropped and logged — the victim’s cache never changes.',
            },
          ]
        : [
            first,
            {
              from: SW_IN,
              to: [P('victim')],
              tag: '192.168.1.1 is-at …:66',
              tone: 'arp',
              text: 'ARP has no authentication. The victim already had an entry for 192.168.1.1, so the unsolicited reply simply overwrites it. Its cache is now poisoned — attackers repeat this every few seconds so the real gateway’s ARP never wins back.',
              done: () => setPoisoned(true),
            },
          ],
    );
  };

  const flood = () => {
    if (portDown) return;
    const first: Hop = {
      from: P('attacker'),
      to: [SW_IN],
      tag: 'thousands of frames, random src MACs',
      tone: 'arp',
      text: 'The attacker blasts frames, each with a fresh random source MAC.',
      done: () => {
        if (!portSec) setFlooded(true);
      },
    };
    run(
      portSec
        ? [
            first,
            {
              from: SW_IN,
              to: [DROP_AT],
              tag: 'port security: MAC over limit → err-disabled',
              tone: 'drop',
              text: 'Port security allows one MAC on port 3 — the attacker’s own. The first extra source address triggers the violation action: the port shuts down (err-disabled) and an alert fires. The table never fills.',
              done: () => setPortDown(true),
            },
          ]
        : [
            {
              ...first,
              text: `The switch learns every fake source MAC until its CAM table is full (real switches hold thousands to hundreds of thousands — here ${CAM_SLOTS} slots). Legit entries age out and can’t come back. Now send traffic from the victim.`,
            },
          ],
    );
  };

  const reset = () => {
    setHops(null);
    setPoisoned(false);
    setFlooded(false);
    setPortDown(false);
    setStatus(INTRO);
  };

  const arpOk = !poisoned;
  const macRows = flooded
    ? null
    : IDS.filter(id => !(id === 'attacker' && portDown)).map(id => (
        <span key={id} className="block">
          {HOSTS[id].mac} → port {HOSTS[id].port}
        </span>
      ));

  return (
    <>
      <SceneCanvas camera={{ position: [0, 1.3, 9.6], fov: 45 }} target={[0, 0.25, 0]}>
        {IDS.map(id => {
          const h = HOSTS[id];
          const down = id === 'attacker' && portDown;
          return (
            <group key={id}>
              <Line
                points={[[h.pos[0] < 0 ? -1.7 : 1.7, h.pos[1] > 0 ? 0.1 : -0.1, 0], h.pos]}
                color={down ? SCENE_COLORS.danger : SCENE_COLORS.border}
                lineWidth={1.5}
                dashed={down}
                dashSize={0.1}
                gapSize={0.1}
              />
              <Device pos={h.pos} color={h.color} />
              <Label3D position={[h.pos[0], h.pos[1] - 0.35, 0]} align="below">
                <span className="block text-center" style={{ color: h.color }}>
                  {h.name}
                  <span className="block text-[10px] text-muted-foreground">
                    {h.ip} · {h.mac} · port {h.port}
                  </span>
                  {down && <span className="block text-[10px] text-danger">port err-disabled</span>}
                </span>
              </Label3D>
            </group>
          );
        })}

        {/* the switch, with its CAM table as a wall of slots behind it */}
        <Device
          pos={SWITCH}
          color={SCENE_COLORS.accent}
          size={[3.4, 0.4, 1.1]}
          glow={flooded ? 0.6 : 0.2}
        />
        <CamWall
          fill={flooded ? 1 : (portDown ? 3 : 4) / CAM_SLOTS}
          flooded={flooded}
          reducedMotion={reducedMotion}
        />
        <Label3D position={[0, 1.45, -0.55]} align="above">
          <span
            className="block rounded border bg-popover/90 px-2 py-1 text-[10px]"
            style={{ borderColor: flooded ? SCENE_COLORS.danger : SCENE_COLORS.border }}
          >
            <span className="block text-muted-foreground">
              switch MAC table {flooded ? `${CAM_SLOTS}/${CAM_SLOTS} FULL` : ''}
            </span>
            {macRows ?? (
              <span className="block text-danger">
                3a:91:… 7c:02:… e5:4d:… (all bogus)
                <span className="block text-muted-foreground">legit MACs aged out</span>
              </span>
            )}
          </span>
        </Label3D>

        {/* victim's ARP cache */}
        <Label3D position={[HOSTS.victim.pos[0], HOSTS.victim.pos[1] + 0.4, 0]} align="above">
          <span
            className="block rounded border bg-popover/90 px-2 py-1 text-[10px]"
            style={{ borderColor: arpOk ? SCENE_COLORS.border : SCENE_COLORS.danger }}
          >
            <span className="block text-muted-foreground">victim ARP cache</span>
            <span className={arpOk ? 'text-success' : 'text-danger'}>
              192.168.1.1 → {arpOk ? `${HOSTS.gateway.mac} ✓` : `${HOSTS.attacker.mac} ✗`}
            </span>
          </span>
        </Label3D>

        <Frames hop={hop} hopKey={runId * 10 + hopIndex} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton onClick={send} disabled={busy}>
          <Send className="size-3.5" />
          Victim → internet
        </SceneButton>
        <SceneButton onClick={poison} disabled={busy || portDown}>
          <Skull className="size-3.5" />
          Forge ARP reply
        </SceneButton>
        <SceneButton onClick={flood} disabled={busy || portDown || flooded}>
          <Droplets className="size-3.5" />
          MAC flood
        </SceneButton>
        <SceneButton onClick={() => setDai(d => !d)} active={dai} disabled={busy}>
          <ShieldCheck className="size-3.5" />
          Dynamic ARP Inspection
        </SceneButton>
        <SceneButton onClick={() => setPortSec(p => !p)} active={portSec} disabled={busy}>
          <Lock className="size-3.5" />
          Port security
        </SceneButton>
        <SceneButton onClick={reset}>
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
