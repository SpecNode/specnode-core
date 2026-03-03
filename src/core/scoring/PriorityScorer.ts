// src/core/scoring/PriorityScorer.ts — Deterministic priority scoring engine

import { existsSync } from 'fs';
import { resolve } from 'path';
import type {
  PriorityScorerConfig,
  TodoScoringInput,
  PhaseScoringInput,
  ScoredItem,
  DimensionScore,
  ScoringFactor,
  ScoringDimension,
} from './types.js';
import { RECOMMENDATION_THRESHOLDS } from './types.js';

export class PriorityScorer {
  private _currentMilestone: string = '';

  constructor(private config: PriorityScorerConfig) {}

  /**
   * Score all pending todos and unstarted phases, returning a sorted ranked list.
   */
  scoreAll(
    todos: TodoScoringInput[],
    phases: PhaseScoringInput[],
    completedPhaseNumbers: Set<number>,
    graduatedFeatureNumbers: Set<number>,
  ): ScoredItem[] {
    // Determine current milestone from lowest-numbered incomplete phase
    const sortedPhases = [...phases].sort((a, b) => a.phaseNumber - b.phaseNumber);
    this._currentMilestone = sortedPhases.length > 0 ? sortedPhases[0].milestone : '';

    // Filter out completed phases and graduated features
    const activePhases = phases.filter(
      (p) =>
        !completedPhaseNumbers.has(p.phaseNumber) &&
        (p.featureNumber === null || !graduatedFeatureNumbers.has(p.featureNumber)),
    );

    // Score all items
    const scoredTodos = todos.map((t) => this._scoreTodo(t));
    const scoredPhases = activePhases.map((p) => this._scorePhase(p));

    // Combine and sort
    const all = [...scoredTodos, ...scoredPhases];
    all.sort((a, b) => {
      if (b.compositeScore !== a.compositeScore) {
        return b.compositeScore - a.compositeScore;
      }
      // Tiebreaker 1: lower featureNumber wins
      if (a.featureNumber !== b.featureNumber) {
        return a.featureNumber - b.featureNumber;
      }
      // Tiebreaker 2: higher readiness score wins
      const aReadiness = a.dimensions.find((d) => d.dimension === 'readiness')?.weightedScore ?? 0;
      const bReadiness = b.dimensions.find((d) => d.dimension === 'readiness')?.weightedScore ?? 0;
      return bReadiness - aReadiness;
    });

    return all;
  }

  /**
   * Return a formatted multi-line explanation of a scored item.
   */
  explainItem(item: ScoredItem): string {
    const lines: string[] = [];

    lines.push(`## Priority Score: ${Math.round(item.compositeScore)}/100 — ${item.recommendation}`);
    lines.push(`Feature #${item.featureNumber}: ${item.title} (${item.type})`);
    lines.push('');

    // Dimension table
    lines.push('| Dimension | Score | Weight | Weighted | Top Factor |');
    lines.push('|-----------|-------|--------|----------|------------|');

    let total = 0;
    for (const dim of item.dimensions) {
      const topFactor = dim.factors.length > 0 ? dim.factors[0].name : '-';
      lines.push(
        `| ${dim.dimension.charAt(0).toUpperCase() + dim.dimension.slice(1)} | ${dim.rawScore.toFixed(1)}/10 | ${dim.weight}x | ${dim.weightedScore.toFixed(1)} | ${topFactor} |`,
      );
      total += dim.weightedScore;
    }
    lines.push(`| | | | **${total.toFixed(1)}** | |`);
    lines.push('');

    // Factor details
    lines.push('### Factor Details');
    for (const dim of item.dimensions) {
      lines.push(`**${dim.dimension.charAt(0).toUpperCase() + dim.dimension.slice(1)}:**`);
      for (const factor of dim.factors) {
        lines.push(
          `- ${factor.name}: ${factor.value} (source: ${factor.source}) → +${factor.contribution.toFixed(1)}`,
        );
      }
    }

    return lines.join('\n');
  }

  // ---------------------------------------------------------------------------
  // Todo scoring
  // ---------------------------------------------------------------------------

