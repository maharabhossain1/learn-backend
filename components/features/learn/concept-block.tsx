import { slugify } from '@/lib/search/types';

export function ConceptBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    // id lets search results deep-link to this block; scroll-mt clears the mobile sticky nav
    <section id={slugify(title)} className="mt-12 scroll-mt-28 [&:target>h2]:text-accent">
      <h2 className="mb-4 text-xl font-semibold tracking-tight">{title}</h2>
      <div className="space-y-4 text-[15px] leading-relaxed text-secondary-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-accent [&_strong]:text-foreground">
        {children}
      </div>
    </section>
  );
}
