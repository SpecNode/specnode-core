/**
 * Progress Reporter type definitions.
 * Three-layer architecture: ReportDataCollector -> ReportGenerator -> ReportRenderer
 */

import type { HealthSnapshot, HealthSnapshotRow } from '../pulse/types.js';
export type { HealthSnapshot, HealthSnapshotRow };

/** Options for report generation. */
export interface ReportOptions {
  audience: 'developer' | 'lead' | 'stakeholder';
  format: 'terminal' | 'markdown' | 'json';
  period?: string;
  since?: string;
  milestone?: string;
  compare?: [string, string];
  projectRoot: string;
}

/** Aggregated data from all sources (output of ReportDataCollector). */
export interface ReportData {
  milestoneProgress: MilestoneProgress;
  phaseStatuses: PhaseStatus[];
  healthSnapshot: HealthSnapshot | null;
  healthHistory: HealthSnapshotRow[];
  todoSummary: TodoSummary;
  attentionItems: AttentionItem[];
  milestoneComparison: MilestoneComparison | null;
  activeMilestone: string;
  activePhase: number | null;
  collectedAt: string;
  warnings: string[];
  activityPhases?: PhaseStatus[];
}

/** Milestone-level progress summary. */
export interface MilestoneProgress {
  name: string;
  totalPhases: number;
  completedPhases: number;
  completionPercentage: number;
  totalPlans: number;
  completedPlans: number;
}

/** Status of a single phase. */
export interface PhaseStatus {
  number: number;
  name: string;
  slug: string;
  completed: boolean;
  status: string;
  milestone: string;
  planCount: string;
  completedAt: string | null;
}

/** Summary of todo backlog. */
export interface TodoSummary {
  pending: number;
  done: number;
  total: number;
  throughputRatio: number;
}

/** An item requiring attention. */
export interface AttentionItem {
  severity: 'critical' | 'warning' | 'info';
  message: string;
  suggestedAction: string;
}

/** Metrics for a single milestone (used in comparison). */
export interface MilestoneMetrics {
  version: string;
  phaseCount: number;
  completedPhases: number;
  avgBomCompliance: number | null;
  testFileCount: number | null;
  totalDurationDays: number | null;
  unplannedAdditions: number | null;
  requirementCount: number | null;
}

/** Side-by-side comparison of two milestones. */
export interface MilestoneComparison {
  left: MilestoneMetrics;
  right: MilestoneMetrics;
  deltas: Record<string, { left: number | null; right: number | null; delta: number | null; improved: boolean | null }>;
}

/** Audience-filtered report content (output of ReportGenerator). */
export interface ReportContent {
  title: string;
  subtitle: string;
  generatedAt: string;
  audience: 'developer' | 'lead' | 'stakeholder';
  sections: ReportSection[];
}

/** A single section in a report. */
export interface ReportSection {
  id: string;
  title: string;
  content: ReportSectionContent;
}

/** Discriminated union for section content types. */
export type ReportSectionContent =
  | { type: 'milestone-progress'; data: MilestoneProgress }
  | { type: 'phase-table'; data: PhaseStatus[] }
  | { type: 'health-summary'; data: { snapshot: HealthSnapshot | null; history: HealthSnapshotRow[] } }
  | { type: 'attention-list'; data: AttentionItem[] }
  | { type: 'todo-summary'; data: TodoSummary }
  | { type: 'comparison'; data: MilestoneComparison }
  | { type: 'text'; data: string };

/** Versioned JSON output schema. */
export interface ReportJsonOutput {
  version: 1;
  generatedAt: string;
  milestone: string;
  phase: number | null;
  milestoneProgress: MilestoneProgress;
  phases: PhaseStatus[];
  health: { compositeScore: number; ratingBand: string } | null;
  todos: TodoSummary;
  attentionItems: AttentionItem[];
  comparison: MilestoneComparison | null;
  warnings: string[];
}
