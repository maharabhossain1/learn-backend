import type { Metadata } from 'next';

import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { TlsKeyExchange3D } from '@/components/features/learn/three/tls';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'TLS',
  description: 'The TLS 1.3 handshake animated — how HTTPS earns the lock icon.',
};

export default function TlsPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 05"
        title="TLS — Transport Layer Security"
        intro="TCP delivers bytes reliably — to anyone listening on the wire, in plaintext. TLS wraps that stream so only the two endpoints can read it, and so the client knows it's really talking to the right server. HTTPS is just HTTP inside TLS inside TCP."
      />

      <ConceptBlock title="Three promises">
        <p>
          TLS gives you exactly three guarantees: <strong>confidentiality</strong> (traffic is
          encrypted — a coffee-shop sniffer sees noise), <strong>integrity</strong> (any tampering
          is detected), and <strong>authentication</strong> (a certificate chain proves the server
          is who it claims). Note what&apos;s missing: TLS does not hide <em>which host</em> you
          talk to (the domain leaks via SNI and DNS), and it says nothing about whether the server
          itself is trustworthy.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The key trick: asymmetric bootstraps symmetric">
        <p>
          Symmetric encryption (AES) is fast but both sides need the same secret key — how do you
          share it over a wire an attacker can read? <strong>Key exchange</strong>: each side
          generates a key pair, they swap public halves, and each combines its private half with the
          other&apos;s public half. Both arrive at the same shared secret;{' '}
          <strong>an eavesdropper who saw both public halves cannot compute it</strong>. That shared
          secret then keys fast symmetric encryption for the actual data. This is Diffie-Hellman —
          the single most important idea in TLS.
        </p>
      </ConceptBlock>

      <Predict
        question="Eve sits on the café Wi-Fi and records every byte of your TLS 1.3 handshake, including both public key shares. Can she compute the session key from what she recorded?"
        options={[
          'Yes — the two public shares together are all the key is made from',
          'No — each side’s private value never crosses the wire, and combining the two public shares gives a different value',
          'Yes, if she also downloads the server’s public certificate',
          'No — but only because the key shares are encrypted with the server’s certificate',
        ]}
        answer={1}
        explanation="The shared secret is (base + a + b); the wire only ever carries (base + a) and (base + b). Combining those gives base twice, and separating a or b back out is the hard problem the whole scheme rests on. The certificate plays no part in hiding the key — it proves who you are talking to, which is what stops an active man-in-the-middle. In the scene, step to 6/7 and compare Eve’s colour with the glowing shared one."
      >
        <TlsKeyExchange3D />
      </Predict>

      <ConceptBlock title="The TLS 1.3 handshake — one round trip">
        <p>
          TLS 1.3 (2018) squeezed the handshake to a single RTT by having the client send its key
          share optimistically in the very first message. This runs <em>after</em> the TCP handshake
          — the full cost of a fresh HTTPS connection is 2 RTTs:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="TLS 1.3 handshake (after TCP is established)"
        leftActor="Client"
        rightActor="Server :443"
        autoPlayMs={1800}
        steps={[
          {
            from: 'left',
            label: 'ClientHello + key share',
            detail:
              '"I speak TLS 1.3, here are my supported ciphers, here\'s my public key share, and I want to reach api.example.com (SNI)." The key share sent up front is the 1-RTT trick.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'ServerHello + key share',
            detail:
              'Server picks a cipher and sends its own public key share. Both sides can now compute the shared secret — everything after this line is already encrypted.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Certificate + verify + Finished',
            detail:
              'All encrypted, all in the same flight: the server presents its certificate chain (its public key signed by a Certificate Authority), signs the handshake transcript to prove it holds the private key, and sends its own Finished. This is what stops an attacker sitting in the middle.',
          },
          {
            from: 'left',
            label: 'Finished',
            detail:
              'Client validates the chain against its trusted CA store, checks the hostname matches, and sends its Finished. Handshake complete in one round trip.',
          },
          {
            from: 'left',
            label: 'DATA GET /users (encrypted)',
            detail:
              'Application data flows, encrypted with AES-GCM under the shared secret. This is the moment the browser shows the lock icon.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Certificates: the trust chain">
        <p>
          Anyone can generate a key pair — so why trust the server&apos;s? Because its certificate
          is <strong>signed by a Certificate Authority</strong> (Let&apos;s Encrypt, DigiCert…)
          whose root certificate ships pre-installed in your OS and browser. The chain is usually{' '}
          <code>leaf cert → intermediate CA → root CA</code>. The CA only signs after you prove
          domain control — that&apos;s what happens when certbot answers an ACME challenge. This is
          also exactly what <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> disables — it turns off the
          only defense against man-in-the-middle, which is why it must never ship to production.
        </p>
      </ConceptBlock>

      <ConceptBlock title="What's actually inside a certificate">
        <p>
          Run <code>openssl s_client -connect example.com:443</code> and you can read one. A
          certificate is a structured document containing: the <strong>subject</strong> (the domain,
          e.g. <code>CN=example.com</code>, plus SANs — alternate names like{' '}
          <code>*.example.com</code>), the server&apos;s <strong>public key</strong> (the whole
          point), a <strong>validity window</strong> (typically 90 days for Let&apos;s Encrypt —
          short on purpose, to limit stolen-key damage), the <strong>issuer</strong> (which CA
          signed it), and the <strong>CA&apos;s signature</strong> over all of the above. Change one
          byte of the cert and the signature check fails.
        </p>
        <p>
          Validation, step by step: signature chain checks out to a trusted root → hostname matches
          subject/SAN → current date inside the validity window → not revoked. Fail any step and you
          get the browser warning page — or in your code, <code>SSLCertVerificationError</code>. Now
          you can read that error properly: it tells you <em>which step</em> failed.
        </p>
      </ConceptBlock>

      <ConceptBlock title="What an attacker on the wire actually sees">
        <p>
          Precision matters here. A passive eavesdropper on your coffee-shop Wi-Fi sees:{' '}
          <strong>which server you connected to</strong> (the SNI hostname in ClientHello is
          plaintext, plus the IP), <strong>when and how much</strong> (timing and byte counts —
          enough to fingerprint which video you&apos;re watching, in research settings), but{' '}
          <strong>none of the content</strong>: no URL path, no headers, no cookies, no body.{' '}
          <code>https://api.example.com/users?id=42</code> leaks only <code>api.example.com</code>.
        </p>
        <p>
          An <em>active</em> attacker who intercepts the connection can present their own
          certificate — but they can&apos;t get a trusted CA to sign it for your domain, so
          validation fails. This is why corporate proxies that inspect HTTPS must install their own
          root CA on every employee laptop: they make themselves a trusted issuer. Same trick
          Charles Proxy and mitmproxy use for debugging.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Session resumption & 0-RTT">
        <p>
          Handshakes are expensive at scale, so TLS 1.3 lets a returning client resume: after the
          first connection, the server hands out a <strong>session ticket</strong> (an encrypted
          blob of the negotiated keys). Next visit, the client presents the ticket and can even send
          application data in its very first packet — <strong>0-RTT</strong>. The catch: 0-RTT data
          can be <em>replayed</em> by an attacker who recorded it, so servers only accept idempotent
          requests (GETs) there — a rare case where HTTP method semantics reach down into the crypto
          layer.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Where you'll touch TLS as a backend engineer">
        <p>
          <strong>TLS termination</strong>: in most deployments, Nginx or the cloud load balancer
          decrypts TLS and forwards plain HTTP to your Django/Node app — that&apos;s why{' '}
          <code>request.is_secure()</code> needs the <code>X-Forwarded-Proto</code> header trusted.
          Certificate <em>expiry</em> remains a top-3 cause of real production outages. Between your
          own services, <strong>mTLS</strong> (both sides present certificates) is how service
          meshes authenticate machine-to-machine. And session resumption (0-RTT) is why repeat
          connections are cheaper than cold ones — one more reason connection pools matter.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'TLS = confidentiality + integrity + server authentication, layered over TCP. HTTPS is HTTP inside TLS.',
          'Key exchange lets two parties derive a shared secret over a public wire; fast symmetric crypto takes over from there.',
          'TLS 1.3 completes in 1 RTT (client sends its key share optimistically). Fresh HTTPS = TCP RTT + TLS RTT.',
          'Certificates work because CAs sign them and OSes ship the roots — verification is the anti-MITM defense.',
          'In production, TLS usually terminates at the load balancer; expired certs are a classic outage.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A user in Singapore hits your server in Frankfurt (RTT ~160ms) over fresh HTTPS. Roughly how long before the first byte of application data can even be sent?',
            options: [
              '~160ms — one round trip',
              '~320ms — TCP handshake + TLS 1.3 handshake',
              '~480ms — three round trips',
            ],
            answer: 1,
            explanation:
              'One RTT for the TCP handshake, one for the TLS 1.3 handshake = ~320ms of pure setup. This is why connection reuse and edge servers matter so much.',
          },
          {
            question:
              'Someone on public Wi-Fi captures all your HTTPS traffic to api.example.com/users?id=42. What can they read?',
            options: [
              'Nothing at all',
              'The hostname api.example.com — but not the path, headers, or body',
              'The full URL, but not the response body',
            ],
            answer: 1,
            explanation:
              'SNI in the ClientHello is plaintext, so the hostname (plus IP, timing, sizes) leaks. The path, query string, headers, cookies and bodies are all encrypted.',
          },
          {
            question:
              'Why can’t a man-in-the-middle just present their own certificate for your domain?',
            options: [
              'Certificates are bound to IP addresses',
              'No trusted CA will sign a cert for a domain they don’t control — and self-signed fails validation',
              'TLS detects the extra network hop',
            ],
            answer: 1,
            explanation:
              'The client validates the chain up to a root CA shipped with the OS. An attacker can make a cert, but not a trusted signature for your domain. (Corporate proxies work around this by installing their own root CA on employee machines.)',
          },
          {
            question: 'After the TLS handshake, the actual API traffic is encrypted with…',
            options: [
              'The server’s public key, for every record',
              'Fast symmetric encryption (AES) under the shared secret from key exchange',
              'It is not encrypted — only the handshake is',
            ],
            answer: 1,
            explanation:
              'Asymmetric crypto is slow and only bootstraps the shared secret. All application data then uses symmetric AES-GCM — fast enough for gigabits per second.',
          },
          {
            question:
              'Why do servers restrict TLS 0-RTT early data to idempotent requests like GET?',
            options: [
              '0-RTT data can be replayed by an attacker who recorded it',
              '0-RTT packets are not encrypted',
              'POST bodies are too large for the first packet',
            ],
            answer: 0,
            explanation:
              'Early data is sent before the handshake completes, so a recorded copy can be re-sent by an attacker. Replaying a GET is harmless; replaying "transfer $100" is not.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
