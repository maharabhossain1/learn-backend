import { FileWarning, Fingerprint, ShieldAlert, Stamp } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { Callout } from '@/components/features/learn/callout';
import { CodeBlock } from '@/components/features/learn/code-block';
import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { PracticeLab } from '@/components/features/learn/practice-lab';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { TlsInterception3D } from '@/components/features/learn/three/tls-interception';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Network Security 05 — TLS Interception & PKI Trust',
  description:
    'What an on-path attacker can and cannot do against TLS: certificate validation, verify=False, corporate inspection, SSL stripping and HSTS, downgrades, CT logs, pinning and mTLS.',
};

export default function TlsInterceptionPage() {
  return (
    <article>
      <LessonHeader
        section="Network Security · 05"
        title="TLS Interception & PKI Trust"
        intro="Nobody breaks AES-GCM on a coffee-shop laptop. Real TLS interception attacks something much softer: the client's decision about who it is talking to. If the client accepts the wrong certificate — or never asks for one — the attacker doesn't need to break any crypto. They simply become the other end of the encrypted tunnel. This lesson is about that decision, and the many ways backend code quietly skips it."
      />

      <ConceptBlock title="What an on-path attacker can and can't do">
        <p>
          An <strong>on-path</strong> attacker controls a hop between client and server: a rogue
          Wi-Fi access point, an ARP-spoofed LAN (lesson 03), a poisoned DNS answer (lesson 04), a
          compromised router, or a hostile network operator. A <strong>passive</strong> one only
          records; an <strong>active</strong> one can drop, delay, rewrite and answer packets
          itself.
        </p>
        <p>
          Against a correctly validated TLS 1.3 connection, even an active attacker gets very
          little: the server&apos;s IP, the SNI hostname, timing and sizes. The handshake you met
          in{' '}
          <Link href="/learn/networking/tls" className="text-primary underline">
            Networking · TLS
          </Link>{' '}
          derives keys the attacker cannot compute, and every record is authenticated, so changed
          bytes are detected. They can still <em>block</em> the connection — denial is always
          possible on the path — but they cannot read or change it.
        </p>
        <p>
          So the attacker&apos;s only real move is <strong>impersonation</strong>: answer the
          client&apos;s ClientHello themselves, run a perfectly good TLS handshake with{' '}
          <em>their own</em> key, and open a second TLS connection to the real server. Two
          sessions, plaintext in the middle. The one thing that can stop it is the client checking
          the certificate. That is why this whole lesson is really about certificate validation.
        </p>
      </ConceptBlock>

      <Predict
        question="A teammate's Python worker calls a payments API with requests.post(url, json=body, verify=False) 'until the cert issue is sorted'. An attacker sits on the network path. What does the attacker get?"
        options={[
          'Nothing useful — the traffic is still encrypted with TLS',
          'Only the hostname, the same as without verify=False',
          'Everything — the worker happily encrypts to the attacker, who reads the request and forwards it',
          'The request fails with an SSL error, so nothing is sent',
        ]}
        answer={2}
        explanation="verify=False does not turn encryption off. It turns off the question 'is this really the payments API?'. The worker completes a normal TLS handshake with the attacker's certificate, sends the API key and body over it, and the attacker relays everything to the real API so nothing looks broken. Encryption without authentication is encryption to whoever answered."
      />

      <ConceptBlock title="Certificate validation is the whole game">
        <p>
          When the server&apos;s certificate arrives, a correct client runs four checks. Skip any
          one and an attacker has a way in. Each failed check produces its own error, so learn to
          read them — the error names the step that failed.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="The four checks a TLS client performs on the server certificate"
        columns={['Check', 'What it proves', 'Typical error when it fails']}
        rows={[
          [
            'Chain to a trusted root',
            'Each cert is signed by the next, ending at a root in the client trust store',
            'x509: certificate signed by unknown authority · unable to get local issuer certificate',
          ],
          [
            'Hostname match',
            'The SAN list covers the name you dialled (api.example.com)',
            "Hostname mismatch, certificate is not valid for 'api.example.com'",
          ],
          [
            'Validity window',
            'Now is between notBefore and notAfter',
            'certificate has expired · certificate is not yet valid',
          ],
          [
            'Not revoked',
            'The CA has not withdrawn it (OCSP / CRL; patchy in practice)',
            'certificate revoked',
          ],
        ]}
      />

      <ConceptBlock title="The one-line backdoor: turning verification off">
        <p>
          Every TLS library ships an escape hatch, and every one of them disables the chain{' '}
          <em>and</em> hostname checks together. They are usually added to silence a real error — a
          missing intermediate, an internal CA, an expired staging cert — and then they survive into
          production, because the code works. Search your codebase for these:
        </p>
        <CodeBlock
          code={`# Python — requests / httpx
requests.get(url, verify=False)                      # [!code error: accepts ANY certificate]
httpx.Client(verify=False)                           # [!code error: same]
ssl._create_default_https_context = ssl._create_unverified_context  # [!code error: global for urllib]

# Node.js
new https.Agent({ rejectUnauthorized: false })       // [!code error: accepts ANY certificate]
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'       // [!code error: global for the whole process]

# Go
&tls.Config{InsecureSkipVerify: true}                // [!code error: no chain, no hostname check]

# curl / shell scripts
curl -k https://internal-api/                        # [!code warning: -k = --insecure]`}
          language="python"
          className="mt-3"
        />
        <p>
          The fix is almost never &ldquo;trust everything&rdquo;; it is &ldquo;trust the right
          extra root&rdquo;. If an internal service uses a private CA, give the client that CA:
        </p>
        <CodeBlock
          code={`# Python: pin the bundle for this client only
requests.get(url, verify="/etc/ssl/internal-ca.pem")          # [!code ++]
# or process-wide for requests: REQUESTS_CA_BUNDLE=/etc/ssl/internal-ca.pem

# Node.js: add roots without replacing the public ones
NODE_EXTRA_CA_CERTS=/etc/ssl/internal-ca.pem node server.js    # [!code ++]

# Go
pool, _ := x509.SystemCertPool()
pool.AppendCertsFromPEM(internalCA)
&tls.Config{RootCAs: pool}                                      // [!code ++]`}
          language="python"
          className="mt-3"
        />
      </ConceptBlock>

      <Callout variant="pitfall" icon={FileWarning} title="“It’s only in the test config”">
        <p>
          <code>NODE_TLS_REJECT_UNAUTHORIZED=0</code> set in a Dockerfile, a shared{' '}
          <code>.env.example</code>, or a CI image travels further than anyone intends. Make it
          fail loudly instead: a lint rule or CI grep for <code>verify=False</code>,{' '}
          <code>rejectUnauthorized</code> and <code>InsecureSkipVerify</code> costs five minutes and
          catches it at review time.
        </p>
      </Callout>

      <Predict
        question="In the scene, the attacker forges a cert for api.example.com signed by its own 'Evil Root CA'. The client validates normally. Which single change lets the attacker read the traffic WITHOUT turning verification off?"
        options={[
          'Enabling HSTS on the server',
          'Installing the attacker’s root CA into the client’s trust store',
          'Making the user type http:// instead of https://',
          'Switching the attacker’s cert to a valid Let’s Encrypt cert for evil.example.net',
        ]}
        answer={1}
        explanation="Validation asks 'does this chain end at a root I trust, for the name I asked for?'. Installing the attacker's root makes the forged chain trusted, so the client accepts it with no warning — which is precisely how corporate TLS inspection works. A real cert for a different name still fails the hostname check. Typing http:// alone does work (SSL stripping) — but that skips TLS entirely rather than passing validation. Try each one in the scene."
      >
        <TlsInterception3D />
      </Predict>

      <ConceptBlock title="Corporate TLS inspection: MITM by policy">
        <p>
          Many companies run a TLS-inspecting proxy or firewall so they can scan downloads and
          enforce data-loss rules. It is the same attack you just ran, made legitimate: IT pushes
          the proxy&apos;s root CA to every managed laptop, the proxy mints a certificate for each
          site on the fly, and the browser shows a normal padlock.
        </p>
        <p>The trade-offs are real, and as a backend engineer you will hit them:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>One box holds everyone&apos;s plaintext.</strong> Passwords, tokens, health data
            all pass through it decrypted. Its compromise is everyone&apos;s compromise.
          </li>
          <li>
            <strong>Validation moves to the middlebox</strong> — and middleboxes have often done it
            worse than browsers. A 2017 study of HTTPS interception (Durumeric et al., NDSS) found
            most interception products weakened the connection, some accepting invalid upstream
            certs.
          </li>
          <li>
            <strong>Things that check identity break.</strong> Pinned mobile apps, mTLS clients,
            and CLI tools with their own CA bundle (Python, Node, the JVM) fail with{' '}
            <code>unable to get local issuer certificate</code> on corporate networks. The right fix
            is to add the corporate root via <code>REQUESTS_CA_BUNDLE</code> /{' '}
            <code>NODE_EXTRA_CA_CERTS</code>, not <code>verify=False</code>.
          </li>
        </ul>
      </ConceptBlock>

      <ConceptBlock title="SSL stripping and HSTS">
        <p>
          The easiest certificate to get past is the one that is never checked. Users type{' '}
          <code>example.com</code>, the browser tries <code>http://example.com</code> first, and the
          server answers with a redirect to HTTPS. An on-path attacker intercepts that first
          plaintext request, keeps the user on HTTP, and talks HTTPS to the real site itself. The
          user sees a working site with no padlock, and few people notice.
        </p>
        <p>
          <strong>HSTS</strong> (HTTP Strict Transport Security) closes this. Once a browser has
          seen this header over HTTPS, it rewrites every <code>http://</code> URL for that host to{' '}
          <code>https://</code> <em>before sending anything</em>, and stops users from clicking
          through certificate warnings:
        </p>
        <CodeBlock
          code={`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`}
          language="plaintext"
          className="mt-3"
        />
        <p>
          There is a hole: the <em>first</em> visit, before the browser has ever seen the header.
          The <strong>HSTS preload list</strong>, built into Chrome, Firefox, Safari and Edge, closes
          it: domains on the list are HTTPS-only from the very first request. To be accepted you
          need a <code>max-age</code> of at least one year, <code>includeSubDomains</code>, the{' '}
          <code>preload</code> token, and an HTTP→HTTPS redirect on the bare domain.
        </p>
      </ConceptBlock>

      <Callout variant="watch-out" icon={ShieldAlert} title="Preload is a one-way door">
        <p>
          <code>includeSubDomains</code> forces <em>every</em> subdomain onto HTTPS — including that
          old <code>http://printer.intranet.example.com</code>. Getting off the preload list takes
          months to reach users. Roll out with a short <code>max-age</code> first, raise it once
          nothing breaks, and only then submit for preload.
        </p>
      </Callout>

      <ConceptBlock title="Downgrade attacks — and why TLS 1.3 resists them">
        <p>
          A <strong>downgrade</strong> attacker can&apos;t break strong crypto, so they rewrite the
          handshake to make both sides agree on weak crypto. History is full of these: FREAK and
          Logjam pushed connections down to deliberately weakened 1990s &ldquo;export&rdquo;
          ciphers; POODLE abused browsers that retried failed connections with SSL 3.0.
        </p>
        <p>
          TLS 1.3 defends in three ways. The server signs a hash of the{' '}
          <strong>entire handshake transcript</strong> (CertificateVerify), and both Finished
          messages are MACs over it — so any edit to the offered versions or ciphers makes the
          handshake fail. A TLS 1.3 server forced into 1.2 or lower puts a fixed{' '}
          <strong>downgrade sentinel</strong> in its random value, which a 1.3 client detects. And
          the weak options simply no longer exist: no RSA key exchange, no CBC, no export ciphers,
          no renegotiation. Your job is configuration: allow TLS 1.2 and 1.3 only, with modern
          cipher suites.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Certificate Transparency: catching mis-issuance">
        <p>
          The one case validation cannot catch is a <strong>real CA issuing a bad cert</strong> — a
          hacked CA, a fooled domain check, a rogue employee. In 2011 DigiNotar was breached and a
          fraudulent <code>*.google.com</code> certificate was used against users in Iran. Chrome
          caught it only because it had Google&apos;s keys pinned. Afterwards DigiNotar was removed
          from trust stores and went bankrupt.
        </p>
        <p>
          <strong>Certificate Transparency</strong> (CT) is the systemic answer. CAs must submit
          every publicly trusted certificate to public, append-only logs (Merkle trees, so history
          can&apos;t be quietly rewritten) and embed signed receipts (SCTs) in the cert. Chrome and
          Safari reject publicly trusted certs that lack them. The result: a mis-issued cert for
          your domain <em>cannot be used secretly</em> — it must appear in a log you can watch.
        </p>
        <p>
          Two cheap defences for any domain you own: a <strong>CT monitor</strong> (crt.sh, Cert
          Spotter, or your cloud provider&apos;s alerts) that tells you when any cert is issued for
          your names, and a <strong>CAA</strong> DNS record listing which CAs may issue for you at
          all.
        </p>
      </ConceptBlock>

      <Callout variant="concept" icon={Fingerprint} title="Pinning: strong, brittle, mostly for apps">
        <p>
          <strong>Pinning</strong> means the client accepts only specific keys (usually a hash of the
          public key) instead of any cert from any trusted CA. It defeats mis-issuance and installed
          roots alike — and it bricks clients when you rotate keys or change CA without shipping
          new pins. Browsers dropped dynamic pinning (HPKP) after sites locked themselves out. Today
          pinning lives mainly in mobile apps, always with a backup pin. Between your own backend
          services, a private CA plus mTLS gives you the same &ldquo;only our keys&rdquo; property
          without the fragility.
        </p>
      </Callout>

      <ConceptBlock title="mTLS: authenticating both ends between services">
        <p>
          Normal TLS authenticates only the server. In <strong>mutual TLS</strong> the server also
          asks for a client certificate and validates it against a private CA you run. Now a call to
          the payments service is accepted only from workloads holding a cert your CA issued, and
          the caller&apos;s identity (a SAN like <code>spiffe://prod/billing-worker</code>) is
          proven by the handshake, not by an IP allow-list that breaks the moment pods move.
        </p>
        <CodeBlock
          code={`# nginx in front of an internal service: require a client cert from our CA
ssl_client_certificate /etc/ssl/internal-ca.pem;
ssl_verify_client      on;
proxy_set_header X-Client-Subject $ssl_client_s_dn;   # pass identity to the app

# Python client presenting its identity
requests.get("https://payments.internal/v1/charges",
             cert=("/run/secrets/billing.crt", "/run/secrets/billing.key"),
             verify="/etc/ssl/internal-ca.pem")`}
          language="python"
          className="mt-3"
        />
        <p>
          The hard part is not the handshake but the lifecycle: issuing, rotating short-lived certs
          and revoking them. That is exactly what service meshes (Istio, Linkerd) and SPIFFE/SPIRE
          automate.
        </p>
      </ConceptBlock>

      <Callout variant="pattern" icon={Stamp} title="Backend checklist">
        <p>
          Grep for disabled verification and block it in CI · add private roots with a CA bundle,
          never by skipping checks · send HSTS on every HTTPS response · TLS 1.2 minimum · CAA record
          plus a CT monitor for every domain · mTLS (or a mesh) between internal services · alert on
          certificate expiry 30, 14 and 7 days ahead.
        </p>
      </Callout>

      <PracticeLab
        title="Inspect real certificate trust"
        intro="Everything here is read-only and aimed at public test sites or domains you own. Lesson 01's rule stands: only intercept or probe traffic on systems you own or are authorised to test."
        exercises={[
          {
            prompt:
              'Print the full chain a server sends, then trigger each validation failure on purpose using badssl.com test hosts. Note which check each error names.',
            hint: '-showcerts prints every certificate the server sends; -servername sets SNI; -verify_return_error makes openssl stop on a bad chain the way your code would.',
            solution: `# The chain: leaf → intermediate (root is in your trust store, not sent)
openssl s_client -connect example.com:443 -servername example.com -showcerts </dev/null \\
  | grep -E "^ *[0-9] s:|i:"

# Read one cert's names and dates
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \\
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName

# Now break each check — compare the errors
curl -sS https://expired.badssl.com/     # validity window
curl -sS https://wrong.host.badssl.com/  # hostname match
curl -sS https://self-signed.badssl.com/ # chain to trusted root
curl -sS https://untrusted-root.badssl.com/`,
            explanation:
              'Each host fails a different check, and curl names it: "certificate has expired", "no alternative certificate subject name matches", "self-signed certificate". Being able to read those errors is what stops people reaching for -k / verify=False when the real fix is a missing intermediate or a CA bundle.',
            language: 'bash',
          },
          {
            prompt:
              'Check whether a site you run sends HSTS, and whether it is preload-ready. Compare it with a preloaded domain.',
            hint: 'curl -sI fetches only headers. The preload requirements are: max-age ≥ 31536000, includeSubDomains, preload, and http:// redirecting to https:// on the same host.',
            solution: `curl -sI https://your-domain.example | grep -i strict-transport-security
curl -sI http://your-domain.example  | grep -iE "^(HTTP|location)"   # must redirect to https

# A preloaded domain for comparison
curl -sI https://github.com | grep -i strict-transport-security`,
            explanation:
              'No header means the first plain-HTTP request on every new device is strippable. A header without preload still leaves first visits exposed. If the http:// response serves content instead of redirecting, fix that before anything else.',
            language: 'bash',
          },
          {
            prompt:
              'Use Certificate Transparency to list every certificate issued for a domain you own, and check whether it has a CAA record.',
            hint: 'crt.sh has a JSON output; %25 is a URL-encoded % wildcard. dig CAA shows which CAs are allowed to issue.',
            solution: `curl -s "https://crt.sh/?q=%25.your-domain.example&output=json" \\
  | jq -r '.[] | [.not_before, .issuer_name, .name_value] | @tsv' | sort -u | tail -20

dig +short CAA your-domain.example
# none? e.g. allow only Let's Encrypt:
# your-domain.example. CAA 0 issue "letsencrypt.org"`,
            explanation:
              'Every row should be a cert you recognise. Unknown issuers or forgotten subdomains (old staging hosts, a vendor you stopped using) are exactly what a CT monitor exists to flag. CAA makes compliant CAs refuse to issue for you unless listed.',
            language: 'bash',
          },
        ]}
      />

      <KeyTakeaways
        points={[
          'Against validated TLS an on-path attacker can block traffic but not read or change it. Their only real move is impersonation.',
          'Validation = chain to a trusted root + hostname match + validity window + not revoked. Skip any one and MITM works.',
          'verify=False, rejectUnauthorized: false and InsecureSkipVerify keep encryption but drop authentication — you encrypt to whoever answers. Add the right CA bundle instead.',
          'Installing a root CA makes its owner a trusted interceptor for every site: the basis of corporate TLS inspection, and of its risks.',
          'SSL stripping attacks the first plain-HTTP request; HSTS fixes repeat visits and the preload list fixes first visits.',
          'TLS 1.3 signs the whole handshake transcript, so edited version/cipher offers are detected. Certificate Transparency makes mis-issued certs visible; mTLS authenticates services to each other.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'A service in your corporate office suddenly fails every outbound HTTPS call with "unable to get local issuer certificate", while the same build works in the cloud. What is the most likely cause and right fix?',
            options: [
              'The remote APIs rotated their certs; set verify=False until they fix it',
              'A TLS-inspecting proxy is re-signing traffic with a corporate root that the runtime’s CA bundle lacks; add that root via REQUESTS_CA_BUNDLE / NODE_EXTRA_CA_CERTS',
              'The office firewall blocks port 443; open it',
              'TLS 1.3 is not supported on the office network; downgrade to TLS 1.0',
            ],
            answer: 1,
            explanation:
              'Same code, different network, chain error: something on the office path is presenting certificates from a CA your runtime does not trust — classic corporate inspection. Trusting that specific root keeps validation on; verify=False would also accept a real attacker.',
          },
          {
            question:
              'An attacker presents a genuine Let’s Encrypt certificate — but for evil.example.net — when your client connects to api.example.com. Your client validates properly. What happens?',
            options: [
              'It connects — the chain leads to a trusted root',
              'It aborts: the chain is fine but the hostname check fails',
              'It connects but shows a warning in the logs',
              'It aborts because Let’s Encrypt certs are not accepted for APIs',
            ],
            answer: 1,
            explanation:
              'Chain validity alone proves only that some CA vouched for some name. The hostname check binds the cert to the name you dialled. This is why tools that "verify the chain but skip hostname" (Python with check_hostname = False, a custom Java HostnameVerifier that returns true) are still MITM-able by anyone with any valid cert.',
          },
          {
            question:
              'Your site sends Strict-Transport-Security: max-age=31536000 but is not on the preload list. Which user is still exposed to SSL stripping?',
            options: [
              'A returning user who visited last week',
              'A user on a brand-new laptop typing your domain for the first time on hotel Wi-Fi',
              'A user who bookmarked the https:// URL',
              'None — HSTS fully prevents stripping',
            ],
            answer: 1,
            explanation:
              'HSTS is learned from a response over HTTPS. A browser that has never seen it sends the first request as plain http://, which an on-path attacker can intercept. The preload list ships the policy inside the browser, so even the first request goes over HTTPS.',
          },
          {
            question:
              'An attacker on the path edits the ClientHello so the server only sees TLS 1.2 and weak cipher suites offered. Client and server both support TLS 1.3. What happens?',
            options: [
              'They agree on TLS 1.2 with a weak cipher; the attacker wins',
              'The handshake fails or is detected: the transcript the server signs no longer matches what the client sent, and a 1.3 server negotiating 1.2 sets a downgrade sentinel the client checks',
              'The server notices the IP changed and drops the connection',
              'TLS 1.3 encrypts the ClientHello, so it cannot be edited',
            ],
            answer: 1,
            explanation:
              'The ClientHello is plaintext (so the last option is wrong), but it is not trusted blindly: the signed transcript hash and Finished MACs cover it, and the sentinel in ServerHello.random catches forced fallback. This is why TLS 1.3 shut down the FREAK/Logjam family of attacks.',
          },
          {
            question:
              'Your CT monitor alerts: a certificate for login.yourbank.example was issued yesterday by a CA you have never used. What does this tell you, and what is a good first move?',
            options: [
              'Nothing — CT logs are full of noise; ignore it',
              'Someone obtained a publicly trusted cert for your name; confirm it is not yours, ask the CA to revoke it, add a CAA record limiting issuance, and investigate how domain validation was passed',
              'Your private key has leaked; rotate it immediately and nothing else',
              'Your HSTS header is misconfigured',
            ],
            answer: 1,
            explanation:
              'CT exists precisely so that mis-issuance is visible to the domain owner. An unknown issuer means either a forgotten team/vendor process or an attacker who passed validation (DNS hijack, compromised mail). Revocation, CAA and finding the root cause all matter; your own key need not be involved at all.',
          },
          {
            question:
              'You want only the billing worker to be able to call the internal payments service, even if an attacker gets onto the cluster network. Which option fits best?',
            options: [
              'IP allow-list of the billing pods',
              'Pin the payments service’s public Let’s Encrypt cert inside the worker',
              'mTLS with a private CA: payments requires a client cert, and authorises the caller identity in its SAN',
              'Put both services on the same VLAN',
            ],
            answer: 2,
            explanation:
              'mTLS gives cryptographic identity to the caller, not a network location. IPs and VLANs are exactly what an attacker on the network can reuse or reach. Pinning authenticates the server to the worker, not the worker to the server.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
