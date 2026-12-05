import 'server-only';

import { auth } from './auth';
import type {
  Attempt,
  Domain,
  DomainSchema,
  Language,
  Paginated,
  Progress,
  QuestionDetail,
  QuestionFilters,
  QuestionListItem,
  RoadmapDomain,
  SandboxRunResult,
  SandboxSubmitResult,
  Topic,
  User,
} from './types';

import { env } from '@/config/env';

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public body: unknown,
  ) {
    super(`SQL Practice Hub API error ${status}`);
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const session = await auth();
  if (!session?.user.token) {
    throw new ApiRequestError(403, { detail: 'Authentication credentials were not provided.' });
  }

  const res = await fetch(`${env.SQL_PRACTICE_HUB_API_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Token ${session.user.token}`,
      'Content-Type': 'application/json',
      ...init?.headers,
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiRequestError(res.status, body);
  }

  return res.json() as Promise<T>;
}

export async function getMe(): Promise<User> {
  return apiFetch<User>('/users/me/');
}

export async function getDomains(): Promise<Paginated<Domain>> {
  return apiFetch<Paginated<Domain>>('/domains/');
}

export async function getDomainSchema(slug: string): Promise<DomainSchema> {
  return apiFetch<DomainSchema>(`/domains/${slug}/schema/`);
}

export async function getTopics(): Promise<Paginated<Topic>> {
  return apiFetch<Paginated<Topic>>('/topics/');
}

export async function getQuestions(
  filters: QuestionFilters = {},
): Promise<Paginated<QuestionListItem>> {
  const params = new URLSearchParams();
  if (filters.domain) params.set('domain', filters.domain);
  if (filters.difficulty) params.set('difficulty', filters.difficulty);
  if (filters.topic) params.set('topic', filters.topic);
  if (filters.language) params.set('language', filters.language);
  if (filters.q) params.set('q', filters.q);
  if (filters.page) params.set('page', String(filters.page));

  const query = params.toString();
  return apiFetch<Paginated<QuestionListItem>>(`/questions/${query ? `?${query}` : ''}`);
}

export async function getQuestion(slug: string): Promise<QuestionDetail> {
  return apiFetch<QuestionDetail>(`/questions/${slug}/`);
}

export async function runSandbox(
  questionId: number,
  language: Language,
  sql: string,
): Promise<SandboxRunResult> {
  return apiFetch<SandboxRunResult>('/sandbox/run/', {
    method: 'POST',
    body: JSON.stringify({ question_id: questionId, language, sql }),
  });
}

export async function submitSandbox(
  questionId: number,
  language: Language,
  sql: string,
): Promise<SandboxSubmitResult> {
  return apiFetch<SandboxSubmitResult>('/sandbox/submit/', {
    method: 'POST',
    body: JSON.stringify({ question_id: questionId, language, sql }),
  });
}

export async function getProgress(): Promise<Progress> {
  return apiFetch<Progress>('/progress/');
}

export async function getAttempts(questionSlug?: string): Promise<Paginated<Attempt>> {
  const query = questionSlug ? `?question=${encodeURIComponent(questionSlug)}` : '';
  return apiFetch<Paginated<Attempt>>(`/progress/attempts/${query}`);
}

export async function getRoadmap(): Promise<RoadmapDomain[]> {
  return apiFetch<RoadmapDomain[]>('/progress/roadmap/');
}
