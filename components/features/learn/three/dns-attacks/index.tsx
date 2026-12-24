'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const DnsPoisoning3D = lazyScene(
  () => import('@/components/features/learn/three/dns-attacks/canvas'),
  {
    title: 'Racing to poison a resolver, in 3D',
    caption:
      'Run one race for www.bank.example and watch the forged replies stream in while the real answer travels back. When it loses, the real record is cached and the button locks — that is the TTL problem. Now run Kaminsky with random names and a fixed port, then reset, turn on source-port randomisation and try again. Finally leave the port fixed but turn on DNSSEC validation.',
    height: 480,
  },
);
