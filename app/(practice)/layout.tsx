import { Terminal } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { signOutAction } from '@/features/sql-practice-hub/actions';
import { auth } from '@/features/sql-practice-hub/auth';

export default async function PracticeLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();

  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between border-b border-border px-6 py-4">
        <Link href="/" className="flex items-center gap-2.5 transition-opacity hover:opacity-80">
          <Terminal className="size-5 text-accent" aria-hidden />
          <span className="font-mono text-sm font-semibold tracking-tight">SQL Practice Hub</span>
        </Link>
        <div className="flex items-center gap-4">
          {session?.user.name && (
            <span className="font-mono text-xs text-muted-foreground">{session.user.name}</span>
          )}
          <form action={signOutAction}>
            <Button type="submit" variant="ghost" size="sm">
              Sign out
            </Button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-6">{children}</main>
    </div>
  );
}
