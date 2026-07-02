import { MobileNav } from '@/components/layout/mobile-nav';
import { Sidebar } from '@/components/layout/sidebar';

export default function LearnLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <MobileNav />
      <Sidebar />
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-4xl px-6 py-12 lg:px-12">{children}</div>
      </main>
    </div>
  );
}
