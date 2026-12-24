/**
 * Pure decision model for the TLS interception scene: given what the client
 * does and what the on-path attacker holds, who ends up talking to whom?
 */

export type CertKind = 'own-ca' | 'other-domain' | 'misissued';

export type Setup = {
  /** An attacker controls a hop between client and server */
  attacker: boolean;
  /** The very first request goes out as http:// (user typed the bare domain) */
  startsHttp: boolean;
  /** Client has an HSTS entry (or preload) for the domain */
  hsts: boolean;
  /** verify=False / rejectUnauthorized: false / InsecureSkipVerify */
  verifyOff: boolean;
  /** The attacker's root CA sits in the client's trust store (corporate inspection) */
  rootInstalled: boolean;
  /** Which certificate the attacker presents for api.example.com */
  cert: CertKind;
};

export type Outcome = {
  kind: 'direct' | 'mitm' | 'strip' | 'abort';
  /** What the client→attacker leg carries */
  clientLeg: 'tls' | 'plain' | 'none';
  /** Short verdict for the status line */
  verdict: string;
  /** What the attacker can read */
  attackerSees: string;
  /** The exact client-side error, when the client aborts */
  error?: string;
  /** Why — one or two sentences */
  why: string;
};

export const CERTS: Record<CertKind, { label: string; card: string; issuer: string }> = {
  'own-ca': {
    label: 'Forged by attacker CA',
    card: 'CN=api.example.com',
    issuer: 'issuer: Evil Root CA',
  },
  'other-domain': {
    label: 'Valid cert, wrong name',
    card: 'CN=evil.example.net',
    issuer: "issuer: Let's Encrypt",
  },
  misissued: {
    label: 'Mis-issued by public CA',
    card: 'CN=api.example.com',
    issuer: 'issuer: Sloppy Public CA',
  },
};

export const INITIAL_SETUP: Setup = {
  attacker: true,
  startsHttp: false,
  hsts: false,
  verifyOff: false,
  rootInstalled: false,
  cert: 'own-ca',
};

export function evaluate(s: Setup): Outcome {
  if (!s.attacker)
    return {
      kind: 'direct',
      clientLeg: 'tls',
      verdict: 'One TLS session, end to end',
      attackerSees: '—',
      why: 'Nobody on the path. The real certificate validates and keys are shared only by client and server.',
    };

  if (s.startsHttp && !s.hsts)
    return {
      kind: 'strip',
      clientLeg: 'plain',
      verdict: 'SSL stripped — client speaks plain HTTP to the attacker',
      attackerSees: 'POST /login password=hunter2',
      why: 'The first request went out as http://. The attacker answers it, keeps the client on HTTP and talks HTTPS to the server itself. No certificate is ever checked. Turn on HSTS.',
    };

  const upgraded = s.startsHttp && s.hsts ? 'HSTS upgraded http:// to https:// before sending. ' : '';

  if (s.cert === 'misissued')
    return {
      kind: 'mitm',
      clientLeg: 'tls',
      verdict: 'MITM succeeds — the chain is valid',
      attackerSees: 'GET /v1/me  Authorization: Bearer eyJ…',
      why: `${upgraded}A public CA signed a cert it should not have. Validation cannot catch this — but the cert must be logged in Certificate Transparency, where the domain owner's monitor can spot it.`,
    };

  if (s.verifyOff)
    return {
      kind: 'mitm',
      clientLeg: 'tls',
      verdict: 'MITM succeeds — verification disabled',
      attackerSees: 'GET /v1/me  Authorization: Bearer eyJ…',
      why: `${upgraded}With verification off the client accepts any certificate: wrong issuer, wrong name, expired. Encryption still happens — to the attacker.`,
    };

  if (s.cert === 'own-ca' && s.rootInstalled)
    return {
      kind: 'mitm',
      clientLeg: 'tls',
      verdict: 'Interception succeeds — the client trusts the interceptor',
      attackerSees: 'GET /v1/me  Authorization: Bearer eyJ…',
      why: `${upgraded}An installed root CA makes the interceptor a legitimate issuer for every domain. This is exactly how corporate TLS inspection and debugging proxies work.`,
    };

  if (s.cert === 'other-domain')
    return {
      kind: 'abort',
      clientLeg: 'none',
      verdict: 'Client aborts the handshake',
      attackerSees: 'a ClientHello (SNI api.example.com), then nothing',
      error:
        "certificate verify failed: Hostname mismatch, certificate is not valid for 'api.example.com'",
      why: `${upgraded}The chain is fine — a real CA signed it — but for a different name. Hostname checking is half of validation.`,
    };

  return {
    kind: 'abort',
    clientLeg: 'none',
    verdict: 'Client aborts the handshake',
    attackerSees: 'a ClientHello (SNI api.example.com), then nothing',
    error: 'x509: certificate signed by unknown authority',
    why: `${upgraded}The name matches, but the chain ends at a root the client does not trust.${s.hsts ? ' With HSTS a browser also removes the "proceed anyway" button.' : ''}`,
  };
}
