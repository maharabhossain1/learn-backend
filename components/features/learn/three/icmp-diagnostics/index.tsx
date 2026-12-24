'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const Traceroute3D = lazyScene(
  () => import('@/components/features/learn/three/icmp-diagnostics/canvas'),
  {
    title: 'traceroute & path MTU, hop by hop',
    caption:
      'Blue probes go out, cyan ICMP messages come back. Each router subtracts 1 from TTL; whichever one hits 0 discards the probe and reports from its own address. Make hop 3 silent and see * * * appear even though later hops answer. Then switch to path MTU and block all ICMP. Simplified: real traceroute sends three probes per TTL and goes up to 30 hops, and ICMP replies can come back by a different path.',
    height: 400,
  },
);
