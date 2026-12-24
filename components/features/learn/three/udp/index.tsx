'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const UdpVsTcp3D = lazyScene(() => import('@/components/features/learn/three/udp/canvas'), {
  title: 'One voice call, two transports',
  caption:
    'The same 20 ms audio frames cross the same lossy network twice. Press “Drop next packet”: UDP plays a short red glitch and carries on at 80 ms delay; TCP freezes (amber), queues every newer frame behind the missing one (violet) until the retransmit arrives, then plays everything late — and stays late. Turn on 3% loss and watch the TCP delay ratchet up.',
  height: 360,
});
