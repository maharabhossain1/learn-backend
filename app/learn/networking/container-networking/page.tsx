import type { Metadata } from 'next';

import { CompareTable } from '@/components/features/learn/compare-table';
import { ConceptBlock } from '@/components/features/learn/concept-block';
import { KeyTakeaways } from '@/components/features/learn/key-takeaways';
import { LessonHeader } from '@/components/features/learn/lesson-header';
import { Predict } from '@/components/features/learn/predict';
import { Quiz } from '@/components/features/learn/quiz';
import { SequencePlayer } from '@/components/features/learn/sequence-player';
import { ContainerNetwork3D } from '@/components/features/learn/three/container-networking';
import { LessonPager } from '@/components/layout/lesson-pager';

export const metadata: Metadata = {
  title: 'Container Networking',
  description:
    'Network namespaces, Docker bridges, embedded DNS, overlays and Kubernetes Services — how containers actually talk.',
};

export default function ContainerNetworkingPage() {
  return (
    <article>
      <LessonHeader
        section="Networking · 10"
        title="Container Networking"
        intro="Nothing in this lesson is new technology. A container's network is built entirely from pieces you've already learned — private IPs, a bridge, NAT rules, a DNS server — just miniaturized inside one machine. Once you see that, docker compose stops being magic and starts being debuggable."
      />

      <ConceptBlock title="Network namespaces: a network stack per container">
        <p>
          Linux can give a process its own private copy of the entire network stack — interfaces, IP
          addresses, routing table, ports — called a <strong>network namespace</strong>. That&apos;s
          what a container gets: inside it, <code>eth0</code> and <code>localhost</code> exist, but
          they are <em>its own</em>, disconnected from the host&apos;s. Two containers can both bind
          port 8000 without conflict, because ports are per-namespace. To connect a namespace to the
          world, Linux uses a <strong>veth pair</strong> — a virtual cable with two ends: one end
          becomes the container&apos;s <code>eth0</code>, the other stays on the host, plugged into
          a bridge.
        </p>
      </ConceptBlock>

      <ConceptBlock title="The bridge: a virtual switch inside your machine">
        <p>
          A <strong>bridge</strong> (Docker&apos;s default is <code>docker0</code>) is a virtual
          Ethernet switch. Every container on a Docker network has its veth plugged into that
          network&apos;s bridge and gets a private IP from its subnet (e.g.{' '}
          <code>172.17.0.0/16</code>) — so containers on the <strong>same network</strong> reach
          each other directly, switch-style, no NAT involved. Outbound to the internet, the host
          masquerades their private IPs behind its own — the exact NAT flow from the last lesson.
          And inbound, <code>-p 8000:8000</code> installs a DNAT rule from a host port to a
          container IP. Your laptop is now literally running the home-router architecture: private
          subnet, switch, NAT box.
        </p>
      </ConceptBlock>

      <Predict
        question="In docker compose, the postgres service has no ports: entry. Django (172.20.0.3) connects to postgres:5432 on the same compose network. What happens to that packet?"
        options={[
          'It fails — without ports: published, nothing can reach the postgres container',
          'It leaves through the host NAT and is DNATed back in to postgres',
          'It crosses the bridge directly to 172.20.0.4 with both IPs unchanged — no NAT, no published port',
          "It goes through the host's loopback interface",
        ]}
        answer={2}
        explanation="Containers on the same network are on the same switch: the bridge forwards the frame port to port, and iptables never rewrites it. ports: only creates a DNAT rule for traffic arriving at the HOST. In the scene, send django → postgres and watch the header stay the same, then send django → api.github.com and LAN → host:8000 and watch it change inside iptables."
      >
        <ContainerNetwork3D />
      </Predict>

      <ConceptBlock title="Service discovery: Docker's embedded DNS">
        <p>
          Container IPs change on every recreation, so nothing hardcodes them. On every user-defined
          network, Docker runs an <strong>embedded DNS server</strong> (at <code>127.0.0.11</code>{' '}
          inside each container) that resolves container and service names to current container IPs.
          This is why <code>docker-compose.yml</code> services reach each other by name:{' '}
          <code>DATABASE_HOST=postgres</code> works because <code>postgres</code> is a DNS name on
          the compose network. Two rules follow: name resolution only works on{' '}
          <strong>user-defined networks</strong> (compose creates one per project automatically),
          and both containers must be on the <strong>same network</strong> — &quot;could not
          translate host name&quot; almost always means they aren&apos;t.
        </p>
      </ConceptBlock>

      <Predict
        question="Django runs with DATABASE_HOST=localhost. Postgres is healthy in its own container on the same compose network, listening on 5432. What does Django get?"
        options={[
          'A connection to Postgres — localhost means this Docker host, and Postgres runs on it',
          "Connection refused — the packet loops back inside Django's own namespace, where nothing listens on 5432",
          'A timeout — the bridge drops loopback packets',
          'A connection, but only if Postgres publishes ports: "5432:5432"',
        ]}
        answer={1}
        explanation="Each namespace has its own lo. 127.0.0.1 never reaches eth0, so the packet never touches the bridge. Pick django → localhost:5432 in the 3D scene above and watch the packet turn around inside the django box."
      />

      <ConceptBlock title="The localhost trap">
        <p>
          The single most common container networking bug: inside a container,{' '}
          <code>localhost</code> is <em>that container&apos;s</em> namespace — not the host, not the
          other containers. So <code>DATABASE_HOST=localhost</code> in your Django container fails
          even though Postgres is running right there in the next container. Trace one request
          through the stack and every piece clicks:
        </p>
      </ConceptBlock>

      <SequencePlayer
        title="Browser → Django container → Postgres container (docker compose)"
        leftActor="Host / browser"
        rightActor="Compose network 172.20.0.0/16"
        autoPlayMs={1900}
        steps={[
          {
            from: 'left',
            label: 'GET localhost:8000',
            detail:
              'Your browser hits localhost:8000 on the HOST. The django service published ports: "8000:8000", so a DNAT rule matches host port 8000.',
            tone: 'accent',
          },
          {
            from: 'left',
            label: 'DNAT → 172.20.0.3:8000',
            detail:
              "The kernel rewrites the destination to the django container's private IP and delivers it across the bridge and down the veth pair into the container's namespace, where gunicorn is bound to 0.0.0.0:8000. (Bound to 127.0.0.1 it would be unreachable — the DNATed packet arrives on eth0, not loopback.)",
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'Django: resolve "postgres"',
            detail:
              "The view needs the database. DATABASE_HOST=postgres, so the container asks Docker's embedded DNS at 127.0.0.11 — which answers with the postgres container's current IP, 172.20.0.4.",
            tone: 'accent',
          },
          {
            from: 'right',
            label: 'TCP → 172.20.0.4:5432',
            detail:
              'Container-to-container across the bridge: direct, no NAT, no published ports needed. Ports only need publishing for traffic entering from OUTSIDE the Docker network — this is why postgres works without ports: in compose.',
          },
          {
            from: 'right',
            label: 'DATABASE_HOST=localhost ✗',
            detail:
              'The classic failure, for contrast: localhost inside the django container loops back into django\'s OWN namespace, where nothing listens on 5432 → "connection refused". Fellow containers are reached by service name; the host itself via host.docker.internal.',
            tone: 'warn',
          },
          {
            from: 'left',
            label: '200 OK back out',
            detail:
              "The response retraces the path — veth, bridge, reverse NAT — to your browser. Namespaces, a bridge, NAT, and a tiny DNS server: nothing you haven't already learned.",
            tone: 'accent',
          },
        ]}
      />

      <ConceptBlock title="Across machines: overlay networks">
        <p>
          Bridges only span one host. When containers on different machines must talk as if on one
          network, an <strong>overlay network</strong> encapsulates their traffic: each
          container-to-container packet is wrapped inside a UDP packet (<strong>VXLAN</strong>)
          addressed host-to-host, carried over the real network, and unwrapped on arrival — a
          virtual layer-2 network tunneled over layer 3, the same encapsulation idea as the OSI
          lesson, applied once more. Docker Swarm and most Kubernetes CNI plugins (Flannel, Calico,
          Cilium) are implementations of this idea, differing in encapsulation and routing strategy.
        </p>
      </ConceptBlock>

      <ConceptBlock title="Kubernetes: the same ideas with stricter rules">
        <p>
          Kubernetes bakes the model into requirements. Every <strong>pod gets its own IP</strong>,
          and any pod can reach any pod directly — no NAT inside the cluster, no published ports;
          the CNI plugin makes it true across all nodes. Since pods are ephemeral, a{' '}
          <strong>Service</strong> provides the stable front: a fixed virtual IP + DNS name (
          <code>postgres.default.svc.cluster.local</code>) that load-balances across the pods
          matching its selector — kube-proxy programs the NAT/routing rules that make the virtual IP
          work on every node. It&apos;s the load-balancing lesson, rebuilt from NAT rules. Traffic
          from outside enters through an <strong>Ingress</strong> — an L7 reverse proxy routing by
          host/path, exactly like the Nginx you already know. A <strong>service mesh</strong>{' '}
          (Istio, Linkerd) goes one step further: a sidecar proxy in every pod intercepts all
          traffic to add mTLS, retries and per-request metrics — TLS and L7 concepts, pushed into
          the platform.
        </p>
      </ConceptBlock>

      <CompareTable
        caption="Who do I dial? (from inside a container)"
        columns={['Target', 'Address to use', 'Why']}
        rows={[
          [
            'Another compose service',
            'Service name (postgres:5432)',
            'Embedded DNS on the shared user-defined network',
          ],
          [
            'The host machine',
            'host.docker.internal',
            "localhost is the container's own namespace — this special name maps to the host",
          ],
          [
            'A container on another network',
            'Attach both to a common network first',
            'Bridges are isolated; DNS and routing only span one network',
          ],
          [
            "A pod's workload in Kubernetes",
            'Service DNS (svc.namespace.svc.cluster.local)',
            'Pod IPs are ephemeral; the Service VIP is the stable, load-balanced front',
          ],
        ]}
      />

      <KeyTakeaways
        points={[
          'A container = a network namespace: its own interfaces, ports and localhost, connected by a veth pair to a bridge (a virtual switch) on the host.',
          "Same-network containers talk directly via private IPs; the internet is reached via NAT; -p host:container is a DNAT rule. It's a home router built inside your machine.",
          'Docker\'s embedded DNS resolves service names to container IPs on user-defined networks — that\'s why compose services reach each other by name, and why "wrong network" breaks resolution.',
          'localhost inside a container is the container. Use service names for siblings, host.docker.internal for the host, and bind servers to 0.0.0.0.',
          'Overlays (VXLAN) stretch the network across hosts; Kubernetes adds pod-per-IP, Services as stable load-balanced VIPs, and Ingress as the L7 front door.',
        ]}
      />

      <Quiz
        questions={[
          {
            question:
              'Django in compose fails with "connection refused" to the database; DATABASE_HOST=localhost. Postgres is running fine in its own service. What\'s wrong?',
            options: [
              'Postgres needs ports: published before other containers can reach it',
              'localhost resolves inside Django\'s own network namespace, where nothing listens on 5432 — it should dial the service name "postgres"',
              'The Postgres container crashed silently',
            ],
            answer: 1,
            explanation:
              "Each container has a private loopback. Sibling services are reached by their compose service name via Docker's embedded DNS. Publishing ports is only needed for traffic from outside the Docker network.",
          },
          {
            question:
              'Your app container runs fine, docker ps shows 0.0.0.0:8000->8000, but curl localhost:8000 from the host returns an empty reply — inside the container, curl localhost:8000 works. The server is bound to 127.0.0.1. Why does that break it?',
            options: [
              "The DNAT'd packet arrives on the container's eth0, but a server bound to 127.0.0.1 only accepts loopback connections — it must bind 0.0.0.0",
              'Port 8000 is reserved on the host',
              "The container's firewall blocks external traffic by default",
            ],
            answer: 0,
            explanation:
              'Published-port traffic enters through the veth/eth0 interface, not loopback. Binding to 0.0.0.0 (all interfaces) is why Dockerfiles run servers with --host 0.0.0.0.',
          },
          {
            question:
              "Two containers started with plain docker run can't resolve each other's names, yet compose services always can. What does compose do differently?",
            options: [
              'Compose edits /etc/hosts on the host machine',
              'Compose creates a user-defined network for the project and attaches all services to it — name resolution via embedded DNS only works there, not on the default bridge',
              'Compose runs its own public DNS server on port 53',
            ],
            answer: 1,
            explanation:
              "The legacy default bridge has no name-based discovery. User-defined networks get Docker's embedded DNS (127.0.0.11) mapping service/container names to current IPs — compose gives you one per project for free.",
          },
          {
            question:
              'A container needs to call a dev API server running directly on your Mac (outside Docker). Which address works?',
            options: [
              "localhost:3000 — containers share the host's loopback",
              'host.docker.internal:3000 — a special DNS name that resolves to the host from inside containers',
              "127.0.0.11:3000 — Docker's gateway to the host",
            ],
            answer: 1,
            explanation:
              "localhost is the container's own namespace, and 127.0.0.11 is the embedded DNS resolver, not a gateway. host.docker.internal exists precisely for the container-to-host case.",
          },
          {
            question:
              'In Kubernetes, your Django pods connect to "postgres.default.svc.cluster.local" rather than a pod\'s IP. What does the Service layer actually provide?',
            options: [
              'A stable virtual IP + DNS name that load-balances across matching pods, because pod IPs change every reschedule',
              'A faster network path that bypasses the CNI plugin',
              'Automatic TLS between the pods',
            ],
            answer: 0,
            explanation:
              "Pods are ephemeral — their IPs die with them. The Service is the stable front: kube-proxy programs NAT rules on every node so the virtual IP spreads connections across current healthy pods. It's a load balancer built from the NAT machinery.",
          },
          {
            question:
              "Containers on host A and host B communicate over an overlay network using their 10.x container IPs, which the physical network between the hosts can't route. How do the packets actually cross?",
            options: [
              'The hosts broadcast ARP requests across the physical network until the container answers',
              'Each container packet is encapsulated (VXLAN) inside a UDP packet addressed host-to-host, then unwrapped on the far side',
              'The overlay rewrites container IPs to public IPs with NAT at each hop',
            ],
            answer: 1,
            explanation:
              "Overlay = tunnel: wrap the virtual network's frames inside routable host-to-host UDP, unwrap on arrival. The containers believe they share one flat network. Same encapsulation principle as the OSI lesson, one layer deeper.",
          },
        ]}
      />

      <LessonPager />
    </article>
  );
}
