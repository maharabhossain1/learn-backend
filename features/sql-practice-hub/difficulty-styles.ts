import type { Difficulty } from '@/features/sql-practice-hub/types';

/** Traffic-light scale shared across the question list, filters, and detail badge. */
export const DIFFICULTY_BADGE_CLASS: Record<Difficulty, string> = {
  basic: 'border-success/30 bg-success/10 text-success',
  intermediate: 'border-warning/30 bg-warning/10 text-warning',
  advanced: 'border-danger/30 bg-danger/10 text-danger',
};

/** Same scale as a plain dot + text, for dense meta lines (question cards, detail header). */
export const DIFFICULTY_DOT_CLASS: Record<Difficulty, string> = {
  basic: 'bg-success',
  intermediate: 'bg-warning',
  advanced: 'bg-danger',
};

export const DIFFICULTY_TEXT_CLASS: Record<Difficulty, string> = {
  basic: 'text-success',
  intermediate: 'text-warning',
  advanced: 'text-danger',
};
