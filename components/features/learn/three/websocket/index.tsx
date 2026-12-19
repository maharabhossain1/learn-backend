'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const WebSocketScaling3D = lazyScene(
  () => import('@/components/features/learn/three/websocket/canvas'),
  {
    title: 'WebSockets across two servers, in 3D',
    caption:
      'Every line is a socket that stays open — each client is pinned to one server. Send a message with Redis off and see who misses it; turn pub/sub on and send again. Then restart server B and watch where its clients land, and how many sockets B has once it is back.',
    height: 420,
  },
);
