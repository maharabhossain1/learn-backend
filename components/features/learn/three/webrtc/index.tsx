'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const WebRtcIce3D = lazyScene(
  () => import('@/components/features/learn/three/webrtc/canvas'),
  {
    title: 'ICE, step by step',
    caption:
      'Run ICE once with two cone NATs, then flip NAT B to symmetric and run it again. Watch which candidate pair survives the connectivity checks and where the media ends up. The steps are shown one after another for clarity; with trickle ICE, gathering, signaling and checks overlap.',
    height: 440,
  },
);
