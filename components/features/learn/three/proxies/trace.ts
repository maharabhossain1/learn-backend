/** Builds the hop-by-hop trace for the proxies scene: addresses, X-Forwarded-For, and who sees what. */

export type NodeId = 'client' | 'fwd' | 'rev' | 'app1' | 'app2';

export const IP: Record<NodeId, string> = {
  client: '198.51.100.7',
  fwd: '203.0.113.80',
  rev: '93.184.216.34', // the public address of the site, owned by Nginx
  app1: '10.0.0.11',
  app2: '10.0.0.12',
};
export const SPOOF = '1.1.1.1';

export type Hop = { from: NodeId; to: NodeId; src: string; dst: string; xff: string; text: string };
export type Trace = { hops: Hop[]; views: Partial<Record<NodeId, string[]>>; summary: string };

export function buildTrace(
  fwd: boolean,
  rev: boolean,
  spoof: boolean,
  backend: 'app1' | 'app2',
): Trace {
  const target: NodeId = rev ? backend : 'app1';
  // Without a reverse proxy, app-1 must hold the public IP itself.
  const ipOf = (n: NodeId) => (!rev && n === 'app1' ? IP.rev : IP[n]);
  const route: NodeId[] = [
    'client',
    ...(fwd ? (['fwd'] as const) : []),
    ...(rev ? (['rev'] as const) : []),
    target,
  ];
  let xff = spoof ? SPOOF : '';
  const hops: Hop[] = [];
  const views: Trace['views'] = {};

  views.client = fwd
    ? [`→ proxy ${IP.fwd}`, 'knows it is proxied']
    : [`→ ${IP.rev}`, rev ? 'thinks that IS the app' : 'talks to the app directly'];
  if (spoof) views.client.push(`sends XFF: ${SPOOF}`);

  for (let i = 0; i < route.length - 1; i++) {
    const from = route[i];
    const to = route[i + 1];
    const src = ipOf(from);
    if (from === 'rev') xff = xff ? `${xff}, ${ipOf(route[i - 1])}` : ipOf(route[i - 1]);
    const dst = to === 'fwd' ? IP.fwd : to === 'rev' || (!rev && to === 'app1') ? IP.rev : ipOf(to);
    let text = '';
    if (from === 'client')
      text = fwd
        ? 'The client deliberately sends its request to the forward proxy it was configured with.'
        : `The client opens a TCP connection to ${IP.rev}.`;
    if (from === 'fwd')
      text = `The forward proxy makes the request itself, from its own IP. The client's ${IP.client} stops here.`;
    if (from === 'rev')
      text = `Nginx picks a backend (round-robin), connects from its private side 10.0.0.2, and appends the peer it saw — ${ipOf(route[i - 1])} — to X-Forwarded-For.`;
    hops.push({ from, to, src: from === 'rev' ? '10.0.0.2' : src, dst, xff, text });
    if (to === 'fwd') views.fwd = [`peer ${src}`, 'resends from own IP', 'adds no XFF'];
    if (to === 'rev')
      views.rev = [
        `peer ${src}`,
        'appends peer to XFF',
        `→ ${target === 'app1' ? 'app-1' : 'app-2'}`,
      ];
  }

  const last = hops[hops.length - 1];
  const parts = xff ? xff.split(', ') : [];
  const trusted = parts[parts.length - 1] ?? '';
  views[target] = [`peer ${last.src}`, `XFF: ${xff || '(none)'}`];
  if (rev) views[target]?.push(`trust rightmost: ${trusted}`);

  let summary: string;
  if (!rev)
    summary = `No reverse proxy: the app is exposed on the public IP and sees the TCP peer directly — ${last.src}. ${fwd ? 'That is the forward proxy, not the user.' : 'That is the real client.'}${spoof ? ' With no proxy of your own, any X-Forwarded-For header is just client input — ignore it.' : ''}`;
  else if (spoof)
    summary = `The leftmost XFF value (${SPOOF}) was typed by the client — anyone can send it. Only the entry your own Nginx appended, ${trusted}, is trustworthy.`;
  else if (fwd)
    summary = `The app's peer is Nginx (10.0.0.2) and XFF says ${trusted} — the forward proxy, not the user. The forward proxy hid the client; the reverse proxy hid the backends.`;
  else
    summary = `The client only ever saw ${IP.rev} and has no idea Nginx exists. The app's TCP peer is Nginx, so the real client IP survives only in X-Forwarded-For.`;
  return { hops, views, summary };
}
