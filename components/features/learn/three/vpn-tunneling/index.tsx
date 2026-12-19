'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const VpnEncapsulation3D = lazyScene(
  () => import('@/components/features/learn/three/vpn-tunneling/canvas'),
  {
    title: 'A packet inside a packet',
    caption:
      'The amber shell is the outer WireGuard packet; the cube inside is your original packet. Send to the corporate database with No VPN, then Split tunnel, and read the label above the packet as it passes the hotel Wi-Fi. Then switch to github.com and compare split vs full: the route table on the laptop decides whether the packet ever enters the tube.',
    height: 420,
  },
);
