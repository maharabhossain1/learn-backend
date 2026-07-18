'use client';

import { Database, Network } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { SchemaErdDialog } from '@/features/sql-practice-hub/components/schema-erd-dialog';
import type { Domain } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

interface DomainBrowserProps {
  domains: Domain[];
}

export function DomainBrowser({ domains }: DomainBrowserProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeDomain = searchParams.get('domain');

  const [schemaSlug, setSchemaSlug] = useState<string | null>(null);

  function toggleDomain(slug: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (activeDomain === slug) {
      params.delete('domain');
    } else {
      params.set('domain', slug);
    }
    params.delete('page');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 font-mono text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Domains
      </span>
      {domains.map(domain => {
        const isActive = activeDomain === domain.slug;
        return (
          <div
            key={domain.slug}
            className={cn(
              'flex items-stretch overflow-hidden rounded-full border text-sm transition-colors',
              isActive
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border text-muted-foreground',
            )}
          >
            <button
              type="button"
              onClick={() => toggleDomain(domain.slug)}
              aria-pressed={isActive}
              title={`Filter by ${domain.name}`}
              className={cn(
                'flex min-w-0 items-center gap-1.5 py-1 pr-2.5 pl-3 transition-colors',
                !isActive && 'hover:bg-muted/50 hover:text-foreground',
              )}
            >
              <Database className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{domain.name}</span>
            </button>
            <button
              type="button"
              onClick={() => setSchemaSlug(domain.slug)}
              title={`View ${domain.name} schema diagram`}
              aria-label={`View ${domain.name} schema diagram`}
              className={cn(
                'flex shrink-0 items-center border-l px-2.5 transition-colors hover:bg-accent/15 hover:text-accent',
                isActive ? 'border-accent/30' : 'border-border',
              )}
            >
              <Network className="size-3.5" aria-hidden />
            </button>
          </div>
        );
      })}

      <SchemaErdDialog
        slug={schemaSlug}
        open={schemaSlug !== null}
        onOpenChange={open => {
          if (!open) {
            setSchemaSlug(null);
          }
        }}
      />
    </div>
  );
}
