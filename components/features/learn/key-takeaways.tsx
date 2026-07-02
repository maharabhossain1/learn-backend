import { CheckCircle2 } from 'lucide-react';

export function KeyTakeaways({ points }: { points: string[] }) {
  return (
    <section className="mt-14 rounded-xl border border-accent/30 bg-accent/5 p-6">
      <h2 className="mb-4 font-mono text-sm font-semibold tracking-widest text-accent uppercase">
        Key takeaways
      </h2>
      <ul className="space-y-3">
        {points.map(point => (
          <li key={point} className="flex gap-3 text-sm leading-relaxed">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
