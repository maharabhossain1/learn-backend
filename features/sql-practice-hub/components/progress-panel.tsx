'use client';

import { TrendingUp } from 'lucide-react';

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
  pass: 'border-accent/40 bg-accent/15 text-accent',
  fail: 'border-destructive/40 bg-destructive/15 text-destructive',
  error: 'border-yellow-500/40 bg-yellow-500/15 text-yellow-500',
  run: 'border-muted-foreground/30 bg-muted text-muted-foreground',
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

        <div className="grid grid-cols-3 gap-3 rounded-md border border-border bg-card p-4">
          <div className="flex flex-col">
            <span className="text-2xl font-semibold text-accent">{progress.solved}</span>
            <span className="text-xs text-muted-foreground">Solved / {progress.total}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-2xl font-semibold">{progress.attempted}</span>
            <span className="text-xs text-muted-foreground">Attempted</span>
          </div>
          <div className="flex flex-col">
            <span className="text-2xl font-semibold">{solvedPercent}%</span>
            <span className="text-xs text-muted-foreground">Completion</span>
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
                        className="h-full rounded-full bg-accent"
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
