'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const SubnetBlocks3D = lazyScene(
  () => import('@/components/features/learn/three/ip-addressing/canvas'),
  {
    title: 'Subnets as blocks',
    caption:
      '1,024 cubes = every address in 10.0.0.0/22. Press “split” to borrow one more host bit: every block halves, the count of blocks doubles, and each block still loses its first (network) and last (broadcast) cube — the red ones. Click any cube to see which subnet it lands in.',
    height: 440,
  },
);
