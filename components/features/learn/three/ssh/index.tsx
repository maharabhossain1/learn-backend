'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const SshJumpVsAgent3D = lazyScene(
  () => import('@/components/features/learn/three/ssh/canvas'),
  {
    title: 'ProxyJump vs agent forwarding',
    caption:
      'Same goal — reach app.internal through the bastion — two very different trust shapes. Connect in each mode and look at where session #2 starts: with -J the thin green session runs from your laptop straight through the bastion; with -A a new session starts on the bastion. Then give the attacker root on the bastion.',
    height: 400,
  },
);
