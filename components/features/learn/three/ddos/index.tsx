'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const DdosFlood3D = lazyScene(() => import('@/components/features/learn/three/ddos/canvas'), {
  title: 'DDoS in 3D',
  caption:
    'Pick an attack and watch which meter next to your origin fills: the uplink, the SYN backlog or the app workers. Each class exhausts a different resource. Then switch defences on one at a time and see which traffic each one absorbs — and which still gets through. In reflection mode, compare the size of the spoofed queries with the answers that land on you.',
  height: 420,
});
