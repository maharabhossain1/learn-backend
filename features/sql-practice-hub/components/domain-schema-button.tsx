'use client';

import { Network } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { SchemaErdDialog } from '@/features/sql-practice-hub/components/schema-erd-dialog';

interface DomainSchemaButtonProps {
  domainSlug: string;
  domainName: string;
}

export function DomainSchemaButton({ domainSlug, domainName }: DomainSchemaButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={`View ${domainName} schema diagram`}
      >
        <Network />
        View schema
      </Button>
      <SchemaErdDialog slug={open ? domainSlug : null} open={open} onOpenChange={setOpen} />
    </>
  );
}
