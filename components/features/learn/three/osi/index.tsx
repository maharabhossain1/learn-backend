'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const OsiEncapsulation3D = lazyScene(
  () => import('@/components/features/learn/three/osi/canvas'),
  {
    title: 'Encapsulation in 3D',
    caption:
      'Each translucent shell is one header. Watch the packet grow on the way down the sender, cross the wire as bits, and shrink back to bare data on the way up the receiver. Drag to look at it from the side — the nesting order is the whole lesson.',
    height: 420,
  },
);
