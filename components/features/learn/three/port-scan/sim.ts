/** Pure model of one scanner probing one lab VM. No three.js here. */

export type ScanType = 'syn' | 'connect' | 'udp';
export type Fw = 'off' | 'drop' | 'reject';
export type PortState = 'open' | 'closed' | 'filtered' | 'open|filtered';
export type Reply = 'synack' | 'rst' | 'icmp-admin' | 'icmp-port' | 'udp' | 'none';
export type LogSource = 'fw' | 'app' | 'ids';
export type Log = { id: number; src: LogSource; text: string };

type PortDef = {
  port: number;
  service: string;
  /** a process is bound and listening */
  listening: boolean;
  /** the firewall policy allows it */
  allowed: boolean;
  /** UDP service that ignores an unexpected probe */
  silent?: boolean;
  /** what the service logs when a full TCP connection opens and closes without data */
  appLog?: string;
};

export const SCANNER_IP = '192.168.56.1';
export const TARGET_IP = '192.168.56.10';
export const IDS_THRESHOLD = 6;

export const TCP_PORTS: PortDef[] = [
  {
    port: 22,
    service: 'ssh',
    listening: true,
    allowed: true,
    appLog: `sshd[812]: Connection closed by ${SCANNER_IP} port 41022 [preauth]`,
  },
  { port: 80, service: 'http', listening: true, allowed: true },
  { port: 443, service: 'https', listening: true, allowed: true },
  { port: 3000, service: 'dev server', listening: false, allowed: false },
  { port: 3306, service: 'mysql', listening: false, allowed: false },
  {
    port: 5432,
    service: 'postgres',
    listening: true,
    allowed: false,
    appLog: 'postgres[57]: LOG:  incomplete startup packet',
  },
  { port: 6379, service: 'redis', listening: true, allowed: false },
  { port: 8080, service: 'http-alt', listening: false, allowed: false },
  { port: 9200, service: 'elasticsearch', listening: false, allowed: false },
  { port: 27017, service: 'mongodb', listening: false, allowed: false },
];

export const UDP_PORTS: PortDef[] = [
  { port: 53, service: 'dns', listening: true, allowed: true },
  { port: 67, service: 'dhcp', listening: false, allowed: false },
  { port: 69, service: 'tftp', listening: false, allowed: false },
  { port: 123, service: 'ntp', listening: true, allowed: true },
  { port: 137, service: 'netbios', listening: false, allowed: false },
  { port: 161, service: 'snmp', listening: true, allowed: false },
  { port: 500, service: 'ike', listening: false, allowed: false },
  { port: 514, service: 'syslog', listening: true, allowed: true, silent: true },
  { port: 1900, service: 'ssdp', listening: false, allowed: false },
  { port: 5353, service: 'mdns', listening: false, allowed: false },
];

export const portsFor = (type: ScanType) => (type === 'udp' ? UDP_PORTS : TCP_PORTS);

export type ProbeResult = {
  state: PortState;
  reply: Reply;
  /** the probe never reached the host: the firewall handled it */
  atWall: boolean;
  out: string;
  back: string | null;
  explain: string;
  logs: Array<{ src: LogSource; text: string }>;
};

export function probe(p: PortDef, type: ScanType, fw: Fw): ProbeResult {
  const udp = type === 'udp';
  const out = udp ? `UDP → :${p.port}` : `SYN → :${p.port}`;
  const blocked = fw !== 'off' && !p.allowed;

  if (blocked) {
    const proto = udp ? 'UDP' : 'TCP';
    const log = {
      src: 'fw' as const,
      text: `${fw === 'drop' ? 'DROP' : 'REJECT'} SRC=${SCANNER_IP} DST=${TARGET_IP} PROTO=${proto} DPT=${p.port}${udp ? '' : ' SYN'}`,
    };
    if (fw === 'drop')
      return {
        state: udp ? 'open|filtered' : 'filtered',
        reply: 'none',
        atWall: true,
        out,
        back: null,
        explain: `:${p.port} — silence. The firewall dropped the probe; the scanner retries, waits, then marks it ${udp ? 'open|filtered' : 'filtered'}.${p.listening ? ` (${p.service} really is listening behind it.)` : ''}`,
        logs: [log],
      };
    return {
      state: 'filtered',
      reply: 'icmp-admin',
      atWall: true,
      out,
      back: 'ICMP admin-prohibited',
      explain: `:${p.port} — the firewall answered with ICMP “administratively prohibited”. Fast for the scanner, and it proves a firewall is there: filtered.`,
      logs: [log],
    };
  }

  if (!udp) {
    if (!p.listening)
      return {
        state: 'closed',
        reply: 'rst',
        atWall: false,
        out,
        back: 'RST',
        explain: `:${p.port} — the host's kernel replied RST: nothing listens here. Closed, and the host is clearly alive.`,
        logs: [],
      };
    const logs =
      type === 'connect' && p.appLog ? [{ src: 'app' as const, text: p.appLog }] : [];
    return {
      state: 'open',
      reply: 'synack',
      atWall: false,
      out,
      back: 'SYN-ACK',
      explain:
        type === 'syn'
          ? `:${p.port} — SYN-ACK: open. The scanner's kernel never opened this connection, so it answers RST and ${p.service} never sees a client.`
          : `:${p.port} — SYN-ACK: open. connect() finishes the handshake and closes it, so ${p.service} sees a real connection${p.appLog ? ' and logs it' : ''}.`,
      logs,
    };
  }

  if (!p.listening)
    return {
      state: 'closed',
      reply: 'icmp-port',
      atWall: false,
      out,
      back: 'ICMP port unreachable',
      explain: `:${p.port} — ICMP port unreachable from the host: closed. Kernels rate-limit these errors, which is why UDP scans are slow.`,
      logs: [],
    };
  if (p.silent)
    return {
      state: 'open|filtered',
      reply: 'none',
      atWall: false,
      out,
      back: null,
      explain: `:${p.port} — ${p.service} is listening but ignores a probe it doesn't understand. No reply looks exactly like a firewall drop: open|filtered.`,
      logs: [],
    };
  return {
    state: 'open',
    reply: 'udp',
    atWall: false,
    out,
    back: `${p.service} reply`,
    explain: `:${p.port} — the scanner sent a real ${p.service} request and got an answer. Only a protocol-specific probe proves a UDP port open.`,
    logs: [],
  };
}

export function summary(type: ScanType, fw: Fw, states: PortState[]): string {
  const count = (s: PortState) => states.filter(x => x === s).length;
  const head = `open ${count('open')} · closed ${count('closed')} · filtered ${count('filtered')}${type === 'udp' ? ` · open|filtered ${count('open|filtered')}` : ''}. `;
  if (type === 'udp')
    return (
      head +
      'Silence is ambiguous over UDP: syslog on 514 is running, yet it scores the same as a dropped port.'
    );
  if (fw === 'off')
    return (
      head +
      'Postgres and Redis answer anyone who can reach this VM — the exposure a threat model should have caught. Turn the firewall on and scan again.'
    );
  if (fw === 'drop')
    return (
      head +
      'Only the allowed services are visible; everything else is a black hole. Postgres is still running, just unreachable from here.'
    );
  return (
    head +
    'REJECT gives the same verdict as DROP, but instantly — friendlier to legitimate clients, slightly more informative to a scanner.'
  );
}
