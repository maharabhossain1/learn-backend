'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const LoadBalancer3D = lazyScene(
  () => import('@/components/features/learn/three/load-balancing/canvas'),
  {
    title: 'Load balancer in 3D',
    caption:
      'Each tower is one backend; its height is how many requests it is working on right now. Send a burst under round robin and watch the slow reports (amber) pile onto one server, then switch to least connections and send again. Kill C mid-burst: requests keep landing on it — and failing — until three health checks in a row time out.',
    height: 400,
  },
);
