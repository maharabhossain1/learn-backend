import { Terminal } from 'lucide-react';

import { LoginForm } from '@/features/sql-practice-hub/components/login-form';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const { callbackUrl } = await searchParams;

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <div className="mb-8 flex items-center gap-2.5">
        <Terminal className="size-5 text-accent" aria-hidden />
        <span className="font-mono text-sm font-semibold tracking-tight">SQL Practice Hub</span>
      </div>
      <LoginForm callbackUrl={callbackUrl ?? '/practice'} />
    </main>
  );
}
