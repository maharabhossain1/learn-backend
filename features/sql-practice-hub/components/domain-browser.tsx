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
    <div className="flex flex-col gap-2">
      <span className="font-mono text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Domains
      </span>
      <div className="flex flex-col gap-1">
        {domains.map(domain => {
          const isActive = activeDomain === domain.slug;
          return (
            <div
              key={domain.slug}
              className={cn(
                'flex items-center gap-1 rounded-md border px-1.5 py-1 transition-colors',
                isActive
                  ? 'border-accent bg-accent/10 text-accent'
                  : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground',
              )}
            >
              <button
                type="button"
                onClick={() => toggleDomain(domain.slug)}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-sm px-1 py-0.5 text-left text-sm"
              >
                <Database className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{domain.name}</span>
              </button>
              <button
                type="button"
                onClick={() => setSchemaSlug(domain.slug)}
                title={`View ${domain.name} schema`}
                aria-label={`View ${domain.name} schema`}
                className="shrink-0 rounded p-1 text-muted-foreground/70 transition-colors hover:text-accent"
              >
                <Network className="size-3.5" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>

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
