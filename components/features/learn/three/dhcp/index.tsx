'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const DhcpLan3D = lazyScene(() => import('@/components/features/learn/three/dhcp/canvas'), {
  title: 'DORA on a shared LAN, in 3D',
  caption:
    'Run DORA and watch the two broadcasts flood every port. Then switch on the rogue server and run it again, then add DHCP snooping. Try the starvation attack with and without snooping, and take the real server down to see APIPA. Simplified: one VLAN, one client, and the rogue always answers first — in reality it is a race it usually wins.',
  height: 470,
});
