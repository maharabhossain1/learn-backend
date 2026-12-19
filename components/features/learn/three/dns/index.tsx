'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const DnsResolution3D = lazyScene(
  () => import('@/components/features/learn/three/dns/canvas'),
  {
    title: 'DNS resolution and caching in 3D',
    caption:
      'Look up once to watch the resolver walk the tree, then again for a cache hit. Now change the A record and look up again: the resolver keeps answering with the old IP until its TTL bar drains. Try lowering the TTL first — and notice it only helps after the copy already cached expires.',
    height: 440,
  },
);
