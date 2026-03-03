// src/core/risk/types.ts — Phase 22 Risk Gate type definitions

/** The 5 risk dimensions */
export type RiskDimension =
  | 'dependency_readiness'
  | 'scope_complexity'
  | 'blast_radius'
  | 'coverage_gap'
  | 'historical_risk';

export const RISK_DIMENSIONS: readonly RiskDimension[] = [
  'dependency_readiness',
  'scope_complexity',
  'blast_radius',
  'coverage_gap',
  'historical_risk',
] as const;

/** A single factor that contributed to a dimension score */
export interface RiskFactor {
  name: string;
  value: number | string;
  source: string;
  contribution: number; // how much this factor contributed to the dimension score (1.0-5.0 contribution)
}

/** Score for one of the 5 risk dimensions */
export interface RiskDimensionScore {
  dimension: RiskDimension;
  score: number; // 1.0-5.0
  rating: RiskRating;
  factors: RiskFactor[];
  topFactor: string; // name of the highest-contributing factor
}

/** Risk rating bands */
export type RiskRating = 'LOW' | 'MODERATE' | 'ELEVATED' | 'HIGH' | 'CRITICAL';

/** Rating band thresholds (lower bound inclusive) */
export const RISK_RATING_THRESHOLDS: Record<RiskRating, { min: number; max: number }> = {
  LOW: { min: 1.0, max: 1.9 },
  MODERATE: { min: 2.0, max: 2.9 },
  ELEVATED: { min: 3.0, max: 3.9 },
  HIGH: { min: 4.0, max: 4.5 },
  CRITICAL: { min: 4.6, max: 5.0 },
};

/** Gate threshold — score >= this blocks planning */
export const RISK_BLOCK_THRESHOLD = 4.0;

/** Risk scale bounds */
export const RISK_SCALE_MIN = 1.0;
export const RISK_SCALE_MAX = 5.0;

/** Neutral default for missing data */
export const RISK_NEUTRAL_SCORE = 2.5;

/** [H:C5-4] Explicit dimension weights for weighted average computation.
 *  All 1.0 for v1 (equal weighting). Future versions can adjust without
 *  rewriting the scoring formula. Satisfies RISK-01 "weighted average". */
export const DIMENSION_WEIGHTS: Record<RiskDimension, number> = {
  dependency_readiness: 1.0,
  scope_complexity: 1.0,
  blast_radius: 1.0,
  coverage_gap: 1.0,
  historical_risk: 1.0,
};

/** Human-readable dimension names */
export const DIMENSION_NAMES: Record<RiskDimension, string> = {
  dependency_readiness: 'Dependency Readiness',
  scope_complexity: 'Scope Complexity',
  blast_radius: 'Blast Radius',
  coverage_gap: 'Coverage Gap',
  historical_risk: 'Historical Risk',
};

/** Complete risk assessment — output of RiskScorer */
export interface RiskAssessment {
  phaseNumber: number;
  phaseName: string;
  phaseSlug: string;
  compositeScore: number; // 1.0-5.0
  compositeRating: RiskRating;
  dimensions: RiskDimensionScore[];
  highestDimension: RiskDimension;
  gateStatus: 'PASS' | 'BLOCKED';
  mitigations: string[];
  assessedAt: string; // ISO 8601 timestamp
}

/** Raw inputs gathered by RiskCollector for each dimension */
export interface RiskInputs {
  phaseNumber: number;
  phaseName: string;
  phaseSlug: string;
  dependencyReadiness: {
    totalDeps: number;
    metDeps: number;
    unmetDeps: number[];  // phase numbers of unmet dependencies
  };
  scopeComplexity: {
    requirementCount: number;
    successCriteriaCount: number;
    requirementWordCount: number;
    integrationMentions: number;
  };
  blastRadius: {
    downstreamPhaseCount: number;
    estimatedFileCount: number;
    isDocumentationOnly: boolean;
  };
  coverageGap: {
    relevantSourceFiles: number;
    relevantTestFiles: number;
    testRatio: number | null;
  };
  historicalRisk: {
    priorPhaseCount: number;
    avgRetryRate: number | null;
    avgBomGaps: number | null;
    avgVerificationFailures: number | null;
    avgPlanCount: number | null;
  };
  warnings: string[];
}

/** Persisted risk assessment row for risk_assessments table */
export interface RiskAssessmentRow {
  id: number;
  phase_number: number;
  phase_slug: string;
  composite_score: number;
  composite_rating: string;
  dimensions_json: string;
  gate_status: string;
  mitigations_json: string;
  assessed_at: string;
}

/** Persisted risk gate bypass row */
export interface RiskGateBypassRow {
  id: number;
  phase_number: number;
  composite_score: number;
  reason: string;
  bypassed_at: string;
}

/** JSON output schema (versioned) */
export interface RiskJsonOutput {
  version: 1;
  assessment: RiskAssessment;
}

/** JSON output schema for --all ranking */
export interface RiskAllJsonOutput {
  version: 1;
  assessments: RiskAssessment[];
}
