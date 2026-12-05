export type Difficulty = 'basic' | 'intermediate' | 'advanced';
export type Language = 'sql' | 'orm';
export type AttemptStatus = 'run' | 'pass' | 'fail' | 'error';

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface ApiFieldError {
  [field: string]: string[];
}

export interface SandboxError {
  error_type: string;
  message: string;
}

export interface DetailError {
  detail: string;
}

export interface User {
  username: string;
  name: string;
  url: string;
}

export interface Domain {
  id: number;
  name: string;
  slug: string;
  schema_name: string;
  description: string;
  order: number;
}

export interface SchemaColumn {
  name: string;
  data_type: string;
  nullable: boolean;
}

export interface SchemaForeignKey {
  column: string;
  references_table: string;
  references_column: string;
}

export interface SchemaTable {
  name: string;
  columns: SchemaColumn[];
  foreign_keys: SchemaForeignKey[];
}

export interface DomainSchema {
  tables: SchemaTable[];
}

export interface Topic {
  id: number;
  name: string;
  slug: string;
}

export interface QuestionListItem {
  id: number;
  slug: string;
  title: string;
  domain: Domain;
  difficulty: Difficulty;
  order: number;
  available_languages: Language[];
  topics: Topic[];
  is_solved: boolean;
  is_unlocked: boolean;
}

export interface QuestionDetail extends QuestionListItem {
  prompt: string;
  hints: string[];
  require_order: boolean;
}

export interface RoadmapTier {
  difficulty: Difficulty;
  total: number;
  solved: number;
  is_unlocked: boolean;
}

export interface RoadmapDomain {
  id: number;
  slug: string;
  name: string;
  order: number;
  is_unlocked: boolean;
  total: number;
  solved: number;
  tiers: RoadmapTier[];
}

export interface SandboxRequest {
  question_id: number;
  language: Language;
  sql: string;
}

export interface SandboxRunResult {
  columns: string[];
  rows: unknown[][];
  duration_ms: number;
}

export interface SandboxSubmitResult {
  status: AttemptStatus;
  expected_row_count: number;
  actual_row_count: number;
  expected_columns: string[];
  missing_rows: unknown[][];
  unexpected_rows: unknown[][];
  order_mismatch: boolean;
}

export interface TopicProgress {
  name: string;
  solved: number;
  total: number;
}

export interface Progress {
  solved: number;
  attempted: number;
  total: number;
  streak: number;
  topics: Record<string, TopicProgress>;
}

export interface Attempt {
  id: number;
  question: QuestionListItem;
  submitted_sql: string;
  status: AttemptStatus;
  duration_ms: number;
  created_at: string;
}

export interface QuestionFilters {
  domain?: string;
  difficulty?: Difficulty;
  topic?: string;
  language?: Language;
  q?: string;
  page?: number;
}
