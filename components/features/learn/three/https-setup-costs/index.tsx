'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const HttpsSetupRace3D = lazyScene(
  () => import('@/components/features/learn/three/https-setup-costs/canvas'),
  {
    title: 'Six ways to open HTTPS, raced',
    caption:
      'Each arch is one round trip; a lane ends when the first byte of the response arrives. Press Race, then change the RTT: the arch count never changes, only their width — handshakes cost round trips, and distance prices them. Toggle “returning visitor” to see which shortcuts need a cookie or session ticket from an earlier visit.',
    height: 380,
  },
);