  private _scoreTodo(todo: TodoScoringInput): ScoredItem {
    const impactDim = this._todoImpactScore(todo);
    const effortDim = this._todoEffortScore(todo);
    const readinessDim = this._todoReadinessScore(todo);
    const riskDim = this._todoRiskScore(todo);

    const dimensions = [impactDim, effortDim, readinessDim, riskDim];
    const compositeScore = dimensions.reduce((sum, d) => sum + d.weightedScore, 0);

    // Determine recommendation using BOTH composite AND readiness
    const readinessRaw = readinessDim.rawScore;
    let recommendation: 'START' | 'RESEARCH' | 'WAIT' | 'BLOCKED';
    if (!todo.allDependenciesMet && readinessRaw < RECOMMENDATION_THRESHOLDS.blockedReadinessMax) {
      recommendation = 'BLOCKED';
    } else if (
      compositeScore >= RECOMMENDATION_THRESHOLDS.startComposite &&
      readinessRaw >= RECOMMENDATION_THRESHOLDS.startReadiness
    ) {
      recommendation = 'START';
    } else if (
      compositeScore >= RECOMMENDATION_THRESHOLDS.researchComposite &&
      readinessRaw >= RECOMMENDATION_THRESHOLDS.researchReadinessMin
    ) {
      recommendation = 'RESEARCH';
    } else {
      recommendation = 'WAIT';
    }

    // Determine top dimension
    let topDimension: ScoringDimension = 'impact';
    let topWeighted = -1;
    for (const dim of dimensions) {
      if (dim.weightedScore > topWeighted) {
        topWeighted = dim.weightedScore;
        topDimension = dim.dimension;
      }
    }

    return {
      type: 'todo',
      featureNumber: todo.featureNumber,
      title: todo.title,
      slug: todo.slug,
      compositeScore,
      dimensions,
      recommendation,
      topDimension,
    };
  }

  private _todoImpactScore(todo: TodoScoringInput): DimensionScore {
    const factors: ScoringFactor[] = [];

    // Tier factor
    const tierScores: Record<string, number> = { public: 8, pro: 6, private: 4 };
    const tierVal = tierScores[todo.tier] ?? 6;
    factors.push({
      name: 'tier_boost',
      value: todo.tier,
      source: `${todo.filePath}:tier`,
      contribution: tierVal,
    });

    // Priority factor
    const prioScores: Record<string, number> = { high: 9, medium: 6, low: 3 };
    const prioVal = prioScores[todo.priority] ?? 6;
    factors.push({
      name: 'priority_level',
      value: todo.priority,
      source: `${todo.filePath}:priority`,
      contribution: prioVal,
    });

    // Files breadth factor
    const filesBreadth = Math.min(10, todo.files.length * 2);
    factors.push({
      name: 'files_breadth',
      value: todo.files.length,
      source: `${todo.filePath}:files`,
      contribution: filesBreadth,
    });

    const rawScore = Math.max(0, Math.min(10, (tierVal + prioVal + filesBreadth) / 3));
    const weight = this.config.weights.impact;
    const weightedScore = rawScore * weight;

    return { dimension: 'impact', rawScore, weight, weightedScore, factors };
  }

  private _todoEffortScore(todo: TodoScoringInput): DimensionScore {
    const factors: ScoringFactor[] = [];

    // Solution completeness factor
    const solutionEffort = Math.min(10, Math.floor(todo.solutionWordCount / 50));
    factors.push({
      name: 'solution_completeness',
      value: todo.solutionWordCount,
      source: `${todo.filePath}:body_word_count`,
      contribution: solutionEffort,
    });

    // Files complexity factor
    const filesComplexity = Math.min(10, todo.files.length);
    factors.push({
      name: 'files_complexity',
      value: todo.files.length,
      source: `${todo.filePath}:files`,
      contribution: filesComplexity,
    });

    const rawScore = Math.max(0, Math.min(10, (solutionEffort + filesComplexity) / 2));
    const weight = this.config.weights.effort;
    // INVERTED: higher effort = lower priority contribution
    const weightedScore = (10 - rawScore) * weight;

    return { dimension: 'effort', rawScore, weight, weightedScore, factors };
  }

