'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const DebugPath3D = lazyScene(
  () => import('@/components/features/learn/three/network-debugging/canvas'),
  {
    title: 'Where did it break?',
    caption:
      'Pick a symptom and guess first: which box and which layer will turn red? The packet replays the request up to the point of failure, the ladder on the right shows which checks passed, and the panel shows the exact output you would see. Simplified: one server, nginx and the app on the same host, and one cause per symptom — real incidents can have others (listed in the table below).',
    height: 470,
  },
);
