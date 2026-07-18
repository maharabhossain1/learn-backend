import { lessonPath } from '@/config/curriculum';

interface LessonLink {
  section: string;
  slug: string;
  title: string;
}

const SQL_FOUNDATIONS: LessonLink = {
  section: 'databases',
  slug: 'sql-foundations',
  title: 'SQL Foundations',
};
const ADVANCED_POSTGRES: LessonLink = {
  section: 'databases',
  slug: 'advanced-postgres',
  title: 'Advanced PostgreSQL',
};
const QUERY_PERFORMANCE: LessonLink = {
  section: 'databases',
  slug: 'query-performance',
  title: 'Query Performance',
};

/**
 * Maps a question topic slug to the lesson that teaches it, so "I forgot how
 * joins work" is one click away instead of a Google search. The 20 canonical
 * topic slugs are documented in FRONTEND_API_GUIDE.md ("20 canonical topics
 * exist across all domains") — keep this list in sync with that doc, not
 * with guesses, since the API uses underscores (`group_by`, not `group-by`).
 */
const TOPIC_LESSON_MAP: Record<string, LessonLink> = {
  joins: SQL_FOUNDATIONS,
  aggregation: SQL_FOUNDATIONS,
  group_by: SQL_FOUNDATIONS,
  having: SQL_FOUNDATIONS,
  subqueries: SQL_FOUNDATIONS,
  correlated_subquery: SQL_FOUNDATIONS,
  self_join: SQL_FOUNDATIONS,
  case_when: SQL_FOUNDATIONS,
  null_handling: SQL_FOUNDATIONS,
  set_operations: SQL_FOUNDATIONS,
  string_functions: SQL_FOUNDATIONS,
  cte: ADVANCED_POSTGRES,
  window_functions: ADVANCED_POSTGRES,
  ranking: ADVANCED_POSTGRES,
  running_totals: ADVANCED_POSTGRES,
  date_time: ADVANCED_POSTGRES,
  cohort_analysis: ADVANCED_POSTGRES,
  funnel_analysis: ADVANCED_POSTGRES,
  pivoting: ADVANCED_POSTGRES,
  deduplication: QUERY_PERFORMANCE,
};

export interface RelatedLesson {
  href: string;
  title: string;
}

export function getRelatedLessons(topicSlugs: string[]): RelatedLesson[] {
  const seen = new Set<string>();
  const results: RelatedLesson[] = [];
  for (const slug of topicSlugs) {
    const lesson = TOPIC_LESSON_MAP[slug];
    if (!lesson || seen.has(lesson.slug)) continue;
    seen.add(lesson.slug);
    results.push({ href: lessonPath(lesson.section, lesson.slug), title: lesson.title });
  }
  return results;
}