  private _todoReadinessScore(todo: TodoScoringInput): DimensionScore {
    const factors: ScoringFactor[] = [];

    // Dependency satisfaction factor
    const depSatisfaction = todo.allDependenciesMet ? 10 : 0;
    factors.push({
      name: 'dependency_satisfaction',
      value: todo.allDependenciesMet ? 'met' : 'unmet',
      source: 'dependency_state',
      contribution: depSatisfaction,
    });

    // File existence factor
    let fileExistence = 10;
    if (todo.files.length > 0) {
      let existingCount = 0;
      for (const f of todo.files) {
        if (existsSync(resolve(process.cwd(), f))) {
          existingCount++;
        }
      }
      fileExistence = (existingCount / todo.files.length) * 10;
    }
    factors.push({
      name: 'file_existence',
      value: `${Math.round(fileExistence * 10) / 10}/10`,
      source: 'file_existence_check',
      contribution: fileExistence,
    });

    // Solution detail factor
    let solutionDetail: number;
    if (todo.solutionWordCount >= 200) {
      solutionDetail = 8;
    } else if (todo.solutionWordCount >= 100) {
      solutionDetail = 6;
    } else if (todo.solutionWordCount >= 50) {
      solutionDetail = 4;
    } else {
      solutionDetail = 2;
    }
    factors.push({
      name: 'solution_detail',
      value: todo.solutionWordCount,
      source: `${todo.filePath}:solution_detail`,
      contribution: solutionDetail,
    });

    const rawScore = Math.max(
      0,
      Math.min(10, (depSatisfaction + fileExistence + solutionDetail) / 3),
    );
    const weight = this.config.weights.readiness;
    const weightedScore = rawScore * weight;

    return { dimension: 'readiness', rawScore, weight, weightedScore, factors };
  }

  private _todoRiskScore(todo: TodoScoringInput): DimensionScore {
    const factors: ScoringFactor[] = [];

    // Staleness factor
    let stalenessScore = 0;
    if (todo.createdDate !== null) {
      const daysSinceCreation = Math.floor(
        (Date.now() - todo.createdDate.getTime()) / (1000 * 60 * 60 * 24),
      );
      stalenessScore = Math.min(10, Math.floor(daysSinceCreation / this.config.staleDays));
      factors.push({
        name: 'staleness',
        value: daysSinceCreation,
        source: `${todo.filePath}:created`,
        contribution: stalenessScore,
      });
    } else {
      factors.push({
        name: 'staleness',
        value: 'unknown',
        source: `${todo.filePath}:created`,
        contribution: 0,
      });
    }

    // Dependency chain risk
    let depChainRisk = 0;
    if (todo.hasDependencies) {
      depChainRisk = Math.min(10, todo.dependencyPhaseNumbers.length * 3);
    }
    factors.push({
      name: 'dependency_chain_risk',
      value: todo.dependencyPhaseNumbers.length,
      source: 'dependency_chain',
      contribution: depChainRisk,
    });

    const rawScore = Math.max(0, Math.min(10, (stalenessScore + depChainRisk) / 2));
    const weight = this.config.weights.risk;
    // INVERTED: higher risk = lower priority contribution
    const weightedScore = (10 - rawScore) * weight;

    return { dimension: 'risk', rawScore, weight, weightedScore, factors };
  }

  // ---------------------------------------------------------------------------
  // Phase scoring
  // ---------------------------------------------------------------------------

  private _scorePhase(phase: PhaseScoringInput): ScoredItem {
    const impactDim = this._phaseImpactScore(phase);
    const effortDim = this._phaseEffortScore(phase);
    const readinessDim = this._phaseReadinessScore(phase);
    const riskDim = this._phaseRiskScore(phase);

    const dimensions = [impactDim, effortDim, readinessDim, riskDim];
    const compositeScore = dimensions.reduce((sum, d) => sum + d.weightedScore, 0);

    // Determine recommendation using BOTH composite AND readiness
    const readinessRaw = readinessDim.rawScore;
    let recommendation: 'START' | 'RESEARCH' | 'WAIT' | 'BLOCKED';
    if (!phase.allDependenciesMet && readinessRaw < RECOMMENDATION_THRESHOLDS.blockedReadinessMax) {
      recommendation = 'BLOCKED';
    } else if (
      compositeScore >= RECOMMENDATION_THRESHOLDS.startComposite &&
      readinessRaw >= RECOMMENDATION_THRESHOLDS.startReadiness
    ) {
      recommendation = 'START';
    } else if (
      compositeScore >= RECOMMENDATION_THRESHOLDS.researchComposite &&
      readinessRaw >= RECOMMENDATION_THRESHOLDS.researchReadinessMin
    ) {
      recommendation = 'RESEARCH';
    } else {
      recommendation = 'WAIT';
    }

    // Determine top dimension
    let topDimension: ScoringDimension = 'impact';
    let topWeighted = -1;
    for (const dim of dimensions) {
      if (dim.weightedScore > topWeighted) {
        topWeighted = dim.weightedScore;
        topDimension = dim.dimension;
      }
    }

    return {
      type: 'phase',
      featureNumber: phase.featureNumber ?? phase.phaseNumber,
      title: phase.name,
      slug: phase.slug,
      compositeScore,
      dimensions,
      recommendation,
      topDimension,
    };
  }

