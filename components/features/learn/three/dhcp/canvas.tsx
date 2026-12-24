'use client';

import { Line } from '@react-three/drei';
import { Play, PowerOff, RotateCcw, ShieldCheck, Skull, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  type ClientCfg,
  Device,
  DiscoverFlood,
  type Hop,
  HOP_MS,
  MSG_COLOR,
  type NodeId,
  NODES,
  Packet,
  POOL_SIZE,
  PoolGauge,
  type Shot,
  SWITCH,
} from '@/components/features/learn/three/dhcp/parts';
import {
  Label3D,
  SCENE_COLORS,
  SceneButton,
  SceneCanvas,
  SceneControls,
} from '@/components/features/learn/three/scene-canvas';
import { useSceneEnv } from '@/components/features/learn/three/scene-frame';

const INTRO =
  'One LAN segment (one VLAN) behind a switch. The laptop on the left just joined and has no IP address. Press "Run DORA".';

const OFFER_TAG = { server: 'OFFER .50 gw .1', rogue: 'OFFER .77 gw .66' } as const;

export default function DhcpScene() {
  const { reducedMotion, inView } = useSceneEnv();
  const [rogue, setRogue] = useState(false);
  const [snooping, setSnooping] = useState(false);
  const [serverUp, setServerUp] = useState(true);
  const [pool, setPool] = useState(POOL_SIZE);
  const [cfg, setCfg] = useState<ClientCfg | null>(null);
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
      reducedMotion ? HOP_MS * 1.6 : HOP_MS,
    );
    return () => clearTimeout(t);
  }, [hops, hopIndex, inView, reducedMotion]);

  const run = (h: Hop[]) => {
    setHops(h);
    setHopIndex(0);
    setRunId(r => r + 1);
  };

  const P = (n: NodeId) => NODES[n].pos;
  const flood = (except: NodeId, color: string, tag?: string): Shot[] =>
    (['client', 'peer', 'server', ...(rogue ? ['rogue' as const] : [])] as NodeId[])
      .filter(n => n !== except)
      .map((n, i) => ({ from: SWITCH, to: P(n), color, tag: i === 0 ? tag : undefined }));

  const dora = () => {
    setCfg(null);
    const offerers: Array<'server' | 'rogue'> = [];
    if (serverUp && pool > 0) offerers.push('server');
    if (rogue) offerers.push('rogue');
    const reached = offerers.filter(o => !(o === 'rogue' && snooping));
    const winner = reached.includes('rogue') ? 'rogue' : (reached[0] ?? null);

    const h: Hop[] = [
      {
        shots: [{ from: P('client'), to: SWITCH, color: MSG_COLOR.discover, tag: 'DISCOVER' }],
        text: 'No address yet, so the laptop sends from 0.0.0.0:68 to 255.255.255.255:67: a broadcast. It has no idea where the server is, or whether there is one.',
      },
      {
        shots: flood('client', MSG_COLOR.discover, 'DISCOVER (broadcast)'),
        text: 'A switch must copy a broadcast out of every port in the VLAN. The printer gets it too and ignores it. Every DHCP server on the segment hears it.',
      },
    ];

    const silence = (why: string): Hop => ({
      shots: [],
      text: why,
      done: () =>
        setCfg({ kind: 'apipa', ip: '169.254.37.112/16', gw: 'none', dns: 'none' }),
    });
    const apipaText =
      'After about a minute of retried DISCOVERs the OS gives up and picks a random 169.254.x.x link-local address (APIPA). No gateway, no DNS. If you see 169.254 in `ip addr`, DHCP failed — the internet is fine.';

    if (offerers.length === 0) {
      h.push({
        ...silence(apipaText),
        text: !serverUp
          ? 'Silence. The server is down, so nobody answers. The client retries DISCOVER with growing, randomised gaps (about 4, 8, 16 s).'
          : 'Silence. The pool is empty after the starvation attack, so the real server has nothing to offer. The client keeps retrying.',
      });
      h.push({ shots: [], text: apipaText });
      run(h);
      return;
    }

    h.push({
      shots: offerers.map(o => ({
        from: P(o),
        to: SWITCH,
        color: o === 'rogue' ? MSG_COLOR.rogue : MSG_COLOR.offer,
        tag: OFFER_TAG[o],
        drop: o === 'rogue' && snooping,
        speed: o === 'rogue' ? 1.7 : 1,
      })),
      text:
        rogue && snooping
          ? 'DHCP snooping: only the uplink to the real server is a trusted port. A server message (OFFER/ACK) arriving on an untrusted port is discarded by the switch.'
          : rogue
            ? 'Both servers answer. The rogue is one hop away and idle, so its OFFER often wins the race.'
            : !serverUp || pool === 0
              ? 'Only the rogue answers.'
              : 'The server picks a free address from its pool and makes an OFFER: 192.168.1.50 plus mask, router, DNS and lease time. Nothing is committed yet.',
    });

    if (!winner) {
      h.push({ ...silence(apipaText), text: 'The only OFFER was dropped at the switch. The client hears nothing and keeps retrying.' });
      h.push({ shots: [], text: apipaText });
      run(h);
      return;
    }

    h.push({
      shots: reached.map(o => ({
        from: SWITCH,
        to: P('client'),
        color: o === 'rogue' ? MSG_COLOR.rogue : MSG_COLOR.offer,
        speed: o === 'rogue' ? 1.7 : 1,
      })),
      text:
        winner === 'rogue'
          ? 'The client takes the first OFFER it gets. If the real one arrives later, it is simply ignored.'
          : 'The OFFER reaches the laptop (to its MAC, or as a broadcast if the client asked for that).',
    });
    h.push({
      shots: [
        {
          from: P('client'),
          to: SWITCH,
          color: MSG_COLOR.request,
          tag: `REQUEST server=${NODES[winner].ip}`,
        },
      ],
      text: 'The REQUEST is broadcast too — the client still has no address. It names the chosen server (option 54), which also tells any other server that its offer lost.',
    });
    h.push({
      shots: flood('client', MSG_COLOR.request),
      text: 'Flooded to every port again. A server that was not named releases the address it had held for this client.',
    });
    h.push({
      shots: [
        {
          from: P(winner),
          to: SWITCH,
          color: winner === 'rogue' ? MSG_COLOR.rogue : MSG_COLOR.ack,
          tag: 'ACK',
        },
      ],
      text: 'The chosen server commits the lease and answers ACK.',
    });
    h.push({
      shots: [
        {
          from: SWITCH,
          to: P('client'),
          color: winner === 'rogue' ? MSG_COLOR.rogue : MSG_COLOR.ack,
        },
      ],
      text:
        winner === 'rogue'
          ? 'Bound — to the attacker. Gateway and DNS are 192.168.1.66, so every packet and every lookup now goes through the rogue box. A man-in-the-middle with zero exploits.'
          : 'Bound: 192.168.1.50/24, gateway .1, DNS .1, 24 h lease. The client will try to renew at T1 = 12 h.',
      done: () => {
        if (winner === 'rogue') {
          setCfg({ kind: 'rogue', ip: '192.168.1.77/24', gw: '192.168.1.66', dns: '192.168.1.66' });
        } else {
          setPool(p => p - 1);
          setCfg({ kind: 'ok', ip: '192.168.1.50/24', gw: '192.168.1.1', dns: '192.168.1.1' });
        }
      },
    });
    run(h);
  };

  const starve = () => {
    setCfg(null);
    run([
      {
        shots: [],
        stream: true,
        text: 'The attacker sends thousands of DISCOVERs, each from a made-up MAC address. The server reserves a lease for every “new client”.',
      },
      {
        shots: [],
        stream: true,
        text: snooping
          ? 'Snooping rate-limits DHCP on untrusted ports (port security also caps MACs per port), so only a trickle reaches the server.'
          : 'The pool drains in seconds.',
        done: () => setPool(p => (snooping ? Math.max(0, p - 4) : 0)),
      },
      {
        shots: [],
        text: snooping
          ? 'The pool survives. Now run DORA: real clients still get addresses.'
          : 'Pool empty. Real clients now get no OFFER from the real server — turn on the rogue server and run DORA to see why attackers do this first.',
      },
    ]);
  };

  const cfgColor =
    cfg?.kind === 'ok' ? 'text-success' : cfg?.kind === 'rogue' ? 'text-danger' : 'text-warning';
  const toggles = (
    <>
      <SceneButton onClick={() => setRogue(r => !r)} active={rogue} disabled={busy}>
        <Skull className="size-3.5" />
        Rogue server
      </SceneButton>
      <SceneButton onClick={() => setSnooping(s => !s)} active={snooping} disabled={busy}>
        <ShieldCheck className="size-3.5" />
        DHCP snooping
      </SceneButton>
      <SceneButton onClick={() => setServerUp(s => !s)} active={!serverUp} disabled={busy}>
        <PowerOff className="size-3.5" />
        Server down
      </SceneButton>
    </>
  );

  return (
    <>
      <SceneCanvas camera={{ position: [-0.2, 1.2, 10.2], fov: 45 }} target={[-0.3, 0.1, 0]}>
        {/* cables */}
        {(Object.keys(NODES) as NodeId[]).map(n => (
          <Line
            key={n}
            points={[SWITCH, NODES[n].pos]}
            color={
              snooping && n === 'server'
                ? SCENE_COLORS.success
                : n === 'rogue' && !rogue
                  ? SCENE_COLORS.border
                  : SCENE_COLORS.muted
            }
            lineWidth={snooping && n === 'server' ? 2 : 1}
            transparent
            opacity={0.6}
          />
        ))}
        {/* switch */}
        <Device
          pos={SWITCH}
          color={snooping ? SCENE_COLORS.success : SCENE_COLORS.warning}
          size={[1.5, 0.32, 0.9]}
        />
        <Label3D position={[SWITCH[0], SWITCH[1] - 0.3, 0.45]} align="below">
          <span className="block text-center">
            switch
            <span
              className={`block text-[10px] ${snooping ? 'text-success' : 'text-muted-foreground'}`}
            >
              snooping {snooping ? 'ON · 1 trusted port' : 'off'}
            </span>
          </span>
        </Label3D>

        {/* client */}
        <Device pos={NODES.client.pos} color={SCENE_COLORS.text} />
        <Label3D position={[NODES.client.pos[0], NODES.client.pos[1] + 0.3, 0]} align="above">
          <span className="block text-center">
            new laptop
            <span className="block text-[10px] text-muted-foreground">
              {cfg ? cfg.ip : '0.0.0.0 · no address'}
            </span>
          </span>
        </Label3D>
        {cfg && (
          <Label3D position={[NODES.client.pos[0], NODES.client.pos[1] - 0.35, 0]} align="below">
            <span className={`block rounded border border-border bg-popover/90 px-2 py-1 text-[10px] ${cfgColor}`}>
              {cfg.kind === 'apipa' ? 'APIPA (self-assigned)' : cfg.kind === 'rogue' ? 'lease from ROGUE' : 'lease from real server'}
              <span className="block text-muted-foreground">
                gw {cfg.gw} · dns {cfg.dns}
              </span>
            </span>
          </Label3D>
        )}

        {/* bystander */}
        <Device pos={NODES.peer.pos} color={SCENE_COLORS.muted} size={[0.6, 0.4, 0.45]} />
        <Label3D position={[NODES.peer.pos[0], NODES.peer.pos[1] + 0.28, 0]} align="above">
          <span className="text-muted-foreground">printer {NODES.peer.ip}</span>
        </Label3D>

        {/* real server */}
        <Device
          pos={NODES.server.pos}
          color={serverUp ? SCENE_COLORS.accent : SCENE_COLORS.danger}
          dim={!serverUp}
        />
        <PoolGauge free={pool} />
        <Label3D position={[NODES.server.pos[0], NODES.server.pos[1] - 0.3, 0]} align="below">
          <span className="block text-center text-accent">
            DHCP server {serverUp ? '' : '(down)'}
            <span className="block text-[10px] text-muted-foreground">
              {NODES.server.ip} · pool .50–.149
            </span>
          </span>
        </Label3D>

        {/* rogue / attacker */}
        <Device pos={NODES.rogue.pos} color={SCENE_COLORS.danger} dim={!rogue} />
        <Label3D position={[NODES.rogue.pos[0], NODES.rogue.pos[1] + 0.3, 0]} align="above">
          <span className={`block text-center ${rogue ? 'text-danger' : 'text-muted-foreground'}`}>
            {rogue ? 'rogue DHCP server' : 'attacker laptop'}
            <span className="block text-[10px] text-muted-foreground">
              {NODES.rogue.ip} · {snooping ? 'untrusted port' : 'any port'}
            </span>
          </span>
        </Label3D>

        {hop?.shots.map((s, i) => (
          <Packet
            key={`${runId}-${hopIndex}-${i}`}
            shot={s}
            hopKey={runId * 100 + hopIndex}
            reducedMotion={reducedMotion}
          />
        ))}
        {hop?.stream && <DiscoverFlood blocked={snooping} reducedMotion={reducedMotion} />}
      </SceneCanvas>
      <SceneControls>
        <SceneButton onClick={dora} disabled={busy}>
          <Play className="size-3.5" />
          Run DORA
        </SceneButton>
        {toggles}
        <SceneButton onClick={starve} disabled={busy}>
          <Zap className="size-3.5" />
          Starvation attack
        </SceneButton>
        <SceneButton
          onClick={() => {
            setHops(null);
            setRogue(false);
            setSnooping(false);
            setServerUp(true);
            setPool(POOL_SIZE);
            setCfg(null);
            setStatus(INTRO);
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
