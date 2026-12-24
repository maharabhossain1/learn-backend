'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const TlsInterception3D = lazyScene(
  () => import('@/components/features/learn/three/tls-interception/canvas'),
  {
    title: 'Man-in-the-middle in 3D',
    caption:
      'The attacker sits on the path and presents a certificate for api.example.com. Flip the client settings and watch the connection either split into two TLS sessions (amber = the attacker reads plaintext) or die at the handshake with the exact error your code would log. Try: verify=False, then the installed root CA, then "User typed http://" with and without HSTS.',
    height: 400,
  },
);
