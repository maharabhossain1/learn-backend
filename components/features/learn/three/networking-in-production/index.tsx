'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const ProductionRequest3D = lazyScene(
  () => import('@/components/features/learn/three/networking-in-production/canvas'),
  {
    title: 'One request, four clocks',
    caption:
      'Each ring is a timeout owned by a different layer. Pick a failure, guess which ring will turn red, then send the request and see where it stalls and what the user actually gets back. The numbers are typical defaults, not universal ones: check your own ALB, server and client settings.',
    height: 440,
  },
);
