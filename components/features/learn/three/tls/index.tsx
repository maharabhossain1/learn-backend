'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const TlsKeyExchange3D = lazyScene(
  () => import('@/components/features/learn/three/tls/canvas'),
  {
    title: 'Key exchange as paint mixing',
    caption:
      'Step through the exchange. Only the mixed shares ever cross the wire, so Eve copies both — yet her best mix comes out a different colour from the secret both ends arrive at. Change the client’s secret colour and every downstream colour changes, but the two ends still match. Paint is the classic analogy for Diffie-Hellman; real TLS 1.3 does the same with elliptic-curve math (ECDHE).',
    height: 440,
  },
);
