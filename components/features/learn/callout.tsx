import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

type CalloutVariant = 'concept' | 'pattern' | 'watch-out' | 'pitfall';

const VARIANT_CLASSES: Record<CalloutVariant, string> = {
  concept: 'border-banner-info-border bg-banner-info-bg text-banner-info-fg',
  pattern: 'border-banner-success-border bg-banner-success-bg text-banner-success-fg',
  'watch-out': 'border-banner-warning-border bg-banner-warning-bg text-banner-warning-fg',
  pitfall: 'border-banner-danger-border bg-banner-danger-bg text-banner-danger-fg',
};

const VARIANT_LABELS: Record<CalloutVariant, string> = {
  concept: 'Concept',
  pattern: 'Pattern',
  'watch-out': 'Watch out',
  pitfall: 'Pitfall',
};

interface CalloutProps {
  /** Same color for every callout of this variant, everywhere in the lesson library —
   * the color becomes a learned signal ("amber = edge case") independent of the page. */
  variant: CalloutVariant;
  /** Distinct per callout within a variant — the icon is the memorable visual anchor
   * for *this specific* concept (e.g. a trophy for "top-N per group"). */
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
  className?: string;
}

export function Callout({ variant, icon: Icon, title, children, className }: CalloutProps) {
  return (
    <div
      className={cn(
        'space-y-2 rounded-r-md border-l-2 px-4 py-3',
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0" aria-hidden />
        <span className="font-mono text-[11px] font-semibold tracking-wide uppercase opacity-70">
          {VARIANT_LABELS[variant]}
        </span>
        <span className="font-semibold">{title}</span>
      </div>
      <div className="text-[15px] leading-relaxed [&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-accent [&_strong]:text-foreground">
        {children}
      </div>
    </div>
  );
}
