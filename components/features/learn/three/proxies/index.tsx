'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const Proxies3D = lazyScene(
  () => import('@/components/features/learn/three/proxies/canvas'),
  {
    title: 'Forward vs reverse proxy, in 3D',
    caption:
      'Turn each proxy on or off and send a request: every box lists what it can see once the request reaches it. A forward proxy sits on the client’s side and hides the client; a reverse proxy sits on yours and hides the backends. Then let the client fake X-Forwarded-For and see which entry you can actually trust.',
    height: 440,
  },
);
