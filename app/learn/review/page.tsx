import type { Metadata } from 'next';

import { LessonHeader } from '@/components/features/learn/lesson-header';
import { ReviewSession } from '@/components/features/review/review-session';

export const metadata: Metadata = {
  title: 'Review',
  description:
    'Spaced retrieval practice across every lesson you have studied — scheduled to come back right before you forget.',
};

export default function ReviewPage() {
  return (
    <article>
      <LessonHeader
        section="Daily review"
        title="Pull it back out"
        intro="Rereading feels productive; recalling is what actually makes knowledge stick. Every quiz question you've answered lives here, scheduled by FSRS to resurface right before you'd forget it. Recall the answer in your own words first, then check — and the cards you nail drift further out each time."
      />
      <ReviewSession />
    </article>
  );
}