  private _phaseImpactScore(phase: PhaseScoringInput): DimensionScore {
    const factors: ScoringFactor[] = [];

    // Success criteria breadth
    const criteriaBreadth = Math.min(10, phase.successCriteriaCount * 2);
    factors.push({
      name: 'success_criteria_breadth',
      value: phase.successCriteriaCount,
      source: `.planning/ROADMAP.md:phase_${phase.phaseNumber}_success_criteria`,
      contribution: criteriaBreadth,
    });

    // Milestone alignment
    const milestoneScore = phase.milestone === this._currentMilestone ? 8 : 5;
    factors.push({
      name: 'milestone_alignment',
      value: phase.milestone,
      source: '.planning/ROADMAP.md:milestone',
      contribution: milestoneScore,
    });

    // Downstream dependents
    const downstreamScore = Math.min(10, phase.downstreamCount * 3);
    factors.push({
      name: 'downstream_dependents',
      value: phase.downstreamCount,
      source: 'roadmap_dependency_graph',
      contribution: downstreamScore,
    });

    const rawScore = Math.max(
      0,
      Math.min(10, (criteriaBreadth + milestoneScore + downstreamScore) / 3),
    );
    const weight = this.config.weights.impact;
    const weightedScore = rawScore * weight;

    return { dimension: 'impact', rawScore, weight, weightedScore, factors };
  }

  private _phaseEffortScore(phase: PhaseScoringInput): DimensionScore {
    const factors: ScoringFactor[] = [];

    // Success criteria count as effort proxy
    const criteriaEffort = Math.min(10, phase.successCriteriaCount);
    factors.push({
      name: 'success_criteria_count',
      value: phase.successCriteriaCount,
      source: `.planning/ROADMAP.md:phase_${phase.phaseNumber}_success_criteria`,
      contribution: criteriaEffort,
    });

    // Dependency count as integration effort
    const depEffort = Math.min(10, phase.dependsOn.length * 2);
    factors.push({
      name: 'dependency_count',
      value: phase.dependsOn.length,
      source: `.planning/ROADMAP.md:phase_${phase.phaseNumber}_depends_on`,
      contribution: depEffort,
    });

    const rawScore = Math.max(0, Math.min(10, (criteriaEffort + depEffort) / 2));
    const weight = this.config.weights.effort;
    // INVERTED: higher effort = lower priority contribution
    const weightedScore = (10 - rawScore) * weight;

    return { dimension: 'effort', rawScore, weight, weightedScore, factors };
  }

  private _phaseReadinessScore(phase: PhaseScoringInput): DimensionScore {
    const factors: ScoringFactor[] = [];

    // Dependency satisfaction
    const depSatisfaction = phase.allDependenciesMet ? 10 : 0;
    factors.push({
      name: 'dependency_satisfaction',
      value: phase.allDependenciesMet ? 'met' : 'unmet',
      source: 'dependency_state',
      contribution: depSatisfaction,
    });

    // Feature number proximity
    const proximityScore = Math.max(0, 10 - Math.floor(phase.phaseNumber / 5));
    factors.push({
      name: 'feature_number_proximity',
      value: phase.phaseNumber,
      source: '.planning/ROADMAP.md:phase_number',
      contribution: proximityScore,
    });

    const rawScore = Math.max(0, Math.min(10, (depSatisfaction + proximityScore) / 2));
    const weight = this.config.weights.readiness;
    const weightedScore = rawScore * weight;

    return { dimension: 'readiness', rawScore, weight, weightedScore, factors };
  }

  private _phaseRiskScore(phase: PhaseScoringInput): DimensionScore {
    const factors: ScoringFactor[] = [];

    // Unmet dependency risk
    const depRisk = phase.allDependenciesMet ? 0 : 8;
    factors.push({
      name: 'unmet_dependency_risk',
      value: phase.allDependenciesMet ? 'none' : 'unmet',
      source: 'dependency_state',
      contribution: depRisk,
    });

    // Scope risk from criteria count
    const scopeRisk = Math.min(10, Math.max(0, phase.successCriteriaCount - 3));
    factors.push({
      name: 'scope_risk',
      value: phase.successCriteriaCount,
      source: `.planning/ROADMAP.md:phase_${phase.phaseNumber}_success_criteria`,
      contribution: scopeRisk,
    });

    const rawScore = Math.max(0, Math.min(10, (depRisk + scopeRisk) / 2));
    const weight = this.config.weights.risk;
    // INVERTED: higher risk = lower priority contribution
    const weightedScore = (10 - rawScore) * weight;

    return { dimension: 'risk', rawScore, weight, weightedScore, factors };
  }
}

export default PriorityScorer;
