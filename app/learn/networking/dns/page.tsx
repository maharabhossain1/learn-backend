import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { DnsResolution3D } from '@/components/features/learn/three/dns';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'DNS',
  description: 'The internet phonebook: resolvers, root servers, record types, caching and TTLs.',
};

export default function DnsPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 07"
        title="DNS — the Domain Name System"
        intro="Every connection you've built so far started from an IP address. Nobody types IP addresses. DNS is the globally distributed database that turns api.example.com into 93.184.216.34 — and it runs before every cold connection your backend makes."
      />

      <ConceptBlock title="Why a distributed database, not one big server">
        <p>
          There are hundreds of millions of domains and trillions of lookups per day — no single
          server could hold or serve that. So DNS is a <strong>hierarchy of delegation</strong>: the
          root knows who runs <code>.com</code>, the <code>.com</code> servers know who runs{' '}
          <code>example.com</code>, and <code>example.com</code>&apos;s own{' '}
          <strong>authoritative servers</strong> hold the actual records. Reading a name right to
          left walks you down the tree: <code>api.example.com</code> is{' '}
          <code>com → example → api</code>.
        </p>
        <p>
          The party that walks that tree for you is a <strong>recursive resolver</strong> — usually
          your ISP&apos;s, or a public one like <code>8.8.8.8</code> (Google) or{' '}
          <code>1.1.1.1</code> (Cloudflare). Your machine only ever asks the resolver one question;
          the resolver does the legwork.
        </p>
      </ConceptBlock>

      <Predict
        question="Your laptop looks up api.example.com and nobody nearby has asked for it recently (cold caches everywhere). How many DNS servers does your laptop itself send a query to?"
        options={[
          'One — the recursive resolver, which then talks to the root, TLD and authoritative servers for it',
          'Three — root, then .com, then example.com, following each referral itself',
          'One — the authoritative server for example.com, found via the registrar',
          'Thirteen — one to each root server, in parallel, to get the fastest answer',
        ]}
        answer={0}
        explanation="Your OS runs only a stub resolver: it asks one recursive resolver one question and waits. The resolver is the one that follows referrals down the tree. In the animation below, the left actor is that resolver — your laptop never appears in the middle steps."
      />

      <ConceptBlock title="A full cold resolution, step by step">
        <p>
          Here is what happens the first time anyone in your area asks for{' '}
          <code>api.example.com</code> — a completely cold cache. Notice that your machine sends one
          query and gets one answer; everything in the middle is the resolver:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="Resolving api.example.com (cold cache)"
        leftActor="Resolver (1.1.1.1)"
        rightActor="DNS hierarchy"
        autoPlayMs={1800}
        steps={[
          {
            from: 'left',
            label: 'A? api.example.com → root',
            detail:
              "Your app called getaddrinfo(), the stub resolver in the OS asked 1.1.1.1, and the resolver starts at the top. The 13 root server addresses are hardcoded into every resolver — that's how the bootstrap problem is solved.",
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Referral: ask the .com servers',
            detail:
              'The root doesn\'t know api.example.com. It answers with a referral: "the .com TLD is served by these nameservers, here are their IPs." Roots only ever delegate.',
          },
          {
            from: 'left',
            label: 'A? api.example.com → .com TLD',
            detail: 'Same question, one level down the tree.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Referral: ask ns1.example.com',
            detail:
              'The .com servers hold the NS records registered for example.com — this is literally what you pay a registrar to publish. Another referral, one level down.',
          },
          {
            from: 'left',
            label: 'A? api.example.com → ns1.example.com',
            detail:
              'Now the resolver is talking to the authoritative server — the one that actually holds the zone, e.g. Route 53 or Cloudflare DNS, wherever you manage your records.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'A 93.184.216.34 (TTL 300)',
            detail:
              'The authoritative answer. The TTL of 300 means "you may cache this for 5 minutes." The resolver caches it and returns it to your machine — the next thousand clients get an instant cached answer with no tree walk at all.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Record types you'll actually touch">
        <p>
          A zone is just a list of typed records. The ones a backend engineer edits:{' '}
          <strong>A</strong> (name → IPv4) and <strong>AAAA</strong> (name → IPv6) are the
          workhorses. <strong>CNAME</strong> is an alias —{' '}
          <code>www.example.com → example.com</code> — with one hard rule: a CNAME cannot coexist
          with other records at the same name, which is why the zone apex (<code>example.com</code>{' '}
          itself) can&apos;t be a CNAME and cloud providers invented ALIAS/ANAME records to fake it.{' '}
          <strong>MX</strong> routes mail, <strong>TXT</strong> holds arbitrary strings — used for
          domain-ownership proofs (ACME DNS-01 challenges for wildcard TLS certs, Google site
          verification) and email anti-spoofing (SPF, DKIM, DMARC). <strong>NS</strong> records are
          the delegation glue you saw in the animation.
        </p>
        <p>
          Inspect any of them with <code>dig</code>: <code>dig api.example.com A +short</code>, or{' '}
          <code>dig example.com NS</code>, or <code>dig @1.1.1.1 example.com TXT</code> to ask a
          specific resolver directly.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Caching and TTL — where 'propagation' comes from">
        <p>
          Every answer carries a <strong>TTL</strong> (time to live, in seconds) chosen by the zone
          owner — you. Resolvers all over the world cache the answer for that long, plus your OS and
          even your browser keep small caches of their own. This is why DNS is fast, and also why
          changes feel slow: when you update an A record, nothing is &quot;pushed&quot; anywhere.
          Resolvers simply keep serving their cached copy until its TTL expires. &quot;DNS
          propagation&quot; is a misnomer — it&apos;s just{' '}
          <strong>caches draining on their own schedules</strong>.
        </p>
        <p>
          The operational move that follows: before a planned migration,{' '}
          <strong>lower the TTL in advance</strong> (e.g. from 3600 to 60) and wait out the old TTL.
          Then the switch takes a minute instead of an hour. Low TTLs also make DNS a crude failover
          tool — but a crashed server&apos;s old IP stays cached for up to the full TTL, so real
          failover belongs at a load balancer, not in DNS.
        </p>
      </ConceptBlock>

      <Predict
        question="api.example.com has TTL 300. The resolver cached it 60 seconds ago. You now change the A record to a new IP. A user behind that resolver looks it up right away. What do they get?"
        options={[
          'The new IP — the authoritative server notifies resolvers that cached the record',
          'The old IP, for up to ~240 more seconds, until the cached copy expires',
          'An error until the change has propagated through the root and .com servers',
          'The new IP, but only if you lower the TTL to 60 before making the change',
        ]}
        answer={1}
        explanation="Nothing is pushed. The resolver keeps serving its cached copy until that copy's own TTL runs out — and the root and .com servers never held your A record at all. In the scene: look up, change the record, look up again, then use Wait 60 s and watch when the stale answer finally turns into the new IP."
      >
        <DnsResolution3D />
      </Predict>

      <ConceptBlock title="Transport: UDP, mostly">
        <p>
          Classic DNS runs on <strong>UDP port 53</strong> — a lookup is one small question/answer
          pair, and paying a TCP handshake for that would double or triple the latency. If an answer
          is too large for one datagram, the server sets a truncation flag and the client retries
          the same query <strong>over TCP</strong> (also port 53). Zone transfers between
          nameservers always use TCP. The modern twist is <strong>DoT/DoH</strong> — DNS over TLS or
          HTTPS — which encrypts the query between you and the resolver so the coffee-shop Wi-Fi
          can&apos;t log every hostname you look up (remember from the TLS lesson: DNS was one of
          the plaintext leaks).
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Where a DNS answer can come from"
        columns={['Source', 'Latency', 'When it happens']}
        rows={[
          ['OS / browser cache', '~0 ms', 'Repeat lookup within TTL on the same machine'],
          [
            'Recursive resolver cache',
            '~1–20 ms',
            'Anyone nearby asked recently — the common case',
          ],
          ['Full tree walk', '~50–300 ms', 'Cold cache: root → TLD → authoritative, then cached'],
        ]}
      />

      <ConceptBlock title="Where DNS bites backend engineers">
        <p>
          <strong>Cold-start latency</strong>: a fresh HTTPS request is DNS + TCP + TLS before a
          single byte of HTTP — one more reason connection pools and keep-alive matter.{' '}
          <strong>Service discovery</strong>: inside Docker Compose and Kubernetes, service names
          like <code>django</code> or <code>postgres</code> resolve via an internal DNS server —
          when a container &quot;can&apos;t reach the database,&quot; a wrong hostname or network is
          the first suspect, and <code>dig</code>/<code>nslookup</code> from inside the container is
          the first test. <strong>Stale caches in long-lived processes</strong>: some runtimes
          (famously the JVM) cache resolved IPs indefinitely by default, so your app keeps hitting a
          database IP that no longer exists after a failover.{' '}
          <strong>
            <code>/etc/hosts</code>
          </strong>{' '}
          overrides DNS locally — the standard trick for testing a new server before flipping the
          real record.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'DNS is a delegation hierarchy — root → TLD → authoritative — walked by a recursive resolver, not by your machine.',
          'A/AAAA map names to IPs; CNAME aliases (never at the apex); TXT proves ownership; NS delegates.',
          'TTL-based caching is why DNS is fast and why changes lag. "Propagation" is just caches expiring — lower the TTL before a migration.',
          'DNS rides UDP 53 for speed, falls back to TCP when truncated; DoH/DoT encrypt lookups.',
          'In Compose/Kubernetes, service names are DNS names on an internal resolver — hostname typos and JVM-style stale caches are classic outages.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'You update an A record from the old server IP to a new one (TTL 3600). Ten minutes later, half your users still hit the old server. Why?',
            options: [
              "The root servers haven't synced the new record yet",
              'Resolvers worldwide are still serving their cached answer until the one-hour TTL expires',
              'The registrar processes changes in daily batches',
            ],
            answer: 1,
            explanation:
              "Nothing pushes DNS updates. Each resolver that cached the old answer keeps returning it until the TTL runs out — up to a full hour here. That's why you lower the TTL before a planned cutover.",
          },
          {
            question:
              'Your Django container in Docker Compose fails with "could not translate host name ‘postgres’". Where does that name get resolved?',
            options: [
              'The public DNS hierarchy, starting from the root servers',
              "Docker's embedded DNS server, which maps service names to container IPs on the shared network",
              "The host machine's /etc/hosts file",
            ],
            answer: 1,
            explanation:
              "Compose service names are internal DNS names served by Docker's embedded resolver. If resolution fails, the containers are usually not on the same network — or the service name is misspelled.",
          },
          {
            question:
              'dig api.example.com takes 180ms the first time and 2ms when you run it again immediately. What explains the difference?',
            options: [
              "The second query was answered from the recursive resolver's cache instead of a full tree walk",
              'DNS switches from UDP to the faster TCP after the first query',
              'The authoritative server moved your query to a priority queue',
            ],
            answer: 0,
            explanation:
              'The first query walked root → TLD → authoritative. The answer was then cached at the resolver (and your OS), so the repeat is a single cheap cache hit until the TTL expires.',
          },
          {
            question:
              "Why can't example.com (the zone apex) simply be a CNAME pointing at your load balancer's DNS name?",
            options: [
              'CNAMEs only work for subdomains longer than three labels',
              "A CNAME can't coexist with the other records the apex must hold (like NS), so it's forbidden there",
              'Load balancer hostnames change too often for CNAMEs to track',
            ],
            answer: 1,
            explanation:
              'The rule is that a CNAME must be the only record at its name — but the apex must carry NS (and often MX/TXT) records. Cloud DNS providers work around it with ALIAS/ANAME records that resolve to A records server-side.',
          },
          {
            question: 'Why does ordinary DNS use UDP rather than TCP?',
            options: [
              "UDP encrypts queries by default and TCP doesn't",
              'A lookup is one tiny request/response — a TCP handshake would add a round trip for nothing, and it falls back to TCP only when the answer is truncated',
              'TCP port 53 is reserved for zone transfers by the protocol specification',
            ],
            answer: 1,
            explanation:
              "One datagram out, one back — no connection state needed. If the reply won't fit, the truncation bit tells the client to retry over TCP. (Zone transfers do use TCP, but that's because they're large, not because the port is reserved.)",
          },
          {
            question:
              "You need a wildcard TLS certificate for *.example.com from Let's Encrypt. Which DNS record will you be asked to create?",
            options: [
              'A TXT record containing a challenge token, proving you control the zone',
              "An A record pointing at Let's Encrypt's validation servers",
              'A CNAME from *.example.com to letsencrypt.org',
            ],
            answer: 0,
            explanation:
              'Wildcard certs require the ACME DNS-01 challenge: publish a specific TXT record, the CA verifies it, and that proves domain control. TXT records are DNS\'s general-purpose "prove you own this" mechanism.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
