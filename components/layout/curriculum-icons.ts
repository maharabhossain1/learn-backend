import { Database, Layers, type LucideIcon, Network, ShieldAlert, ShieldCheck } from 'lucide-react';

export const trackIcons: Record<string, LucideIcon> = {
  networking: Network,
  'network-security': ShieldCheck,
  databases: Database,
  'backend-thinking': ShieldAlert,
};

export const fallbackTrackIcon: LucideIcon = Layers;
