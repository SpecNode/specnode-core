// src/core/scoring/types.ts — Phase 20 Priority Scorer type definitions

/** The 4 scoring dimensions used by PriorityScorer */
export type ScoringDimension = 'impact' | 'effort' | 'readiness' | 'risk';

/** A single factor that contributed to a dimension score */
export interface ScoringFactor {
  name: string;
  value: number | string;
  source: string;
  contribution: number;
}

/** Score for one of the 4 dimensions */
export interface DimensionScore {
  dimension: ScoringDimension;
  rawScore: number;
  weight: number;
  weightedScore: number;
  factors: ScoringFactor[];
}

/** A fully scored item (todo or phase) */
export interface ScoredItem {
  type: 'todo' | 'phase';
  featureNumber: number;
  title: string;
  slug: string;
  compositeScore: number;
  dimensions: DimensionScore[];
  recommendation: 'START' | 'RESEARCH' | 'WAIT' | 'BLOCKED';
  topDimension: ScoringDimension;
}

/** Scoring input derived from a pending todo file */
export interface TodoScoringInput {
  featureNumber: number;
  title: string;
  slug: string;
  tier: 'public' | 'pro' | 'private';
  priority: 'high' | 'medium' | 'low';
  files: string[];
  filePath: string;
  createdDate: Date | null;
  solutionWordCount: number;
  hasDependencies: boolean;
  dependencyPhaseNumbers: number[];
  allDependenciesMet: boolean;
}

/** Scoring input derived from a ROADMAP phase */
export interface PhaseScoringInput {
  phaseNumber: number;
  name: string;
  slug: string;
  goal: string;
  dependsOn: number[];
  allDependenciesMet: boolean;
  successCriteriaCount: number;
  featureNumber: number | null;
  milestone: string;
  downstreamCount: number;
}

/** Configuration for PriorityScorer weights and tuning */
export interface PriorityScorerConfig {
  weights: {
    impact: number;
    effort: number;
    readiness: number;
    risk: number;
  };
  staleDays: number;
  maxTransitiveDepth: number;
}

/** A persisted score record for the priority_scores table */
export interface PriorityScoreRecord {
  featureNumber: number;
  itemType: 'todo' | 'phase';
  compositeScore: number;
  impactScore: number;
  effortScore: number;
  readinessScore: number;
  riskScore: number;
  recommendation: string;
  scoringInputs: string;
  scoredAt: number;
}

/** Hardcoded recommendation thresholds — NOT configurable */
export const RECOMMENDATION_THRESHOLDS = {
  startComposite: 60,
  startReadiness: 7,
  researchComposite: 40,
  researchReadinessMin: 4,
  blockedReadinessMax: 4,
} as const;
