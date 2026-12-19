import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { NatTypeExplorer } from '@/components/features/learn/nat-type-explorer';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { WebRtcIce3D } from '@/components/features/learn/three/webrtc';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'WebRTC',
  description:
    'ICE, STUN, TURN, SDP, and the P2P/SFU/MCU topology decision that determines your infra bill.',
};

export default function WebrtcPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 17"
        title="WebRTC — Real-Time Communication at the Network Level"
        intro="WebRTC is not a protocol. It's a collection of standards — ICE, STUN, TURN, DTLS, SRTP, SCTP — that together solve one genuinely hard problem: how do two browsers behind NAT routers, each with a private IP address, send each other a live video stream without a relay server in the middle?"
      />

      <ConceptBlock title="The actual problem: NAT traversal">
        <p>
          Most devices on the internet don&apos;t have a public IP address. Your laptop has a
          private IP (10.x.x.x, 192.168.x.x) assigned by your home router. The router has one public
          IP, shared by every device behind it. When your browser wants to connect to a server, the
          server can easily send back traffic — your router&apos;s NAT table remembers your outbound
          connection. But for a peer-to-peer connection, neither browser is &quot;the server&quot;.
          Browser A doesn&apos;t know Browser B&apos;s public IP. Browser B doesn&apos;t know
          A&apos;s. Even if they did, a direct TCP connection to a private IP across the internet
          simply doesn&apos;t route.
        </p>
        <p>
          This is the fundamental problem WebRTC solves, and it&apos;s why there are so many moving
          parts. Every protocol in the WebRTC stack exists to answer one specific question in the
          &quot;how do we find each other and establish a direct channel?&quot; sequence.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Signaling: you bring your own">
        <p>
          WebRTC doesn&apos;t define how peers find each other. The signaling channel — the
          out-of-band mechanism that exchanges connection parameters — is entirely up to you. You
          can use WebSockets, long-polling HTTP, a message queue, or literally hand-typing JSON in a
          shared document. The spec doesn&apos;t care.
        </p>
        <p>What has to travel over the signaling channel:</p>
        <p>
          <strong>SDP (Session Description Protocol) offers and answers</strong> — a blob of text
          describing what each peer can do: which codecs they support, what kind of media they want
          to send/receive, their network addresses, their security parameters. It looks like a
          config file because it is.
        </p>
        <p>
          <strong>ICE candidates</strong> — discovered network addresses and ports that this peer
          might be reachable at. These trickle in asynchronously as the ICE agent discovers them and
          must be forwarded to the remote peer as they arrive.
        </p>
        <p>
          The split between &quot;WebRTC handles the media&quot; and &quot;you handle
          signaling&quot; is a deliberate design choice. Different use cases need different
          signaling (room servers, SIP gateways, push notifications). WebRTC handles the hard parts;
          signaling is application logic.
        </p>
      </ConceptBlock>

      <ConceptBlock title="ICE: finding paths between peers">
        <p>
          ICE (Interactive Connectivity Establishment) is the algorithm that discovers all possible
          network paths between two peers, tests each one, and selects the best working pair. Each
          possible path is called an <strong>ICE candidate</strong>. There are three types:
        </p>
        <p>
          <strong>Host candidates:</strong> the device&apos;s own network interfaces — its LAN IP
          addresses. The cheapest to obtain, but only work when both peers are on the same local
          network (rare for internet calls).
        </p>
        <p>
          <strong>Server-reflexive candidates (STUN):</strong> the public IP:port that a STUN server
          observes when your browser contacts it. Your browser is behind NAT; from the outside it
          looks like it&apos;s at 203.0.113.45:49152. A STUN server (which has a public IP) reflects
          that back to you. Now you know your public address. You send this to your peer as a
          candidate; the peer tries to reach you there.
        </p>
        <p>
          <strong>Relay candidates (TURN):</strong> a fallback relay server that forwards all
          traffic when direct connection fails. TURN relays both sides&apos; traffic through a
          server you run. It&apos;s expensive (you pay for every byte of media bandwidth) but it
          works through every type of NAT.
        </p>
        <p>
          ICE tries candidates in priority order: host → server-reflexive → relay. The priority
          algorithm favors lower-cost paths. Once a candidate pair is validated (a connectivity
          check succeeds in both directions), that pair is used for media. This is called{' '}
          <strong>ICE consent</strong>, and it also re-validates periodically — if the path fails
          mid-call, ICE switches to a different working candidate pair without interrupting the
          application (though there may be a brief hiccup).
        </p>
      </ConceptBlock>

      <ConceptBlock title="Why STUN sometimes isn't enough: symmetric NAT">
        <p>
          STUN works because most NATs are &quot;endpoint-independent mapping&quot; — the same
          source port maps to the same public port regardless of the destination. So your
          browser&apos;s UDP port 12345 maps to public port 49152 for all destinations. A peer can
          reach you at 203.0.113.45:49152.
        </p>
        <p>
          Symmetric NAT is different. It creates a separate public port mapping for{' '}
          <em>each unique destination</em>. Your browser&apos;s port 12345 maps to 49152 when
          talking to STUN server A, but maps to 49153 when talking to peer B. The STUN server tells
          you 49152, but peer B actually needs to reach you at 49153 — a port it doesn&apos;t know
          and can&apos;t guess.
        </p>
        <p>
          Symmetric NAT kills STUN-only connectivity. Both peers&apos; STUN-discovered addresses are
          wrong for each other. The only fix is TURN — route traffic through a relay server that
          both peers <em>can</em> reach. This is why properly built WebRTC stacks always configure
          both STUN and TURN, and why TURN servers are non-negotiable infrastructure for production
          deployments. Roughly 8–15% of real-world WebRTC connections require TURN.
        </p>
      </ConceptBlock>

      <NatTypeExplorer />

      <Predict
        question="Peer A is behind a port-restricted cone NAT, Peer B behind a symmetric NAT. Both browsers have STUN and TURN configured and gathered host, srflx and relay candidates. Where does the call's media end up flowing?"
        options={[
          'Directly between the srflx addresses — STUN found both public IPs',
          'Through the signaling server, since it already connects both peers',
          'Through the TURN relay — the only pair whose checks succeed',
          'Nowhere — the call fails with iceConnectionState "failed"',
        ]}
        answer={2}
        explanation="B's symmetric NAT uses a different public port toward A than the one STUN saw, and A's NAT only accepts packets from the exact address it has sent to, so the srflx pair's checks fail. The relay pair still works, so ICE picks it. The call connects, and TURN carries every byte. The signaling server never carries media. In the scene, run ICE in both NAT modes and compare the connectivity-check step."
      >
        <WebRtcIce3D />
      </Predict>

      <ConceptBlock title="SDP anatomy — what the blob actually says">
        <p>
          SDP (Session Description Protocol) looks intimidating but follows a strict line-by-line
          format. Every line is <code>type=value</code>. Knowing the key lines turns SDP from magic
          text into readable configuration. Here is a stripped-down real SDP offer:
        </p>
        <p>
          <code>v=0</code> — protocol version, always 0.
        </p>
        <p>
          <code>o=- 4611731400430051336 2 IN IP4 127.0.0.1</code> — session origin. The long number
          is the session ID (random, used to detect renegotiation). The <code>2</code> is the
          version (incremented on each renegotiation). The IP is the origin address — with ICE, this
          is ignored for routing.
        </p>
        <p>
          <code>a=group:BUNDLE 0 1</code> — BUNDLE extension: both audio (mid=0) and video (mid=1)
          will share one UDP port. Without BUNDLE, each media line needs its own port and ICE
          negotiation, multiplying complexity.
        </p>
        <p>
          <code>m=audio 9 UDP/TLS/RTP/SAVPF 111 103</code> — media section for audio. Port 9 is a
          placeholder (ICE determines the real port). <code>UDP/TLS/RTP/SAVPF</code> = UDP transport
          with TLS (DTLS) + RTP with Secure Audio/Video Profile. <code>111 103</code> are payload
          type numbers for the codecs listed below.
        </p>
        <p>
          <code>a=ice-ufrag:deme</code> and <code>a=ice-pwd:4iBPQHgj…</code> — ICE credentials for
          this session. Every STUN binding request during ICE uses these to authenticate. If a peer
          sends STUN without the right credentials, it is discarded — prevents an attacker from
          injecting fake ICE candidates.
        </p>
        <p>
          <code>a=fingerprint:sha-256 AB:CD:EF:…</code> — SHA-256 hash of the DTLS certificate this
          peer will present. The other peer checks this during the DTLS handshake. Mismatching
          fingerprints = MITM attempt, connection aborted.
        </p>
        <p>
          <code>a=setup:actpass</code> — DTLS role. <code>actpass</code> means &quot;I can be either
          client or server; you decide.&quot; The answerer typically sets <code>active</code> (will
          initiate the DTLS handshake) or <code>passive</code>. This avoids both sides trying to
          initiate simultaneously.
        </p>
        <p>
          <code>a=rtpmap:111 opus/48000/2</code> — payload type 111 maps to the Opus codec, 48kHz
          sample rate, 2 channels. <code>a=rtpmap:96 VP8/90000</code> — payload type 96 maps to VP8
          video codec, 90kHz clock.
        </p>
        <p>
          <code>a=candidate:1 1 UDP 2122260223 192.168.1.7 54321 typ host</code> — an ICE candidate.
          Fields: foundation, component (1=RTP, 2=RTCP), protocol, priority, IP, port, type
          (host/srflx/relay). These lines accumulate as ICE discovers candidates — in trickle ICE,
          they are sent to the remote peer via the signaling channel as they arrive, not after all
          gathering is complete.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Trickle ICE and the ICE state machine">
        <p>
          <strong>Vanilla ICE</strong> (the original approach): the offerer gathers <em>all</em> ICE
          candidates before sending the SDP offer. The answerer gathers all candidates before
          sending the answer. Connection checks begin only after both exchanges complete. With slow
          STUN and TURN gathering, this delays connection establishment by seconds.
        </p>
        <p>
          <strong>Trickle ICE</strong> (what everyone uses today): the SDP offer/answer exchange
          happens immediately, with whatever candidates are known. Additional candidates are sent
          individually over the signaling channel as the ICE agent discovers them. Connection checks
          start as soon as the first candidates arrive. In practice, a connection often establishes
          on host candidates (LAN calls) in under 100ms, while STUN and TURN gathering continues in
          the background for fallback.
        </p>
        <p>The ICE agent exposes two state machines you need to understand for debugging:</p>
        <p>
          <strong>ICE gathering state</strong> (<code>iceGatheringState</code>): <code>new</code> →{' '}
          <code>gathering</code> (STUN/TURN queries in flight) → <code>complete</code> (all
          candidates found). <code>complete</code> does not mean connected.
        </p>
        <p>
          <strong>ICE connection state</strong> (<code>iceConnectionState</code>): <code>new</code>{' '}
          → <code>checking</code> (probing candidate pairs) → <code>connected</code> (a working pair
          found, media flows) → <code>completed</code> (all checks done, best pair locked in) →{' '}
          <code>disconnected</code> (keepalive failed — transient, may recover) →{' '}
          <code>failed</code> (all pairs failed, no recovery — trigger ICE restart).
        </p>
        <p>
          <strong>ICE restart</strong>: when a user switches from WiFi to 4G, their IP changes and
          all existing candidate pairs are invalid. Calling{' '}
          <code>
            createOffer({'{'} iceRestart: true {'}'} )
          </code>{' '}
          generates new ICE credentials (new ufrag/pwd), which forces the remote peer to discard the
          old candidate pairs and re-gather. The media session stays live — just the ICE transport
          is restarted underneath. Without ICE restart, a network change causes a{' '}
          <code>failed</code> state and the user must rejoin the call.
        </p>
      </ConceptBlock>

      <ConceptBlock title="TURN server: ports, credentials, and restrictive firewalls">
        <p>
          A TURN server is required infrastructure. Running it yourself means understanding its port
          requirements:
        </p>
        <p>
          <strong>UDP 3478</strong>: the standard STUN/TURN port. All STUN binding requests and TURN
          Allocate requests go here. Most home firewalls allow this outbound.
        </p>
        <p>
          <strong>TCP 3478</strong>: TURN over TCP. Used when UDP is blocked at the client-side
          firewall (not uncommon in corporate networks). TCP TURN has higher overhead (no UDP
          efficiency) but gets through more firewalls.
        </p>
        <p>
          <strong>TLS 5349</strong>: TURN over TLS. Looks like HTTPS to firewalls — the most
          permissive option. Required for clients behind strict corporate proxies that only allow
          port 443 outbound. Configure your TURN server with a valid TLS certificate.
        </p>
        <p>
          <strong>Ephemeral relay ports (49152–65535 UDP)</strong>: the TURN server allocates one
          port per client connection to forward media. A TURN server handling 1,000 simultaneous
          connections needs 1,000 open UDP ports in this range. In cloud security groups,{' '}
          <code>0.0.0.0/0 UDP 49152-65535</code> inbound is required.
        </p>
        <p>
          <strong>TURN credential mechanism</strong>: TURN uses a long-term credential scheme to
          prevent abuse. The username is <code>timestamp:username</code> (e.g.{' '}
          <code>1720000000:alice</code>) and the password is{' '}
          <code>HMAC-SHA1(sharedSecret, username)</code>. The timestamp is embedded so the server
          can reject credentials older than a configurable TTL (typically 24 hours). Your backend
          generates these credentials on demand and passes them to the browser — the shared secret
          never leaves the server. This means anyone with a valid credential can use your TURN
          server for at most 24 hours, not indefinitely.
        </p>
        <p>
          The most common open-source TURN server is <strong>coturn</strong>. Minimal configuration:
        </p>
        <p>
          <code>listening-port=3478</code>
          <br />
          <code>tls-listening-port=5349</code>
          <br />
          <code>realm=your.domain.com</code>
          <br />
          <code>use-auth-secret</code>
          <br />
          <code>static-auth-secret=your-hmac-secret</code>
          <br />
          <code>min-port=49152</code>
          <br />
          <code>max-port=65535</code>
        </p>
        <p>
          Run it on a machine with a public IP, open the ports listed above, and your ICE
          configuration becomes:{' '}
          <code>
            {'{ urls: "turns:turn.your.domain.com:5349", username: "...", credential: "..." }'}
          </code>
          . The <code>turns:</code> scheme (vs <code>turn:</code>) means TLS.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="WebRTC connection setup"
        leftActor="Peer A (Browser)"
        rightActor="Peer B (Browser)"
        steps={[
          {
            from: 'left',
            label: 'SDP Offer → signaling server → Peer B',
            detail:
              'A creates an SDP offer: "I want to send video/audio, I support VP8/VP9/H.264/Opus codecs, here\'s my DTLS fingerprint." This goes over YOUR signaling channel (WebSocket, etc.) — not WebRTC.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'SDP Answer → signaling server → Peer A',
            detail:
              'B responds: "Agreed, I\'ll send/receive video. Of your codecs I support VP8 and Opus. Here\'s my DTLS fingerprint." Codec negotiation is done. Both sides now know what to encode/decode.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'ICE candidates (trickle) → B',
            detail:
              "A's ICE agent discovers candidates: local IP (host), STUN-reflected public IP (server-reflexive), TURN relay address. Each candidate is forwarded to B as discovered — don't wait for all of them.",
          },
          {
            from: 'right',
            label: 'ICE candidates (trickle) → A',
            detail: 'B does the same — discovers and sends its candidates to A.',
          },
          {
            from: 'left',
            label: 'ICE connectivity checks (UDP)',
            detail:
              'Both sides start probing each candidate pair with STUN binding requests. This is direct peer-to-peer UDP — it bypasses the signaling server entirely. The checks validate reachability in both directions.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'ICE connectivity checks (UDP)',
            detail: "B probes A's candidates simultaneously. ICE is symmetric — both sides check.",
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'DTLS handshake on winning path',
            detail:
              'Once a valid candidate pair is found, DTLS (Datagram TLS) runs over that UDP path. This authenticates both peers using the fingerprints exchanged in SDP and derives encryption keys for media.',
            tone: 'warn',
          },
          {
            from: 'left',
            label: 'SRTP media stream',
            detail:
              'Video and audio now flow as SRTP packets — RTP (real-time transport) encrypted with the keys derived from DTLS. The connection is peer-to-peer, end-to-end encrypted, no relay server involved.',
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="DTLS and SRTP: the security model">
        <p>
          WebRTC uses <strong>DTLS</strong> (Datagram TLS — TLS over UDP) rather than TCP TLS
          because media runs over UDP. DTLS runs the TLS handshake over the ICE-selected UDP path.
          It handles packet loss with retransmits internally during the handshake. The
          <em>fingerprint</em> of each peer&apos;s DTLS certificate is included in the SDP and
          exchanged over the signaling channel — this is how peers verify they&apos;re talking to
          the right counterpart, not a MITM.
        </p>
        <p>
          Once DTLS completes, both sides derive symmetric keys that are handed to{' '}
          <strong>SRTP</strong> (Secure Real-time Transport Protocol). SRTP is RTP with an
          authentication tag and optional encryption on each packet. It&apos;s lightweight — no
          handshake overhead per packet, just encrypt-and-tag. The reason DTLS and SRTP are separate
          (rather than just using DTLS for media) is performance: DTLS adds per-datagram overhead;
          SRTP adds just an authentication tag. Media needs the lighter option.
        </p>
        <p>
          The result: <strong>WebRTC is always end-to-end encrypted between browsers</strong>. The
          signaling server sees SDP blobs and ICE candidates but never the media stream. A TURN
          relay server forwards opaque encrypted packets — it can&apos;t decrypt them. This is
          mandated by the spec, not optional.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Data channels: not just media">
        <p>
          WebRTC data channels let you send arbitrary binary or text data peer-to-peer over the same
          connection, alongside or instead of media. They run over <strong>SCTP</strong> (Stream
          Control Transmission Protocol) tunneled inside DTLS. SCTP gives you configurable
          reliability: channels can be reliable (like TCP), unordered-but-reliable, or fully
          unreliable (like UDP). You pick per channel.
        </p>
        <p>
          This is underused. Data channels are how Figma&apos;s multiplayer could theoretically
          bypass a relay server. It&apos;s how gaming applications send game state peer-to-peer.
          It&apos;s how file sharing works in browser-to-browser tools without any server-side
          storage. The latency is as low as the network path allows — no HTTP overhead, no server
          hop.
        </p>
        <p>
          The catch: data channels share the ICE infrastructure. If both peers are behind symmetric
          NAT and TURN isn&apos;t configured, data channels fail too. They&apos;re not magically
          exempt from the NAT problem.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Congestion control and jitter buffers">
        <p>
          Real-time media is unforgiving. A retransmitted video frame arriving 500ms late is useless
          — the sender has already moved on. WebRTC solves this with sender-side congestion control
          algorithms (Google Congestion Control, GCC) that estimate available bandwidth and tell the
          encoder to adjust bitrate. This is why a video call degrades gracefully when bandwidth
          drops rather than freezing: the encoder switches to a lower bitrate, often a lower
          resolution.
        </p>
        <p>
          <strong>TWCC</strong> (Transport-Wide Congestion Control) is the modern approach: the
          receiver sends feedback packets reporting the arrival time of every RTP packet. The sender
          uses these timestamps to measure inter-packet delay variation (jitter) and packet loss,
          then runs GCC to choose a target send rate. This runs at the RTP layer, not the
          application layer — the encoder has to respond to it.
        </p>
        <p>
          <strong>Jitter buffers</strong> exist because even on a healthy path, packets don&apos;t
          arrive with perfectly uniform spacing. A jitter buffer holds a small window of packets
          (typically 50–150ms of audio) and releases them at a smooth rate, absorbing gaps. Too
          small a buffer: gaps become audible glitches. Too large: latency increases. Every WebRTC
          engine tunes this adaptively. When you hear &quot;echo&quot; on a call it&apos;s usually
          the playout buffer misconfigured, not a protocol bug.
        </p>
      </ConceptBlock>

      <ConceptBlock title="P2P vs SFU vs MCU: the topology decision">
        <p>
          This is the architectural choice that defines your infra cost and call quality for
          multi-party calls. For two people, pure P2P is optimal — no server involvement in the
          media path. For three or more, you have three options:
        </p>
        <p>
          <strong>Mesh P2P:</strong> everyone connects to everyone directly. N participants means
          each sends N-1 streams and receives N-1 streams. Upload bandwidth grows linearly. At 6
          participants, each browser is sending 5 streams simultaneously — mobile devices and laptop
          WiFi collapse. Practical limit: 3–4 participants on desktop. No server media cost.
        </p>
        <p>
          <strong>SFU (Selective Forwarding Unit):</strong> each participant sends one stream to the
          SFU server. The SFU selects which streams to forward to which participants based on
          who&apos;s active speaker, screen layout, and bandwidth reports. Participants still
          receive multiple streams, but they only upload once. The SFU doesn&apos;t decode or
          re-encode — it forwards encrypted SRTP packets. This means it can&apos;t mix streams (you
          can&apos;t show a single &quot;mixed&quot; video) but it&apos;s cheap to operate. Every
          modern video call platform (Zoom, Google Meet, Discord) uses an SFU at scale. LiveKit,
          mediasoup, ion-SFU are open-source options. Bandwidth cost: proportional to participants ×
          streams forwarded.
        </p>
        <p>
          <strong>MCU (Multipoint Control Unit):</strong> the server decodes every
          participant&apos;s stream, mixes them into one composite video (grid layout), and sends
          each participant a single combined stream. Upload: one stream per participant. Download:
          one combined stream per participant. This sounds great but the server does enormous CPU
          work (decoding and encoding for every participant) and introduces encoding latency. MCUs
          were the default in the SIP/H.323 era. For modern WebRTC, SFUs have largely replaced them
          except in broadcast-to-many scenarios where viewer count is huge.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Mesh P2P vs SFU — the modern topology decision"
        columns={['Property', 'Mesh P2P', 'SFU']}
        rows={[
          ['Upload per sender', '(N-1) streams', '1 stream'],
          ['Download per receiver', '(N-1) streams', '(N-1) streams'],
          ['Server CPU', 'None (no media server)', 'Low — forwards SRTP, no decode'],
          ['Server bandwidth cost', 'None', 'N × (N-1) streams forwarded'],
          [
            'E2E encryption',
            'Full — server never sees media',
            'Partial — SFU holds SRTP keys unless E2EE layer added',
          ],
          [
            'Practical participant cap',
            '3–4 on desktop, 2 on mobile',
            '100s+ (LiveKit, mediasoup)',
          ],
          ['Layout control', 'Client-side only', 'Client-side only'],
          ['Best for', '2-person calls, no server cost', 'Group calls, webinars, conferencing'],
        ]}
      />

      <ConceptBlock title="When WebRTC is the wrong choice">
        <p>
          WebRTC&apos;s complexity is justified when you need <strong>sub-second latency</strong>{' '}
          and <strong>peer-to-peer media</strong>. If either of those isn&apos;t required, there are
          simpler options:
        </p>
        <p>
          <strong>Low-latency streaming to many viewers</strong>: HLS with low-latency extensions
          (LL-HLS) achieves 2–4 second latency with massive scale, CDN delivery, and no browser
          plugin. If your audience doesn&apos;t need to talk back — streaming, webinars, live events
          — LL-HLS or RTMP-to-CDN is vastly simpler.
        </p>
        <p>
          <strong>Server-side recording or processing</strong>: if you need to record calls,
          you&apos;ll need a media server anyway (an SFU or MCU). At that point you&apos;re no
          longer P2P and the complexity overhead of WebRTC&apos;s NAT traversal comes with less
          benefit.
        </p>
        <p>
          <strong>Single-page interactive audio</strong>: the Web Audio API and WebSockets can
          handle push-to-talk, voice commands, or real-time audio processing without ICE, STUN,
          TURN, SDP negotiation, or any of the WebRTC stack.
        </p>
        <p>
          The mistake is reaching for WebRTC because &quot;it&apos;s the real-time standard.&quot;
          It&apos;s the right tool specifically when: you need sub-second latency, both sides need
          to send media, and you want to minimize relay server costs by going P2P. If you just need
          to stream server output to a browser in real time, you don&apos;t need WebRTC.
        </p>
      </ConceptBlock>

      <KeyTakeaways
        points={[
          'WebRTC is a collection of standards (ICE, STUN, TURN, DTLS, SRTP, SCTP) that together solve NAT traversal for peer-to-peer media.',
          'Signaling is your responsibility — WebRTC does not define it. What travels over it: SDP offers/answers and ICE candidates.',
          'Three ICE candidate types: host (LAN IP), server-reflexive (STUN — your public IP), relay (TURN — fallback relay). Tested in that priority order.',
          'Four NAT types: Full Cone, Restricted Cone, Port-Restricted Cone (all work with STUN), Symmetric (requires TURN). The ~8-15% TURN fallback rate in production traces to symmetric NAT.',
          'SDP key lines: a=ice-ufrag/pwd (credentials), a=fingerprint (DTLS cert hash for MITM prevention), a=setup (DTLS role), a=rtpmap (codec mapping), a=candidate (ICE candidates).',
          'Trickle ICE sends candidates as discovered — connection checks start immediately rather than waiting for all gathering to complete.',
          'ICE states to watch: iceConnectionState "failed" means all candidate pairs exhausted — trigger ICE restart with iceRestart:true to recover from network changes.',
          'TURN ports: UDP/TCP 3478 (standard), TLS 5349 (looks like HTTPS — gets through corporate firewalls), UDP 49152-65535 (relay media). TURN credentials use HMAC-SHA1 with timestamp to expire after 24h.',
          'DTLS authenticates peers using fingerprints in SDP; SRTP encrypts media using keys from DTLS. WebRTC is always E2E encrypted.',
          'P2P mesh: no server cost, collapses at 4+ participants. SFU: each sends once, server forwards — the scalable choice. MCU: server mixes, huge CPU cost.',
          'WebRTC is wrong when you do not need sub-second latency or P2P media. Use LL-HLS for broadcast, WebSockets for one-way low-latency data.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Browser A is behind symmetric NAT. Browser B is behind endpoint-independent NAT. STUN is configured but no TURN server. Will they connect?',
            options: [
              "Yes — B's STUN candidate lets A reach it directly",
              "No — A's STUN-discovered port is different for each destination, so B cannot reach A using the STUN candidate",
              'Yes — ICE will fall back to a host candidate automatically',
            ],
            answer: 1,
            explanation:
              "Symmetric NAT maps a unique public port per destination. A's STUN server sees port X, but B connecting to A uses a different mapping — port Y. B tries X, fails. Without TURN, no path exists. TURN is required for symmetric NAT.",
          },
          {
            question:
              "You're building a 10-person video call. Each participant should upload only once. Which topology?",
            options: [
              'Mesh P2P — no server cost',
              'SFU — each participant sends one stream to the server; server selectively forwards',
              'MCU — server decodes all streams and sends each participant one mixed feed',
            ],
            answer: 1,
            explanation:
              "SFU: each participant sends exactly one stream. The server forwards streams selectively without decoding. Mesh would require each participant to send 9 streams. MCU also receives one stream per participant, but the server's decode+encode cost is massive.",
          },
          {
            question:
              'Your WebRTC signaling server logs show SDP offers and ICE candidates being exchanged successfully. But calls fail to connect. What should you investigate first?',
            options: [
              "The SDP codec negotiation — participants don't share common codecs",
              "TURN server configuration — if ICE candidates can't form a working pair, the call fails even with successful signaling",
              "The signaling server's TLS certificate — WebRTC requires matching certs",
            ],
            answer: 1,
            explanation:
              "Signaling success doesn't mean connectivity. Signaling just exchanges parameters. The actual connection depends on ICE finding a working candidate pair. If both peers are behind symmetric NAT and TURN isn't working (wrong credentials, wrong port, not deployed), all pairs fail.",
          },
          {
            question:
              'A TURN relay server is forwarding media between two peers. Can the TURN server see the content of the video stream?',
            options: [
              'Yes — TURN is a relay, it has access to all traffic',
              'No — TURN forwards opaque SRTP packets encrypted with DTLS-derived keys that only the peers hold',
              "Only if DTLS is disabled — it's optional in WebRTC",
            ],
            answer: 1,
            explanation:
              "DTLS is mandatory in WebRTC. The DTLS handshake happens between the two peers over the TURN relay; the relay just forwards UDP packets. SRTP keys are derived from the DTLS handshake that the TURN server didn't participate in. The relay is blind to content.",
          },
          {
            question:
              'A video call drops from 720p to 240p during a meeting. No packets are being lost according to network tools. What is most likely happening?',
            options: [
              "The encoder is broken — bitrate reduction shouldn't happen without packet loss",
              'GCC detected increasing inter-packet delay (jitter) indicating congestion and reduced the encoder target bitrate proactively',
              'The STUN server timed out and ICE reselected a slower TURN path',
            ],
            answer: 1,
            explanation:
              'Google Congestion Control uses TWCC feedback to detect congestion via packet arrival delay, not just loss. It reduces bitrate before loss becomes severe. This is adaptive bitrate in action — the call degrades gracefully rather than freezing.',
          },
          {
            question:
              "You need to stream a live concert to 50,000 viewers with 3–5 second latency. They don't interact with each other or the performer. Should you use WebRTC?",
            options: [
              'Yes — WebRTC scales to any number of viewers with an SFU',
              'No — this is one-to-many broadcast; LL-HLS or RTMP-to-CDN is far simpler and scales better at this viewer count',
              "Yes — WebRTC's P2P mesh eliminates server costs at scale",
            ],
            answer: 1,
            explanation:
              "50k viewers with no return media is a broadcast, not a real-time communication scenario. LL-HLS delivers 2–4s latency with CDN scaling to any viewer count. WebRTC at 50k viewers requires an SFU fleet with enormous bandwidth cost, and the complexity buys you nothing since viewers don't send media back.",
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
