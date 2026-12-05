import { NextResponse } from 'next/server';

import { buildSearchDocs } from '@/lib/search/extract';

// Generated once at build time and served as a static JSON file;
// in dev it is rebuilt per request, so new lesson content is searchable immediately.
export const dynamic = 'force-static';

export async function GET() {
  return NextResponse.json(await buildSearchDocs());
}
