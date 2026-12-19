'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const NatTable3D = lazyScene(
  () => import('@/components/features/learn/three/nat-firewalls/canvas'),
  {
    title: 'The NAT table, in 3D',
    caption:
      'Send from laptop A, then from laptop B, and watch the source label get rewritten at the router while a new row stacks onto the conntrack table. Have the server reply, then let a stranger knock on :3000 with and without a port-forward. Finally go idle for 10 minutes and try the reply again.',
    height: 460,
  },
);
