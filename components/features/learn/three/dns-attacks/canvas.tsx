'use client';

import { Line } from '@react-three/drei';
import { Dices, Repeat, RotateCcw, Shuffle, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  FORGED_PER_RACE,
  guessSpace,
  KAMINSKY_CAP,
  oneIn,
  PORTS,
  raceOdds,
  racesUntilHit,
} from '@/components/features/learn/three/dns-attacks/odds';
import {
  type Hop,
  NODES,
  type NodeId,
  Packet,
  ServerBox,
  Spray,
} from '@/components/features/learn/three/dns-attacks/parts';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

const REAL_IP = '198.51.100.10';
const EVIL_IP = '203.0.113.66';
const INTRO =
  'A shared recursive resolver. The attacker can’t see its queries — they have to guess the transaction ID (and maybe the source port) of a query in flight, and get a forged reply in before the real one. Start with one race.';

type Cache = 'clean' | 'poisoned';
const hex = (n: number) => `0x${n.toString(16).padStart(4, '0')}`;

export default function DnsPoisoningScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [randomPorts, setRandomPorts] = useState(false);
  const [dnssec, setDnssec] = useState(false);
  const [cache, setCache] = useState<Cache>('clean');
  const [wwwCached, setWwwCached] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [hops, setHops] = useState<Hop[] | null>(null);
  const [hopIndex, setHopIndex] = useState(0);
  const [runId, setRunId] = useState(0);
  const [status, setStatus] = useState(INTRO);

  const hop = hops?.[hopIndex] ?? null;
  const busy = hops !== null;
  const p = raceOdds(randomPorts);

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
      reducedMotion ? hops[hopIndex].ms * 1.3 : hops[hopIndex].ms,
    );
    return () => clearTimeout(t);
  }, [hops, hopIndex, inView, reducedMotion]);

  const race = (kaminsky: boolean) => {
    const txid = Math.floor(Math.random() * 65_536);
    const port = randomPorts ? 32_768 + Math.floor(Math.random() * PORTS) : 53;
    const name = kaminsky ? `${Math.random().toString(36).slice(2, 7)}.bank.example` : 'www.bank.example';
    const races = kaminsky ? racesUntilHit(p, Math.random()) : Math.random() < p ? 1 : null;
    const hit = races !== null;
    const guess = randomPorts ? 'TXID and port' : 'TXID';

    let outcome: Pick<Hop, 'tag' | 'tone' | 'text' | 'done'>;
    if (hit && dnssec) {
      outcome = {
        tag: 'SERVFAIL (bogus signature)',
        tone: 'query',
        text: `Race #${races} matched the ${guess} — but the forged records carry no valid RRSIG that chains up to the root. The validating resolver marks them bogus, caches nothing and answers SERVFAIL. A brief outage, not a hijack.`,
        done: () => setFlash(SCENE_COLORS.violet),
      };
    } else if (hit) {
      outcome = {
        tag: `www.bank.example → ${EVIL_IP} ✗`,
        tone: 'forged',
        text: kaminsky
          ? `Race #${races} guessed the ${guess}. The forged reply also carried an NS record handing all of bank.example to ns.evil.example, and the resolver cached it. Every user of this resolver now gets the attacker’s IP for any bank.example name until that TTL expires.`
          : `A one-in-${Math.round(1 / p).toLocaleString('en-US')} hit: the forged A record was accepted and cached. Every user of this resolver is now sent to ${EVIL_IP}.`,
        done: () => {
          setCache('poisoned');
          setFlash(SCENE_COLORS.danger);
        },
      };
    } else {
      outcome = {
        tag: `www.bank.example → ${REAL_IP} ✓`,
        tone: 'legit',
        text: kaminsky
          ? `${KAMINSKY_CAP.toLocaleString('en-US')} races, no match. With ${guessSpace(true).toLocaleString('en-US')} TXID × port combinations the attacker expects to need about ${Math.round(1 / p).toLocaleString('en-US')} races — and each one is a burst of spoofed packets that monitoring notices.`
          : 'The real answer arrived first and the forged replies were thrown away. Worse for the attacker: the real record is now cached for its TTL (say an hour), so they can’t race for www.bank.example again until it expires. That wait is what made poisoning impractical before 2008. Now try Kaminsky.',
        done: () => {
          if (!kaminsky) setWwwCached(true);
          setFlash(SCENE_COLORS.success);
        },
      };
    }

    setFlash(null);
    setHops([
      {
        from: 'attacker',
        to: 'resolver',
        tag: `q: ${name}?`,
        tone: 'query',
        ms: 1000,
        text: kaminsky
          ? `The attacker asks for a random name that has never been looked up, so it can’t be cached. Each new name is a fresh race — no waiting for a TTL.`
          : 'The attacker triggers a lookup. Anyone can — by querying an open resolver, or getting a victim’s browser to load an image from that name.',
      },
      {
        from: 'resolver',
        to: 'auth',
        tag: `TXID ${hex(txid)} · src port ${port}`,
        tone: 'query',
        ms: 1000,
        text: `The resolver asks the authoritative server. Only these two know the TXID${randomPorts ? ' and the random source port' : ' — the port is always 53, so that part is free to guess'}.`,
        done: () => setPending(`${name} · TXID ${hex(txid)} · port ${port}`),
      },
      {
        from: 'auth',
        to: 'resolver',
        tag: kaminsky ? `real answers · races 1…${hit ? races : '10,000'}` : `real answer · TXID ${hex(txid)}`,
        tone: 'legit',
        ms: kaminsky ? 3200 : 2200,
        spray: true,
        text: `Race! The real answer needs a full round trip. Meanwhile ${FORGED_PER_RACE} forged replies arrive, each guessing a different ${guess}. The resolver accepts the first reply whose ID, port and question match.`,
        done: () => setPending(null),
      },
      { from: 'resolver', to: 'client', ms: 1000, ...outcome },
    ]);
    setHopIndex(0);
    setRunId(r => r + 1);
  };

  const reset = () => {
    setHops(null);
    setCache('clean');
    setWwwCached(false);
    setPending(null);
    setFlash(null);
    setStatus(INTRO);
  };

  const link = (a: NodeId, b: NodeId, color: string = SCENE_COLORS.border) => (
    <Line points={[NODES[a].pos, NODES[b].pos]} color={color} lineWidth={1} transparent opacity={0.6} />
  );

  return (
    <>
      <SceneCanvas camera={{ position: [-0.5, 1.1, 9.6], fov: 45 }} target={[-0.5, 0, 0]}>
        {link('client', 'resolver')}
        {link('resolver', 'auth')}
        {link('attacker', 'resolver', SCENE_COLORS.danger)}
        {(Object.keys(NODES) as NodeId[]).map(id => (
          <group key={id}>
            <ServerBox id={id} flash={id === 'resolver' ? flash : null} />
            <Label3D position={[NODES[id].pos[0], NODES[id].pos[1] - 0.42, 0]} align="below">
              <span className="block text-center" style={{ color: NODES[id].color }}>
                {NODES[id].name}
                <span className="block text-[10px] text-muted-foreground">{NODES[id].sub}</span>
              </span>
            </Label3D>
          </group>
        ))}

        {/* resolver state */}
        <Label3D position={[NODES.resolver.pos[0], NODES.resolver.pos[1] + 0.5, 0]} align="above">
          <span
            className="block rounded border bg-popover/90 px-2 py-1 text-[10px]"
            style={{ borderColor: cache === 'poisoned' ? SCENE_COLORS.danger : SCENE_COLORS.border }}
          >
            <span className="block text-muted-foreground">
              resolver cache {dnssec && <span style={{ color: SCENE_COLORS.violet }}>· validating DNSSEC</span>}
            </span>
            {cache === 'poisoned' ? (
              <span className="block text-danger">bank.example → ns.evil.example ✗</span>
            ) : (
              <span className="block text-success">bank.example NS → ns1.bank.example ✓</span>
            )}
            {wwwCached && <span className="block">www.bank.example A {REAL_IP} · TTL 3600</span>}
            {pending && <span className="block text-warning">waiting: {pending}</span>}
          </span>
        </Label3D>

        {/* attacker's odds */}
        <Label3D position={[NODES.attacker.pos[0], -0.25, 0]}>
          <span className="block rounded border border-danger/50 bg-popover/90 px-2 py-1 text-[10px]">
            <span className="block text-muted-foreground">attacker’s odds</span>
            guess space: {randomPorts ? '65,536 × 28,232' : '65,536 TXIDs'}
            <span className="block">
              {FORGED_PER_RACE} forgeries/race → <span className="text-danger">{oneIn(p)}</span>
            </span>
          </span>
        </Label3D>

        <Spray active={hop?.spray === true} reducedMotion={reducedMotion} />
        <Packet hop={hop} hopKey={runId * 10 + hopIndex} reducedMotion={reducedMotion} />
      </SceneCanvas>
      <SceneControls>
        <SceneButton onClick={() => race(false)} disabled={busy || wwwCached || cache === 'poisoned'}>
          <Dices className="size-3.5" />
          {wwwCached ? 'One race (cached — wait TTL)' : 'One race for www'}
        </SceneButton>
        <SceneButton onClick={() => race(true)} disabled={busy || cache === 'poisoned'}>
          <Repeat className="size-3.5" />
          Kaminsky: random names
        </SceneButton>
        <SceneButton onClick={() => setRandomPorts(r => !r)} active={randomPorts} disabled={busy}>
          <Shuffle className="size-3.5" />
          Source-port randomisation
        </SceneButton>
        <SceneButton onClick={() => setDnssec(d => !d)} active={dnssec} disabled={busy}>
          <ShieldCheck className="size-3.5" />
          DNSSEC validation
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
