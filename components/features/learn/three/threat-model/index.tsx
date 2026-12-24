'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const ThreatModel3D = lazyScene(
  () => import('@/components/features/learn/three/threat-model/canvas'),
  {
    title: 'A backend, its trust zones, and its threats',
    caption:
      'Step through S-T-R-I-D-E and watch which components and flows light up for each. Then breach the app server on the flat network, flip to Segmented and breach it again. Finally breach CI and notice that segmentation changes nothing.',
    height: 470,
  },
);
