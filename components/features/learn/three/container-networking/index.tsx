'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const ContainerNetwork3D = lazyScene(
  () => import('@/components/features/learn/three/container-networking/canvas'),
  {
    title: 'Inside one Docker host',
    caption:
      'Two containers are two network namespaces, each wired by a veth pair to the bridge; the host’s iptables nat table sits between the bridge and the real NIC. Pick a path and press Send — watch the header above the packet: it only changes when the packet passes through iptables. Then flip gunicorn to 127.0.0.1 and replay the LAN request.',
    height: 420,
  },
);
