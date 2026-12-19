import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { HeaderDiagram } from '@/components/features/learn/header-diagram';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { GrpcLoadBalancing3D } from '@/components/features/learn/three/grpc';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'gRPC',
  description:
    'Protobuf wire encoding, four call types, load-balancing traps, and when gRPC hurts you.',
};

export default function GrpcPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 16"
        title="gRPC — Remote Procedure Calls Done Right"
        intro="REST is HTTP plus convention. gRPC is HTTP/2 plus contracts. That one word — contracts — is what makes it worth learning, and it's also what makes it dangerous when you reach for it at the wrong time."
      />

      <ConceptBlock title="What gRPC actually is">
        <p>
          gRPC is two things stacked: <strong>Protobuf</strong> for serialization and{' '}
          <strong>HTTP/2</strong> for transport. Neither alone is gRPC. The idea is that you write a{' '}
          <code>.proto</code> file — a schema — and a code generator produces client and server
          stubs in whatever language you need. The client calls a method that looks local; under the
          hood, it serializes arguments into Protobuf bytes, opens an HTTP/2 stream, and sends them
          to the server. The server deserializes, runs the handler, serializes the reply, and sends
          it back. From the caller&apos;s perspective it&apos;s a function call. From the
          network&apos;s perspective it&apos;s a single HTTP/2 stream.
        </p>
        <p>
          That framing matters because{' '}
          <strong>every design decision in gRPC follows from it</strong>. The 4 call types map
          directly to how HTTP/2 streams can be half-duplex or full-duplex. The error model maps to
          HTTP/2 trailers. The load-balancing problem comes from HTTP/2 multiplexing. Understanding
          the HTTP/2 layer is the difference between using gRPC effectively and debugging it
          blindly.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Protobuf: the wire format most people never read">
        <p>
          JSON is text. Protobuf is binary. But the interesting difference isn&apos;t &quot;binary
          is smaller&quot; — it&apos;s <strong>how Protobuf encodes field identity</strong>. Every
          field in your <code>.proto</code> gets a <strong>field number</strong>, and the wire
          format only sends that number, not the field name. A field named <code>user_email</code>{' '}
          with number <code>3</code> is transmitted as the bytes for <code>3</code>, not the string{' '}
          <code>&quot;user_email&quot;</code>. This has three consequences most tutorials skip:
        </p>
        <p>
          <strong>1. You can rename fields freely.</strong> The name exists only in your{' '}
          <code>.proto</code> and the generated code. The wire carries the number. Old clients
          sending field <code>3</code> still work even if you renamed it on the server side.
        </p>
        <p>
          <strong>2. You must never reuse a field number.</strong> If field <code>3</code> was{' '}
          <code>user_email: string</code> and you delete it, then add a new field and reuse number
          3, old clients reading a new message will decode a completely wrong field. Mark the
          original number as <code>reserved</code> in the proto file. This is not optional.
        </p>
        <p>
          <strong>3. Unknown fields are preserved, not dropped.</strong> A client built against
          proto v1 receiving a v2 message with new fields it doesn&apos;t know will hold those bytes
          opaque. If it then re-serializes the message (e.g., in a proxy), those fields survive.
          JSON parsers usually silently discard unknown keys. Protobuf doesn&apos;t — this is what
          enables rolling upgrades.
        </p>
        <p>
          The encoding uses <strong>varints</strong> (variable-length integers) so small numbers
          take fewer bytes. The number <code>1</code> encodes as 1 byte; <code>127</code> as 1 byte;{' '}
          <code>128</code> as 2 bytes. Each field on the wire is a <strong>tag</strong> (field
          number + wire type packed into one varint) followed by the value. There are 6 wire types —
          varint, 64-bit, length-delimited, and three legacy ones. Strings and nested messages are
          length-delimited (a length varint then raw bytes).
        </p>
      </ConceptBlock>

      <ConceptBlock title="The four call types">
        <p>
          HTTP/2 supports half-open streams — each side can end its send direction independently.
          gRPC exploits this to offer four RPC shapes:
        </p>
        <p>
          <strong>Unary</strong> (<code>rpc Get(Request) returns (Response)</code>): one request,
          one response. Looks like a function call. This is what 90% of gRPC usage is.
        </p>
        <p>
          <strong>Server streaming</strong> (<code>rpc List(Filter) returns (stream Item)</code>):
          one request, a stream of responses. The client sends a single message; the server replies
          with N messages and then closes. This is the right shape for &quot;give me all records
          matching X&quot; where the result set is large — you start getting results before the
          server is done, and the client can stop early.
        </p>
        <p>
          <strong>Client streaming</strong> (<code>rpc Upload(stream Chunk) returns (Summary)</code>
          ): a stream of requests, one response. The client sends N messages; the server waits for
          the client to close, then replies once. File upload is the canonical example.
        </p>
        <p>
          <strong>Bidirectional streaming</strong> (
          <code>rpc Chat(stream Msg) returns (stream Msg)</code>): both sides send a stream
          concurrently. Neither waits for the other to finish. The order of messages within each
          direction is guaranteed; the interleaving between directions is not. Real-time chat,
          collaborative cursors, trading feeds — this is the shape.
        </p>
        <p>
          The decision rule: <strong>if both sides send exactly one message, use unary</strong>.
          Everything else is a performance or latency trade-off. Streaming requires the client and
          server to stay connected for the lifetime of the stream — if the connection drops, you
          restart from scratch unless you&apos;ve built your own resume logic.
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="gRPC server-streaming call"
        leftActor="Client"
        rightActor="Server"
        steps={[
          {
            from: 'left',
            label: 'HTTP/2 HEADERS frame',
            detail:
              'Opens a new HTTP/2 stream. Headers include :method POST, :path /pkg.Service/ListItems, content-type application/grpc. gRPC always uses POST — the "method" is encoded in the path, not the HTTP verb.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'DATA frame: request message',
            detail:
              'The Protobuf-encoded request body, prefixed by a 5-byte grpc frame: 1 byte compression flag + 4 bytes message length. The length prefix is how the receiver knows where one message ends and the next begins.',
          },
          {
            from: 'right',
            label: 'DATA frame: response message 1',
            detail:
              'Server starts sending before it finishes computing all results. Same 5-byte prefix.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'DATA frame: response message 2',
            detail:
              'Streamed back over the same HTTP/2 stream. Client receives and processes immediately.',
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'DATA frame: response message N',
            detail: 'More messages arrive — same stream, no new handshake.',
          },
          {
            from: 'right',
            label: 'HEADERS frame: trailers (grpc-status: 0)',
            detail:
              'gRPC status codes travel in HTTP/2 trailers (headers sent after the body). grpc-status: 0 means OK. This is why HTTP/2 is required — HTTP/1.1 has no trailers.',
            tone: 'warn',
          },
        ]}
      />

      <ConceptBlock title="gRPC status codes — not HTTP status codes">
        <p>
          This is a common confusion. gRPC has its own status code space (0–16) carried in the{' '}
          <code>grpc-status</code> trailer. The HTTP layer will almost always show{' '}
          <code>200 OK</code> — even for application errors. A <code>NOT_FOUND</code> gRPC error
          arrives over HTTP 200. Your monitoring must parse gRPC trailers, not HTTP status codes, or
          it will report 100% success while half your RPCs fail.
        </p>
        <p>
          The important ones: <code>OK (0)</code>, <code>CANCELLED (1)</code> — client cancelled,{' '}
          <code>UNKNOWN (2)</code> — catch-all, <code>INVALID_ARGUMENT (3)</code> — bad input,{' '}
          <code>DEADLINE_EXCEEDED (4)</code> — timed out, <code>NOT_FOUND (5)</code>,{' '}
          <code>ALREADY_EXISTS (6)</code>, <code>PERMISSION_DENIED (7)</code>,{' '}
          <code>RESOURCE_EXHAUSTED (8)</code> — rate limited, <code>UNAVAILABLE (14)</code> —
          transient failure, retry. <code>UNIMPLEMENTED (12)</code> is the gRPC equivalent of 404
          for a method. Map your domain errors to the right code — returning <code>UNKNOWN</code>{' '}
          for everything makes debugging miserable.
        </p>
        <p>
          Beyond the status code, gRPC supports <strong>rich error details</strong> via the{' '}
          <code>google.rpc.Status</code> proto. A <code>RESOURCE_EXHAUSTED</code> response can carry
          a <code>RetryInfo</code> telling the client exactly how long to wait. A{' '}
          <code>BAD_REQUEST</code> can carry a <code>FieldViolation</code> list. REST returns error
          JSON with no standard schema; gRPC errors carry typed, schema-enforced detail objects.
          Most teams don&apos;t use this — it&apos;s the most underused feature.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Deadlines and cancellation — the feature most people miss">
        <p>
          Every gRPC call should have a <strong>deadline</strong>: an absolute timestamp by which
          the entire RPC must complete. The client sets it; it propagates automatically through the
          call chain if you&apos;re using gRPC&apos;s context machinery. When the deadline expires,
          the client cancels, the server sees cancellation, and any downstream calls the server is
          making also get cancelled.
        </p>
        <p>
          This is the killer feature REST doesn&apos;t have out of the box. In a microservice chain
          where service A calls B calls C, if A&apos;s client times out, without cancellation
          propagation B and C keep doing work that will never be delivered. They consume CPU, hold
          DB connections, and produce load with no business value. With deadline propagation, when A
          cancels, B&apos;s gRPC call to C is immediately cancelled too. The whole tree stops.
        </p>
        <p>
          The rule: <strong>always set a deadline, never set a timeout</strong>. Timeouts are
          relative (&quot;5 seconds from now&quot;). They reset at every hop, so a chain of services
          each with a 5-second timeout can take 25 seconds. A deadline is absolute — it&apos;s
          propagated as an absolute timestamp, and every service in the chain sees the same
          countdown.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The load-balancing trap">
        <p>
          This is the most operationally important thing in this lesson. gRPC runs over HTTP/2,
          which multiplexes many RPCs over a single TCP connection. Once a client establishes a
          connection to a server, all RPCs go over that one connection. A standard L4 load balancer
          (TCP-level) only sees one connection per client — it can&apos;t distribute individual RPCs
          across backend instances.
        </p>
        <p>
          Concretely: you have 10 gRPC server instances behind an L4 load balancer. Your app starts,
          makes one connection, and all 1,000 RPC/s go to whichever instance answered that first
          connection. The other 9 are idle. You scale to 20 instances. Still one connection. Still
          one hot instance.
        </p>
        <p>The fixes, in order of preference:</p>
        <p>
          <strong>1. Client-side load balancing</strong>: the gRPC client resolves the service
          address to a list of backend IPs (via DNS or a service registry) and maintains a
          connection to each, distributing RPCs using round-robin. This is what xDS (the Envoy
          discovery protocol) and service meshes like Istio do. The client knows about all backends.
        </p>
        <p>
          <strong>2. L7 proxy (Envoy, nginx)</strong>: an HTTP/2-aware proxy that understands gRPC
          framing. It terminates the client connection and forwards individual RPCs (not TCP bytes)
          to backends. Each RPC can go to a different backend. This works but adds a hop.
        </p>
        <p>
          <strong>3. Headless DNS + short TTL + connection cycling</strong>: a DNS entry that
          returns all backend IPs; the client picks a new one periodically. Crude but sometimes
          sufficient for internal services.
        </p>
        <p>
          What doesn&apos;t work: putting gRPC behind a standard AWS ALB (which is HTTP/2-aware but
          terminates per-stream, not per-request in older configurations) without verifying it
          distributes at the stream level. Always verify with a load test.
        </p>
      </ConceptBlock>

      <Predict
        question="Your orders service sends 1,000 RPC/s to inventory over a single gRPC channel. Inventory runs 10 pods behind a TCP (L4) load balancer, and CPU is maxed on one pod, so you scale to 20 pods. What happens to the per-pod load?"
        options={[
          'It halves — the LB now spreads RPCs across 20 pods instead of 10',
          'Nothing changes — all RPCs still ride one connection to the same pod',
          'It evens out after the LB health-checks the new pods',
          'The hot pod sheds load as soon as its CPU is high',
        ]}
        answer={1}
        explanation="An L4 balancer picks a backend per TCP connection, and HTTP/2 multiplexes every RPC over that one long-lived connection. No new connection, no new decision. In the scene, send 30 RPCs in L4 mode, scale to 6 pods and send again: pod-1 takes all of it. Only per-RPC balancing (an L7 proxy or client-side LB) fixes it."
      >
        <GrpcLoadBalancing3D />
      </Predict>

      <ConceptBlock title="Interceptors — gRPC middleware">
        <p>
          Interceptors are the gRPC equivalent of HTTP middleware. They wrap RPC handling on the
          server (unary and streaming, handled separately) and the outgoing call on the client.
          Common uses: auth token injection, logging, metrics collection, distributed tracing, retry
          logic, and rate limiting.
        </p>
        <p>
          The key difference from HTTP middleware: gRPC interceptors have typed access to the
          request and response objects, not raw bytes. A logging interceptor can log the actual
          proto fields, not just &quot;POST /v1/users&quot; and a byte count. This is where
          schema-first pays off.
        </p>
        <p>
          Most gRPC ecosystem libraries (go-grpc-middleware, grpc-interceptor) give you chains of
          interceptors. Put auth first (fail fast before any work), then rate limiting, then
          logging, then tracing. Order matters — an interceptor before auth can see unauthenticated
          requests, which matters for rate limiting by IP vs by user.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="gRPC vs REST: decision factors"
        columns={['Factor', 'gRPC', 'REST/JSON']}
        rows={[
          [
            'Schema enforcement',
            'Strict — proto file is the contract',
            'Optional (OpenAPI) — often drift',
          ],
          ['Browser support', 'No native — need gRPC-Web proxy', 'Full'],
          ['Streaming', '4 call types built in', 'SSE or WebSocket bolt-on'],
          ['Debugging', 'Binary — need grpcurl or Evans', 'curl + any browser DevTools'],
          ['Code generation', 'First-class — stubs in any language', 'Optional (OpenAPI codegen)'],
          [
            'Load balancing',
            'Requires L7-aware proxy or client-side LB',
            'Works with any L4/L7 LB',
          ],
          ['Deadline propagation', 'Built into context machinery', 'Manual — pass via header'],
          ['Error detail', 'Typed status + rich error protos', 'Untyped JSON body'],
          ['Human readability', 'None on the wire', 'Plain text'],
          [
            'When it shines',
            'Internal service-to-service at scale',
            'External/public APIs, browser clients',
          ],
        ]}
      />

      <ConceptBlock title="When gRPC hurts you">
        <p>
          gRPC is the right default for <strong>internal service-to-service communication</strong>{' '}
          where you control both ends, you want schema enforcement, and you&apos;re on an internal
          network. It&apos;s the wrong choice in three common situations:
        </p>
        <p>
          <strong>Public APIs.</strong> Your consumers can&apos;t run grpcurl. REST with OpenAPI
          gives them curl, Postman, and any HTTP client. gRPC-Web exists but it requires a proxy and
          adds complexity your public consumers shouldn&apos;t need to understand.
        </p>
        <p>
          <strong>Small teams moving fast.</strong> Protobuf schemas, code generation, and stub
          management are real overhead. A three-person startup shipping features daily is better
          served by REST + TypeScript types shared via a monorepo. The contract discipline of
          Protobuf only pays off at scale, with multiple teams.
        </p>
        <p>
          <strong>Anywhere you don&apos;t control both the client and server.</strong> Webhooks,
          mobile SDKs with long release cycles, third-party integrations — REST is more forgiving of
          schema drift. gRPC&apos;s strength (strict contracts) becomes a deployment coordination
          burden when you can&apos;t update both sides together.
        </p>
      </ConceptBlock>

      <HeaderDiagram
        title="gRPC frame over HTTP/2"
        totalBytes="5-byte prefix + N bytes Protobuf"
        rows={[
          [
            {
              name: 'Compressed flag',
              bits: 8,
              description:
                '0 = not compressed, 1 = compressed. Compression is per-message, not per-stream. Most implementations leave this 0 — compression happens below at TLS level.',
            },
            {
              name: 'Message length',
              bits: 32,
              description:
                'Length of the Protobuf payload in bytes (big-endian). The receiver reads exactly this many bytes as the message body. This is how multiple messages on the same HTTP/2 DATA frame are delimited.',
              tone: 'accent',
            },
          ],
          [
            {
              name: 'Protobuf message body',
              bits: 0,
              description:
                'N bytes of serialized Protobuf. The "bits" count here is variable — the fixed prefix above told you how many bytes follow. One HTTP/2 DATA frame can carry parts of multiple gRPC messages.',
              tone: 'highlight',
            },
          ],
        ]}
        note="gRPC frames ride inside HTTP/2 DATA frames. One HTTP/2 DATA frame can contain multiple gRPC message frames, or one large gRPC message can span multiple DATA frames. The 5-byte prefix is the boundary marker."
      />

      <KeyTakeaways
        points={[
          'gRPC = Protobuf (serialization) + HTTP/2 (transport). Understanding HTTP/2 streams explains every gRPC behavior.',
          'Protobuf field numbers — not names — travel on the wire. Never reuse a number; mark removed fields as reserved.',
          'Unknown fields are preserved through re-serialization, enabling rolling upgrades.',
          'The 4 call types (unary, server-streaming, client-streaming, bidirectional) map to HTTP/2 half-open stream semantics.',
          "gRPC status codes live in HTTP/2 trailers — you'll see HTTP 200 even when gRPCs fail. Monitor trailers, not HTTP status.",
          'Deadlines are absolute timestamps that propagate through the call chain and cancel the entire tree. Timeouts reset at every hop and compound.',
          'HTTP/2 multiplexing means L4 load balancers see one connection per client — use L7 proxies or client-side load balancing.',
          'Interceptors have typed access to proto messages, not raw bytes — use them for auth, logging, and tracing.',
          "gRPC is wrong for public APIs, small fast-moving teams, and anywhere you don't control both sides of the call.",
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'You rename a Protobuf field from `user_email` to `email` but keep the field number the same. What happens to old clients receiving new messages?',
            options: [
              'They break — the field name changed',
              'They work fine — only field numbers travel on the wire',
              'They receive an empty field — the name mismatch causes a null',
            ],
            answer: 1,
            explanation:
              'Protobuf encodes field numbers, not names. Old clients see field number 3 (or whatever it was) and decode it correctly. The name change is invisible on the wire. This is exactly why you can rename freely but must never reuse a number.',
          },
          {
            question:
              'Your monitoring shows 100% HTTP 200 responses from a gRPC service, but users are reporting errors. What is the most likely explanation?',
            options: [
              'The monitoring is misconfigured — gRPC uses HTTP 500 for errors',
              'gRPC errors arrive as HTTP 200 with a non-zero grpc-status trailer — the monitor is reading HTTP status, not trailers',
              'The errors are client-side — the server really is returning 200',
            ],
            answer: 1,
            explanation:
              'gRPC status codes are in HTTP/2 trailers (grpc-status header sent after the body), not HTTP status codes. Application errors return HTTP 200. Your APM or metrics must parse gRPC trailers specifically.',
          },
          {
            question:
              "Service A calls Service B which calls Service C. A's client sets a 3-second deadline. B and C each set their own 3-second timeouts. A's client cancels after 3 seconds. What happens to B and C's work?",
            options: [
              'B and C cancel immediately because the deadline propagated',
              'B and C continue for up to 3 more seconds each — timeouts reset at every hop',
              'C cancels but B does not, because B set its own timeout',
            ],
            answer: 1,
            explanation:
              'Timeouts are relative and reset at each service. B starts its own 3-second timer when it begins work; C starts its own. They can each run for 3 more seconds after A has already given up. Use propagated deadlines (absolute timestamps) to cancel the whole tree.',
          },
          {
            question:
              'You deploy 8 gRPC server instances behind a standard AWS NLB (L4). After load testing, you notice one instance handles 80% of traffic. Why?',
            options: [
              'The NLB is misconfigured — it should round-robin connections',
              'HTTP/2 multiplexes many RPCs over one TCP connection; the NLB distributes connections not RPCs, so one early connection carries all traffic',
              'gRPC clients prefer low-latency servers and sticky-session to the first responder',
            ],
            answer: 1,
            explanation:
              'L4 load balancers distribute TCP connections. gRPC reuses one HTTP/2 connection for all RPCs. Once a connection is established to backend #3, all RPCs use it. The other 7 backends get no traffic from that client. Fix with an L7-aware proxy (Envoy) or client-side load balancing.',
          },
          {
            question:
              'A team wants to expose a gRPC service to third-party developers via a public API. What is the primary concern?',
            options: [
              'Performance — Protobuf is too slow for public APIs',
              "Developer experience — external consumers can't use curl or browser tools; gRPC requires generated stubs and a Protobuf toolchain",
              "Security — gRPC doesn't support TLS for public traffic",
            ],
            answer: 1,
            explanation:
              'gRPC-Web requires a proxy layer, and consumers need proto files and a codegen toolchain just to make a call. REST is universally accessible with any HTTP client. gRPC shines on internal service-to-service traffic where you control both ends.',
          },
          {
            question:
              'You delete a field `legacy_id` (field number 7) from a proto and add a new field `request_id: string`. You reuse field number 7 for the new field. What happens?',
            options: [
              'Nothing — the field names are different so clients distinguish them',
              'Old clients sending legacy_id bytes are decoded as request_id on new servers, producing garbage data',
              'The Protobuf compiler rejects duplicate field numbers',
            ],
            answer: 1,
            explanation:
              'Field numbers are the wire identity. Old clients encoding `legacy_id` as field 7 produce bytes that new servers decode as `request_id`. The compiler only rejects duplicates in the same proto file version — it cannot prevent reuse across versions. Mark removed numbers as `reserved 7;` to prevent this.',
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
