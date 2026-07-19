'use client';

import { Flame, TrendingUp } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import type { Attempt, AttemptStatus, Progress } from '@/features/sql-practice-hub/types';
import { cn } from '@/lib/utils';

const MAX_ATTEMPTS_SHOWN = 10;

const STATUS_BADGE_CLASS: Record<AttemptStatus, string> = {
  pass: 'border-success/40 bg-success/15 text-success',
  fail: 'border-danger/40 bg-danger/15 text-danger',
  error: 'border-warning/40 bg-warning/15 text-warning',
  run: 'border-info/30 bg-info/10 text-info',
};

interface ProgressPanelProps {
  progress: Progress;
  attempts: Attempt[];
}

export function ProgressPanel({ progress, attempts }: ProgressPanelProps) {
  const topicEntries = Object.entries(progress.topics);
  const recentAttempts = attempts.slice(0, MAX_ATTEMPTS_SHOWN);
  const solvedPercent =
    progress.total > 0 ? Math.round((progress.solved / progress.total) * 100) : 0;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <TrendingUp />
          Progress
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Your progress</DialogTitle>
          <DialogDescription>
            Solved questions, topic mastery, and recent attempts.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-4 gap-3 rounded-md border border-border bg-card p-4">
          <div className="flex flex-col">
            <span className="text-2xl font-semibold text-success">{progress.solved}</span>
            <span className="text-xs text-muted-foreground">Solved / {progress.total}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-2xl font-semibold text-info">{progress.attempted}</span>
            <span className="text-xs text-muted-foreground">Attempted</span>
          </div>
          <div className="flex flex-col">
            <span className="text-2xl font-semibold text-accent">{solvedPercent}%</span>
            <span className="text-xs text-muted-foreground">Completion</span>
          </div>
          <div className="flex flex-col">
            <span
              className={cn(
                'flex items-center gap-1 text-2xl font-semibold',
                progress.streak > 0 ? 'text-warning' : 'text-muted-foreground',
              )}
            >
              {progress.streak > 0 && <Flame className="size-4.5" aria-hidden />}
              {progress.streak}
            </span>
            <span className="text-xs text-muted-foreground">
              Day streak{progress.streak > 0 ? '' : ' — solve one today'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">Topic mastery</h3>
          {topicEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No topic progress yet — solve a question to get started.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {topicEntries.map(([slug, topic]) => {
                const percent = topic.total > 0 ? (topic.solved / topic.total) * 100 : 0;
                return (
                  <li key={slug} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{topic.name}</span>
                      <span className="text-muted-foreground">
                        {topic.solved}/{topic.total}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-success"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <Separator />

        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">Recent attempts</h3>
          {recentAttempts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No attempts yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {recentAttempts.map(attempt => (
                <li key={attempt.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{attempt.question.title}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge
                      variant="outline"
                      className={cn('capitalize', STATUS_BADGE_CLASS[attempt.status])}
                    >
                      {attempt.status}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {new Date(attempt.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
