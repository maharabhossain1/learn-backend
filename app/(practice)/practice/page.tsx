import { getAttempts, getProgress, getRoadmap } from '@/features/sql-practice-hub/api-client';
import { ProgressPanel } from '@/features/sql-practice-hub/components/progress-panel';
import { DomainRoadmapCard } from '@/features/sql-practice-hub/components/roadmap/domain-roadmap-card';

export default async function PracticePage() {
  const [roadmap, progress, attemptsRes] = await Promise.all([
    getRoadmap(),
    getProgress(),
    getAttempts(),
  ]);

  const solvedPercent =
    progress.total > 0 ? Math.round((progress.solved / progress.total) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center gap-4">
          <div
            className="relative size-14 shrink-0 rounded-full"
            style={{
              background: `conic-gradient(var(--accent) ${solvedPercent * 3.6}deg, var(--muted) 0deg)`,
            }}
            aria-hidden
          >
            <div className="absolute inset-0.75 flex items-center justify-center rounded-full bg-card">
              <span className="font-mono text-xs font-semibold text-accent">{solvedPercent}%</span>
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-semibold">Practice</h1>
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-success">{progress.solved}</span>
              {' / '}
              {progress.total} solved · Follow the path — finish a tier to unlock the next.
            </p>
          </div>
        </div>
        <ProgressPanel progress={progress} attempts={attemptsRes.results} />
      </div>

      <div className="flex flex-col gap-4">
        {roadmap.map((domain, index) => (
          <DomainRoadmapCard
            key={domain.id}
            domain={domain}
            previousDomainName={index > 0 ? roadmap[index - 1].name : null}
          />
        ))}
      </div>
    </div>
  );
}
