import { Database, Layers, type LucideIcon, Network, ShieldAlert } from 'lucide-react';

export const trackIcons: Record<string, LucideIcon> = {
  networking: Network,
  databases: Database,
  'backend-thinking': ShieldAlert,
};

export const fallbackTrackIcon: LucideIcon = Layers;
