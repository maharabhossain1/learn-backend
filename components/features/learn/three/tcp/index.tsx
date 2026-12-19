'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const TcpReliability3D = lazyScene(
  () => import('@/components/features/learn/three/tcp/canvas'),
  {
    title: 'Sliding window, loss & retransmit',
    caption:
      'Top rows are the two byte streams: the blue frame is the sender’s window (at most 4 un-ACKed segments in flight). Lose 1500 and watch the receiver hold later segments (amber) while repeating ACK 1500 — three duplicates trigger a fast retransmit. Then lose the last segment: with nothing after it there are no duplicate ACKs, so only the slower timeout can save it.',
    height: 380,
  },
);
