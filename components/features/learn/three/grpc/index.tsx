'use client';

import { lazyScene } from '@/components/features/learn/three/scene-frame';

export const GrpcLoadBalancing3D = lazyScene(
  () => import('@/components/features/learn/three/grpc/canvas'),
  {
    title: 'The gRPC load-balancing trap',
    caption:
      'Each blue line is one HTTP/2 connection; each glowing cube is one RPC (one HTTP/2 stream). Send traffic through the L4 balancer, then scale to 6 pods and send again — then switch to the L7 proxy or client-side balancing and compare the bars. An L4 balancer does spread connections, so many clients look fine; one long-lived client channel is where it bites.',
    height: 420,
  },
);
