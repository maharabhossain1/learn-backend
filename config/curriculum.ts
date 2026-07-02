export type Lesson = {
  slug: string;
  title: string;
  description: string;
  ready: boolean;
};

export type Section = {
  slug: string;
  title: string;
  lessons: Lesson[];
};

export const curriculum: Section[] = [
  {
    slug: 'networking',
    title: 'Networking',
    lessons: [
      {
        slug: 'osi-model',
        title: 'The OSI Model',
        description: 'The 7-layer map of how data moves — with live encapsulation.',
        ready: true,
      },
      {
        slug: 'ip-addressing',
        title: 'IP & Addressing',
        description: 'IPv4 addresses, binary octets, subnets and CIDR — interactively.',
        ready: true,
      },
      {
        slug: 'tcp',
        title: 'TCP',
        description: 'Handshakes, reliability, ordering — watch every packet.',
        ready: true,
      },
      {
        slug: 'udp',
        title: 'UDP',
        description: 'Fire-and-forget datagrams, and why Discord and games love them.',
        ready: true,
      },
      {
        slug: 'tls',
        title: 'TLS',
        description: 'How HTTPS earns the lock icon — the TLS 1.3 handshake, animated.',
        ready: true,
      },
      {
        slug: 'dns',
        title: 'DNS',
        description: 'The internet phonebook: resolvers, root servers, caching.',
        ready: true,
      },
      {
        slug: 'http',
        title: 'HTTP/1.1 → HTTP/3',
        description: 'The protocol backends speak, and how it evolved.',
        ready: true,
      },
      {
        slug: 'nat-firewalls',
        title: 'NAT & Firewalls',
        description: 'Private networks, port forwarding, connection tracking.',
        ready: true,
      },
      {
        slug: 'load-balancing',
        title: 'Load Balancing',
        description: 'L4 vs L7, algorithms, health checks, real-world topologies.',
        ready: true,
      },
      {
        slug: 'container-networking',
        title: 'Container Networking',
        description: 'Bridges, overlays, service meshes — how containers talk.',
        ready: true,
      },
    ],
  },
];

export function lessonPath(sectionSlug: string, lessonSlug: string): string {
  return `/learn/${sectionSlug}/${lessonSlug}`;
}

export function flatLessons(): Array<Lesson & { section: string }> {
  return curriculum.flatMap(s => s.lessons.map(l => ({ ...l, section: s.slug })));
}
