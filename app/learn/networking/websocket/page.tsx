import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { HeaderDiagram } from '@/components/features/learn/header-diagram';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { WebSocketScaling3D } from '@/components/features/learn/three/websocket';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'WebSocket',
  description:
    'The HTTP upgrade handshake, frame anatomy, masking, backpressure, and when WebSocket is the wrong tool.',
};

export default function WebSocketPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 09"
        title="WebSocket — Full-Duplex over HTTP"
        intro="HTTP is request-response: the client asks, the server answers, and the connection goes quiet. WebSocket turns that connection into a persistent two-way channel. The server can push data the instant something happens — no polling, no long-hanging requests. But it's not magic: it starts as HTTP, and every limitation it has comes from that origin."
      />

      <ConceptBlock title="The HTTP upgrade handshake">
        <p>
          A WebSocket connection starts as a plain HTTP/1.1 GET request. The client signals its
          intent with specific headers, the server agrees, and the connection is{' '}
          <strong>upgraded in place</strong> — the same TCP connection transitions from HTTP to the
          WebSocket protocol. No new socket is opened.
        </p>
        <p>
          The handshake uses a challenge-response to prove the server genuinely understands
          WebSocket, not just blindly accepting upgrade headers. The client sends a random
          base64-encoded 16-byte nonce in <code>Sec-WebSocket-Key</code>. The server concatenates it
          with a fixed GUID (<code>258EAFA5-E914-47DA-95CA-C5AB0DC85B11</code>), SHA-1 hashes the
          result, and base64-encodes the hash into <code>Sec-WebSocket-Accept</code>. This
          isn&apos;t security — it&apos;s a proof that the server was built for WebSocket, not
          accidentally accepting upgrades.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="WebSocket upgrade handshake"
        leftActor="Browser"
        rightActor="Server"
        steps={[
          {
            from: 'left',
            label: 'GET /ws HTTP/1.1 + Upgrade: websocket',
            detail:
              'Key headers: "Upgrade: websocket", "Connection: Upgrade", "Sec-WebSocket-Key: dGhlIHNhbXBsZQ==", "Sec-WebSocket-Version: 13". The path /ws is just convention — any path works.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'HTTP 101 Switching Protocols',
            detail:
              '"Upgrade: websocket", "Connection: Upgrade", "Sec-WebSocket-Accept: <hash>". Status 101 is the only valid response. 200 means the server ignored the upgrade. The TCP connection is now a WebSocket pipe.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'TEXT frame: {"type":"connected"}',
            detail:
              'Server immediately pushes data. No request needed. The connection stays open indefinitely — both sides can send at any time.',
          },
          {
            from: 'left',
            label: 'TEXT frame: {"action":"subscribe","channel":"prices"}',
            detail:
              'Client sends without waiting. Full duplex: both sides can be mid-send simultaneously.',
          },
          {
            from: 'right',
            label: 'BINARY / TEXT frames (streaming)',
            detail:
              'Server pushes price updates as they happen. Each frame is independent — no request-response pairing.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'CLOSE frame (code 1000)',
            detail:
              'Either side initiates close with a CLOSE frame carrying a status code. The other side echoes it back. Then both sides close the TCP connection. Code 1000 = normal close.',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="Frame anatomy — and why masking exists">
        <p>
          Once upgraded, all communication is in WebSocket frames. Each frame has a small header
          followed by the payload. The most important fields:
        </p>
        <p>
          <strong>FIN bit:</strong> set to 1 if this is the final fragment of a message. Large
          messages can be split across multiple frames (fragments) with FIN=0 on all but the last.
          Most applications send single-frame messages.
        </p>
        <p>
          <strong>Opcode (4 bits):</strong> frame type. 0x1 = UTF-8 text, 0x2 = binary, 0x8 =
          connection close, 0x9 = ping, 0xA = pong, 0x0 = continuation fragment.
        </p>
        <p>
          <strong>MASK bit + masking key:</strong> here is the part most tutorials skip:{' '}
          <strong>
            client-to-server frames must always be masked; server-to-client frames must never be
            masked.
          </strong>{' '}
          The client generates a random 4-byte key and XORs each payload byte with the corresponding
          key byte (cycling through the 4 bytes).
        </p>
        <p>
          Why? It prevents <strong>cache poisoning attacks</strong>. Before WebSocket existed,
          researchers showed that a malicious JavaScript could open a raw socket to a proxy server,
          carefully craft bytes that looked like an HTTP request to the proxy, and trick the proxy
          into caching a poisoned response for a legitimate URL. Random masking makes it impossible
          to craft a predictable byte sequence — an attacker can&apos;t control what the XORed bytes
          look like to an intermediary. Server-to-client frames don&apos;t need masking because the
          server is trusted and intermediaries are downstream.
        </p>
        <p>
          <strong>Payload length encoding:</strong> 7 bits, but with two extension cases. If the
          7-bit field is 126, the actual length follows as a 16-bit big-endian integer (up to 65535
          bytes). If 127, the length follows as a 64-bit integer (up to 16 exabytes). This
          variable-length encoding keeps small frames compact — a 100-byte message uses just 1 byte
          for the length field.
        </p>
      </ConceptBlock>

      <HeaderDiagram
        title="WebSocket frame header"
        totalBytes="2–10 bytes header + payload"
        rows={[
          [
            {
              name: 'FIN',
              bits: 1,
              description:
                'Final fragment flag. 1 = this frame completes the message. 0 = more fragments follow. Most messages are single frames (FIN=1).',
              tone: 'accent',
            },
            {
              name: 'RSV1-3',
              bits: 3,
              description:
                'Reserved for extensions (permessage-deflate compression uses RSV1). Must be 0 if no extension negotiated, or the connection is closed.',
            },
            {
              name: 'Opcode',
              bits: 4,
              description:
                '0=continuation, 1=text (UTF-8), 2=binary, 8=close, 9=ping, 10=pong. Control frames (close/ping/pong) must not be fragmented and max 125 bytes payload.',
              tone: 'highlight',
            },
            {
              name: 'MASK',
              bits: 1,
              description:
                'Must be 1 for client→server frames, 0 for server→client. Servers must close the connection if a client sends unmasked frames. The masking key follows in the next 4 bytes if set.',
              tone: 'accent',
            },
            {
              name: 'Payload len',
              bits: 7,
              description:
                '0-125: actual length. 126: next 2 bytes are the real length. 127: next 8 bytes are the real length. This 3-tier scheme keeps small frames at 2 bytes of header.',
              tone: 'highlight',
            },
          ],
          [
            {
              name: 'Masking key (if MASK=1)',
              bits: 32,
              description:
                'Random 4-byte key generated per frame. Payload byte i is XORed with key[i % 4]. Only present in client→server frames. Randomness prevents cache poisoning — the masked bytes look unpredictable to proxies.',
              tone: 'accent',
            },
          ],
          [
            {
              name: 'Payload',
              bits: 0,
              description:
                'Application data. For text frames, must be valid UTF-8 — the receiver can close with code 1007 if it is not. Binary frames: any bytes, your schema.',
              tone: 'highlight',
            },
          ],
        ]}
        note="Minimum frame overhead: 2 bytes (small payloads). Compare to HTTP/1.1 where headers alone are 200–800 bytes per request. For high-frequency push (tick data, game state), this difference matters."
      />

      <ConceptBlock title="Ping/pong — keeping the connection alive">
        <p>
          TCP connections can be silently dropped by firewalls, NAT devices, and load balancers that
          forget idle connections after 60–90 seconds. WebSocket handles this with ping and pong
          control frames. Either side sends a PING frame (opcode 0x9, optional payload up to 125
          bytes); the other must reply with a PONG (0xA) carrying the same payload immediately.
        </p>
        <p>
          In practice, the <strong>server sends pings</strong> to detect dead clients. If a client
          disconnects without sending a CLOSE frame (process killed, network dropped), the server
          finds out only when a ping gets no pong. Set your ping interval below your load
          balancer&apos;s idle timeout — if the LB drops idle connections after 60s, ping every 30s.
        </p>
        <p>
          Applications sometimes implement their own heartbeat at the application layer (a JSON{' '}
          <code>{'{"type":"ping"}'}</code> message) alongside or instead of protocol-level pings.
          Application-level heartbeats also validate that the application code is alive, not just
          the TCP connection.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Close codes — reading the reason a connection died">
        <p>
          The CLOSE frame carries a 2-byte status code (optional) and a UTF-8 reason string. The
          codes that matter in practice:
        </p>
        <p>
          <code>1000</code> Normal closure — intended by both sides. <code>1001</code> Going away —
          browser tab closed, server shutting down. <code>1002</code> Protocol error — spec
          violation. <code>1003</code> Unsupported data — got binary when expecting text.{' '}
          <code>1006</code> Abnormal closure — <strong>this one is special</strong>: it&apos;s not
          actually sent on the wire. It&apos;s a synthetic code used by WebSocket APIs to report
          that the underlying connection was closed without a proper CLOSE handshake (network
          failure, process crash). If your client logs see 1006 frequently, investigate idle
          timeouts or server crashes, not application logic. <code>1007</code> Invalid UTF-8 in a
          text frame. <code>1008</code> Policy violation (auth failure, rate limit).{' '}
          <code>1009</code> Message too large. <code>1011</code> Server internal error.{' '}
          <code>4000–4999</code> Application-defined — use these for your own close reasons.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The backpressure problem">
        <p>
          This is the most common production failure mode with WebSocket that nobody talks about.
          When a server pushes messages faster than a slow client can process them, those messages
          queue up. In a browser, the WebSocket receive buffer has no built-in backpressure
          mechanism — your <code>onmessage</code> handler is called for every message, and if it
          blocks (or runs slow async code), messages stack up in the JS event queue.
        </p>
        <p>
          On the server side, the problem is symmetric: if you push to a slow client without
          checking the send buffer, you accumulate memory per connection. In Node.js, check{' '}
          <code>ws.bufferedAmount</code> before sending. In Go, use a channel with a bounded buffer
          and drop or close slow connections. In production, a few thousand slow connections each
          holding megabytes of buffered data will OOM your server.
        </p>
        <p>
          The correct pattern: before each send, check if the client is keeping up. If the outbound
          buffer exceeds a threshold, either drop non-critical messages (tick data — only the latest
          matters) or close the connection and let the client reconnect from current state.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Load balancing WebSocket — the sticky session trap">
        <p>
          WebSocket connections are long-lived. Unlike HTTP where any server can handle any request,
          a WebSocket connection is pinned to one server process for its entire lifetime. This means
          naive round-robin load balancing doesn&apos;t work for stateful WebSocket logic — if the
          client reconnects and lands on a different server, it loses whatever state was in memory.
        </p>
        <p>Two approaches:</p>
        <p>
          <strong>Sticky sessions (affinity):</strong> the load balancer hashes the client IP or a
          session cookie and routes all connections from that client to the same backend. Simple,
          but creates uneven load (one backend gets all connections from a corporate NAT with
          thousands of employees behind one IP). Also breaks during deploys — when a backend
          restarts, thousands of clients reconnect and re-hash to potentially different backends.
        </p>
        <p>
          <strong>Stateless backends + shared state:</strong> the server holds no per-connection
          state. Room membership, subscriptions, and session data live in Redis or a similar store.
          Any backend can handle any connection. This is how large-scale real-time systems
          (Socket.io with Redis adapter, Ably, Pusher) work. It costs a Redis roundtrip on every
          message but enables true horizontal scaling. This is the correct production architecture
          for {'>'}1,000 concurrent connections.
        </p>
      </ConceptBlock>

      <Predict
        question="Your chat app runs two WebSocket servers behind a round-robin load balancer. Room membership lives in each process's memory. Alice (connected to server A) posts in #general; Bob, also in #general, is connected to server B. What happens?"
        options={[
          'Bob gets it — the load balancer copies every WebSocket frame to all backends',
          'Bob never gets it — server A can only push down sockets it holds, and server B never hears about the message',
          'Bob gets it the next time his browser polls server B for new messages',
          'Bob gets it, because Alice’s browser sends the message to both servers',
        ]}
        answer={1}
        explanation="A WebSocket is one TCP connection to one process. Server A writes the message to the sockets it owns and nothing else; there's no polling on the other side to pick it up later. A shared broker (Redis pub/sub) fixes it: every server subscribes and pushes to its own sockets. In the scene, send with Redis off, count the ✗, then turn it on."
      >
        <WebSocketScaling3D />
      </Predict>

      <ConceptBlock title="Security — what WebSocket changes about the browser security model">
        <p>
          HTTP requests from browsers are governed by CORS and the same-origin policy. WebSocket
          handshakes are <strong>not</strong>. A WebSocket upgrade is a plain HTTP GET, which means{' '}
          <strong>browsers do not enforce same-origin restrictions on WebSocket upgrades</strong>.
          Any page, including a malicious one, can open a WebSocket connection to your server.
        </p>
        <p>
          The server receives an <code>Origin</code> header — the page that initiated the
          connection. <strong>Your server must validate the Origin header</strong> and reject
          connections from unexpected origins. If you don&apos;t, a malicious website can connect to
          your WebSocket server in your user&apos;s browser and send messages authenticated with
          their cookies (because cookies are sent automatically). This is CSRF via WebSocket.
        </p>
        <p>
          Always use <code>wss://</code> (WebSocket over TLS) in production. <code>ws://</code> is
          plaintext — any network intermediary can read or modify frames. This matters especially
          because <strong>the WebSocket masking discussed above is not encryption</strong> —
          it&apos;s a fixed XOR. Anyone with the key (transmitted in plaintext in the frame header)
          can unmask the payload instantly.
        </p>
        <p>
          Authentication: WebSocket doesn&apos;t support custom headers during the browser upgrade
          handshake (you can set headers in Node.js WebSocket clients but not from browsers). The
          two patterns: authenticate via a short-lived token in the URL query string (visible in
          logs — rotate quickly), or validate the session cookie during the handshake and store the
          authenticated user identity in server-side connection state.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="WebSocket vs SSE vs HTTP polling — when to use what"
        columns={['Factor', 'WebSocket', 'SSE (Server-Sent Events)']}
        rows={[
          ['Direction', 'Full duplex — both sides send', 'Server to client only'],
          ['Protocol', 'Custom framing over HTTP/1.1 upgrade', 'Plain HTTP/1.1 chunked response'],
          ['Browser reconnect', 'Manual — you must implement', 'Built-in automatic reconnect'],
          [
            'Load balancer compat',
            'Requires WS-aware LB or sticky sessions',
            'Works with any HTTP LB',
          ],
          ['Message IDs', 'None built-in', 'Built-in Last-Event-ID for resume'],
          ['Binary data', 'Native (BINARY opcode)', 'Base64 encode in text'],
          ['HTTP/2 compat', 'Not compatible — forces HTTP/1.1', 'Works over HTTP/2 streams'],
          ['Auth headers', 'Not in browser upgrade', 'Full HTTP headers on reconnect'],
          [
            'Best for',
            'Chat, games, collaborative editing, bidirectional real-time',
            'Live feeds, notifications, dashboards — read-only',
          ],
        ]}
      />

      <KeyTakeaways
        points={[
          'WebSocket starts as HTTP/1.1 GET with Upgrade headers — the same TCP connection transitions to the WebSocket protocol after the server responds with HTTP 101.',
          'The Sec-WebSocket-Key/Accept challenge proves the server understands WebSocket; it is not security.',
          'Client-to-server frames must be masked (random XOR). Masking prevents cache poisoning by intermediaries, not eavesdropping.',
          'Payload length uses a 3-tier encoding: 7-bit for small payloads, 16-bit for up to 65535 bytes, 64-bit for larger. Minimum frame overhead is 2 bytes.',
          'Code 1006 (abnormal closure) is never sent on the wire — it is synthesized by the WebSocket API when the TCP connection drops without a CLOSE handshake.',
          'WebSocket upgrades bypass browser CORS. Your server must validate the Origin header to prevent CSRF attacks via WebSocket.',
          'wss:// masking is not encryption — the key is in the frame header in plaintext. Always use TLS for confidentiality.',
          'Backpressure: check send buffer depth before pushing. Slow clients accumulate memory; drop or disconnect them.',
          'For scale > 1,000 connections, stateless backends + Redis are better than sticky sessions.',
          'SSE is simpler and HTTP-native for server-push-only flows. Use WebSocket only when the client also needs to send.',
        ]}
      />

      <Quiz
        questions={[
          {
            question: 'A server sends a WebSocket frame without a masking key. The client must:',
            options: [
              'Accept it — masking is optional for server-to-client frames',
              'Close the connection — server-to-client frames must not be masked, but the client should treat a masked server frame as a protocol error',
              'Request a re-send with masking',
            ],
            answer: 0,
            explanation:
              'Server-to-client frames must NOT be masked — this is a spec requirement. A client receiving a masked frame from the server should close the connection with code 1002 (protocol error). Only client-to-server frames are masked.',
          },
          {
            question:
              'Your WebSocket server is behind an L4 load balancer. Users report that after reconnecting, they lose their chat room membership. What is the root cause?',
            options: [
              'WebSocket connections are stateless — room state is always lost on reconnect',
              'The reconnected client landed on a different backend server where the in-memory room state does not exist',
              'L4 load balancers close WebSocket connections — use L7',
            ],
            answer: 1,
            explanation:
              'Room membership stored in server process memory is tied to that specific backend. A reconnect can land on any backend. Fix with sticky sessions (same backend) or move room state to Redis (any backend can serve).',
          },
          {
            question:
              'A user on a shared corporate network complains their WebSocket connection drops every 60 seconds. No code changes were made. Most likely cause?',
            options: [
              'The server is restarting every 60 seconds',
              'The corporate firewall or NAT device drops idle TCP connections after 60 seconds — ping frames are needed to keep the connection alive',
              'WebSocket connections have a built-in 60-second TTL',
            ],
            answer: 1,
            explanation:
              'Stateful NAT and firewall devices expire idle connection table entries. A WebSocket with no traffic appears idle. Sending ping frames every 30 seconds keeps the NAT entry and firewall rule alive. WebSocket has no built-in TTL.',
          },
          {
            question:
              'Why must the client send a new random masking key for every frame, not reuse the same key for the entire connection?',
            options: [
              'Reusing keys is allowed — it is just a convention to generate new ones',
              'Reusing a key means the same plaintext always produces the same masked output, making the XOR key trivially recoverable and defeating the cache poisoning protection',
              'The server requires key rotation to track frame ordering',
            ],
            answer: 1,
            explanation:
              'XOR with a fixed key is a trivial substitution cipher. If an attacker can observe multiple frames with the same key, they can recover the key and then craft payloads that look like arbitrary HTTP requests to an intercepting proxy. Random per-frame keys prevent this pattern.',
          },
          {
            question:
              'A page on evil.com opens a WebSocket to wss://bank.com/ws. The user is logged into bank.com. Does the browser block this connection?',
            options: [
              'Yes — CORS blocks cross-origin WebSocket connections',
              'No — browsers do not enforce same-origin restrictions on WebSocket upgrades; the connection proceeds and cookies are sent',
              'No, but cookies are not sent cross-origin for WebSocket',
            ],
            answer: 1,
            explanation:
              'CORS does not apply to WebSocket. The upgrade request is sent with the user\'s cookies (because the request goes to bank.com). The Origin header will say "https://evil.com" — the server must check it and reject. If the server does not validate Origin, this is a live CSRF vulnerability.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
