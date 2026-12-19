'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const HttpMultiplexing3D = lazyScene(
  () => import('@/components/features/learn/three/http/canvas'),
  {
    title: 'Head-of-line blocking in 3D',
    caption:
      'Each coloured cube is one frame of a response travelling through a single connection. Load the page in HTTP/1.1, then HTTP/2, then turn on “Drop a packet” and compare HTTP/2 with HTTP/3: watch which streams end up in the red “held” pile while the lost frame is resent. Times are simulation units, not real milliseconds.',
    height: 360,
  },
);
