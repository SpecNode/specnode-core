import type { PlanNodeSchema } from '../schema.js';

export interface CritiqueIssue {
  node_id: string;
  issue_type: 'ADR' | 'LOGIC' | 'EFFICIENCY';
  severity: 'error' | 'warning';
  message: string;
  remediation_step: string;
  citation?: string;
}

export interface RawCritiqueOutput {
  adr_score: number;
  logic_score: number;
  efficiency_score: number;
  has_ambiguity: boolean;
  issues: CritiqueIssue[];
}

export interface Critique extends RawCritiqueOutput {
  tightness_score: number;
}

export interface ReviewIteration {
  round: number;
  plan: PlanNodeSchema[];
  critique: Critique;
  score: number;
  costUsd: number;
}

export interface PeerReviewResult {
  bestPlan: PlanNodeSchema[];
  bestScore: number;
  history: ReviewIteration[];
  termination:
    | 'success'
    | 'regression'
    | 'oscillation'
    | 'budget'
    | 'cost_efficiency'
    | 'max_rounds'
    | 'error';
  totalCostUsd: number;
  errorMessage?: string;
}
