'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const CdnEdge3D = lazyScene(
  () => import('@/components/features/learn/three/cdn-edge/canvas'),
  {
    title: 'Edge caches on a globe',
    caption:
      'Click a user to send GET /logo.png. Anycast lands them on the nearest PoP; a miss pays the long orange trip to origin, a hit stays on the short cyan hop. Then deploy v2 without purging and watch warm PoPs keep serving v1 until the TTL runs out. Latencies are the light-in-fiber floor (distance ÷ 100 km per ms round trip); real numbers add routing and handshakes.',
    height: 420,
  },
);
