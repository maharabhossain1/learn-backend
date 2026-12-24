import type { Metadata } from 'next';

import { MemoryMap } from '@/components/features/map/memory-map';

export const metadata: Metadata = {
  title: 'Memory map',
  description: 'Every lesson as a star: bright while you remember it, fading as you forget.',
};

export default function MapPage() {
  return <MemoryMap />;
}
