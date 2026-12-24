'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const Layer2Attacks3D = lazyScene(
  () => import('@/components/features/learn/three/layer2-attacks/canvas'),
  {
    title: 'ARP spoofing and MAC flooding, in 3D',
    caption:
      'Send traffic from the victim and watch the switch deliver it to one port. Then forge an ARP reply and send again: the victim’s cache flips and its traffic detours through the attacker. Reset and try a MAC flood — the wall of slots behind the switch fills and frames start going everywhere. Finally switch on Dynamic ARP Inspection and port security and repeat both attacks.',
    height: 470,
  },
);
