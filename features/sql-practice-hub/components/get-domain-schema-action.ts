'use server';

import { getDomainSchema } from '@/features/sql-practice-hub/api-client';
import type { DomainSchema } from '@/features/sql-practice-hub/types';

export async function getDomainSchemaAction(slug: string): Promise<DomainSchema> {
  return getDomainSchema(slug);
}
