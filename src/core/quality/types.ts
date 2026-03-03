// src/core/quality/types.ts — Phase 34 Bug Hunter type definitions

/** Bug severity levels */
export type BugSeverity = 'critical' | 'major' | 'minor' | 'cosmetic';

/** Bug category classification */
export type BugCategory =
  | 'integration'
  | 'test-gap'
  | 'spec-ambiguity'
  | 'regression'
  | 'edge-case'
  | 'estimation'
  | 'tooling'
  | 'performance';

/** Bug lifecycle statuses */
export type BugStatus = 'open' | 'investigating' | 'resolved' | 'wont-fix';

/** Bug priority levels */
export type BugPriority = 'critical' | 'high' | 'medium' | 'low';

/** Lesson category (matches PhaseLesson.category) */
export type LessonCategory = 'process' | 'technical' | 'estimation';

/** Maps all 8 BugCategory values to 3 LessonCategory values */
export const BUG_CATEGORY_TO_LESSON_CATEGORY: Record<BugCategory, LessonCategory> = {
  integration: 'technical',
  'test-gap': 'technical',
  'spec-ambiguity': 'process',
  regression: 'technical',
  'edge-case': 'technical',
  estimation: 'estimation',
  tooling: 'process',
  performance: 'technical',
};

/** Maps BugSeverity to default BugPriority */
export const SEVERITY_PRIORITY_MAP: Record<BugSeverity, BugPriority> = {
  critical: 'critical',
  major: 'high',
  minor: 'medium',
  cosmetic: 'low',
};

/** Core Bug interface — represents a single tracked bug */
export interface Bug {
  id: string;
  title: string;
  severity: BugSeverity;
  priority: BugPriority;
  category: BugCategory;
  status: BugStatus;
  source_phase: number | null;
  source_criterion: string | null;
  source_file: string | null;
  affects: string[];
  milestone: string;
  description: string;
  root_cause: string | null;
  fix_approach: string | null;
  regression_guard: string | null;
  created_at: number;
  updated_at: number;
  resolved_at: number | null;
  resolved_by_phase: number | null;
  resolved_by_commit: string | null;
}

/** Bug timeline event */
export interface BugTimelineEvent {
  id: number;
  bug_id: string;
  event: string;
  actor: string;
  created_at: number;
}

/** SQLite row shape for bugs table (affects is JSON string) */
export interface BugRow {
  id: string;
  title: string;
  severity: string;
  priority: string;
  category: string;
  status: string;
  source_phase: number | null;
  source_criterion: string | null;
  source_file: string | null;
  affects: string;
  milestone: string;
  description: string;
  root_cause: string | null;
  fix_approach: string | null;
  regression_guard: string | null;
  created_at: number;
  updated_at: number;
  resolved_at: number | null;
  resolved_by_phase: number | null;
  resolved_by_commit: string | null;
}

/** SQLite row shape for bug_timeline table */
export interface BugTimelineRow {
  id: number;
  bug_id: string;
  event: string;
  actor: string;
  created_at: number;
}

/** Aggregate bug statistics */
export interface BugStats {
  total: number;
  open: number;
  resolved: number;
  wont_fix: number;
  by_severity: Record<BugSeverity, number>;
  by_category: Record<BugCategory, number>;
  by_milestone: Record<string, { open: number; resolved: number; wont_fix: number }>;
}

/** Result of scanning a single phase */
export interface ScanResult {
  phase: number;
  slug: string;
  new_bugs: number;
  existing: number;
  resolved: number;
  skipped: number;
}

/** A single finding extracted from a VERIFICATION.md file */
export interface Finding {
  type: 'verdict' | 'criteria' | 'bom' | 'deferred' | 'user-decision' | 'gap';
  source_phase: number;
  source_criterion: string;
  severity: BugSeverity;
  category: BugCategory;
  title: string;
  description: string;
  source_file: string;
}

/** Filters for listing bugs */
export interface BugFilters {
  status?: BugStatus;
  severity?: BugSeverity;
  category?: BugCategory;
  milestone?: string;
  phase?: number;
}

/** Severity sort order (index = priority) */
export const BUG_SEVERITY_ORDER: BugSeverity[] = ['critical', 'major', 'minor', 'cosmetic'];

/** Bug ID prefix */
export const BUG_ID_PREFIX = 'BH-';

/** Bug ID zero-pad width */
export const BUG_ID_PAD_WIDTH = 3;

/** Valid severities for CLI input validation */
export const VALID_BUG_SEVERITIES = ['critical', 'major', 'minor', 'cosmetic'] as const;

/** Valid categories for CLI input validation */
export const VALID_BUG_CATEGORIES = ['integration', 'test-gap', 'spec-ambiguity', 'regression', 'edge-case', 'estimation', 'tooling', 'performance'] as const;

/** Valid statuses for CLI input validation */
export const VALID_BUG_STATUSES = ['open', 'investigating', 'resolved', 'wont-fix'] as const;
