// src/core/risk/RiskScorer.ts — Phase 22 Risk Gate pure computation

import type {
  RiskInputs,
  RiskAssessment,
  RiskDimension,
  RiskDimensionScore,
  RiskFactor,
  RiskRating,
} from './types.js';
import {
  DIMENSION_WEIGHTS,
  DIMENSION_NAMES,
  RISK_SCALE_MIN,
  RISK_SCALE_MAX,
  RISK_NEUTRAL_SCORE,
  RISK_BLOCK_THRESHOLD,
} from './types.js';

export class RiskScorer {
  /**
   * Compute a full RiskAssessment from collected inputs.
   * Pure function — no I/O, no side effects.
   */
  static compute(inputs: RiskInputs): RiskAssessment {
    const dimensions: RiskDimensionScore[] = [
      RiskScorer.scoreDependencyReadiness(inputs.dependencyReadiness),
      RiskScorer.scoreScopeComplexity(inputs.scopeComplexity),
      RiskScorer.scoreBlastRadius(inputs.blastRadius),
      RiskScorer.scoreCoverageGap(inputs.coverageGap),
      RiskScorer.scoreHistoricalRisk(inputs.historicalRisk),
    ];

    // [H:C5-4] Weighted average using explicit DIMENSION_WEIGHTS
    const weightedSum = dimensions.reduce(
      (sum, d) => sum + d.score * DIMENSION_WEIGHTS[d.dimension],
      0,
    );
    const totalWeight = Object.values(DIMENSION_WEIGHTS).reduce((a, b) => a + b, 0);
    const compositeScore = Math.round((weightedSum / totalWeight) * 10) / 10;

    const compositeRating = RiskScorer.classifyRating(compositeScore);

    // Find highest-scoring dimension
    let highest = dimensions[0];
    for (const d of dimensions) {
      if (d.score > highest.score) highest = d;
    }

    const gateStatus: 'PASS' | 'BLOCKED' =
      compositeScore >= RISK_BLOCK_THRESHOLD ? 'BLOCKED' : 'PASS';

    const mitigations = RiskScorer.generateMitigations(dimensions);

    return {
      phaseNumber: inputs.phaseNumber,
      phaseName: inputs.phaseName,
      phaseSlug: inputs.phaseSlug,
      compositeScore,
      compositeRating,
      dimensions,
      highestDimension: highest.dimension,
      gateStatus,
      mitigations,
      assessedAt: new Date().toISOString(),
    };
  }

  /** Classify a numeric score into a RiskRating band. */
  static classifyRating(score: number): RiskRating {
    if (score < 2.0) return 'LOW';
    if (score < 3.0) return 'MODERATE';
    if (score < 4.0) return 'ELEVATED';
    if (score <= 4.5) return 'HIGH';
    return 'CRITICAL';
  }

  /** Score dependency readiness dimension. */
  static scoreDependencyReadiness(
    input: RiskInputs['dependencyReadiness'],
  ): RiskDimensionScore {
    const factors: RiskFactor[] = [];
    let score: number;

    if (input.totalDeps === 0) {
      score = RISK_SCALE_MIN;
      factors.push({
        name: 'No dependencies',
        value: 0,
        source: 'ROADMAP.md',
        contribution: RISK_SCALE_MIN,
      });
    } else {
      score =
        RISK_SCALE_MIN +
        (input.unmetDeps.length / input.totalDeps) *
          (RISK_SCALE_MAX - RISK_SCALE_MIN);

      // Factor for each unmet dep
      for (const phaseNum of input.unmetDeps) {
        factors.push({
          name: `Unmet: Phase ${phaseNum}`,
          value: 'incomplete',
          source: 'ROADMAP.md',
          contribution:
            (1 / input.totalDeps) * (RISK_SCALE_MAX - RISK_SCALE_MIN),
        });
      }

      // Factor for met deps
      factors.push({
        name: 'Met dependencies',
        value: input.metDeps,
        source: 'ROADMAP.md',
        contribution: RISK_SCALE_MIN,
      });
    }

    score = Math.max(RISK_SCALE_MIN, Math.min(RISK_SCALE_MAX, score));
    const rating = RiskScorer.classifyRating(score);
    const topFactor =
      factors.length > 0
        ? factors.reduce((a, b) => (b.contribution > a.contribution ? b : a)).name
        : 'None';

    return {
      dimension: 'dependency_readiness',
      score,
      rating,
      factors,
      topFactor,
    };
  }

  /** Score scope complexity dimension. */
  static scoreScopeComplexity(
    input: RiskInputs['scopeComplexity'],
  ): RiskDimensionScore {
    const factors: RiskFactor[] = [];

    if (input.requirementCount === 0) {
      factors.push({
        name: 'No requirements found',
        value: 0,
        source: 'REQUIREMENTS.md',
        contribution: RISK_NEUTRAL_SCORE,
      });
      return {
        dimension: 'scope_complexity',
        score: RISK_NEUTRAL_SCORE,
        rating: RiskScorer.classifyRating(RISK_NEUTRAL_SCORE),
        factors,
        topFactor: 'No requirements found',
      };
    }

    // Sub-factor: requirement count
    let reqCountScore: number;
    if (input.requirementCount <= 1) reqCountScore = 1.0;
    else if (input.requirementCount <= 3) reqCountScore = 2.0;
    else if (input.requirementCount <= 5) reqCountScore = 3.0;
    else if (input.requirementCount <= 7) reqCountScore = 4.0;
    else reqCountScore = 5.0;

    // Sub-factor: criteria count
    let criteriaScore: number;
    if (input.successCriteriaCount <= 2) criteriaScore = 1.0;
    else if (input.successCriteriaCount <= 3) criteriaScore = 2.0;
    else if (input.successCriteriaCount <= 5) criteriaScore = 3.0;
    else if (input.successCriteriaCount <= 7) criteriaScore = 4.0;
    else criteriaScore = 5.0;

    // Sub-factor: word count
    let wordCountScore: number;
    if (input.requirementWordCount < 50) wordCountScore = 1.0;
    else if (input.requirementWordCount < 100) wordCountScore = 2.0;
    else if (input.requirementWordCount < 200) wordCountScore = 3.0;
    else if (input.requirementWordCount < 350) wordCountScore = 4.0;
    else wordCountScore = 5.0;

    // Sub-factor: integration mentions
    let integrationScore: number;
    if (input.integrationMentions === 0) integrationScore = 1.0;
    else if (input.integrationMentions <= 2) integrationScore = 2.0;
    else if (input.integrationMentions <= 4) integrationScore = 3.0;
    else if (input.integrationMentions <= 6) integrationScore = 4.0;
    else integrationScore = 5.0;

    factors.push(
      { name: 'Requirement count', value: input.requirementCount, source: 'REQUIREMENTS.md', contribution: reqCountScore },
      { name: 'Success criteria count', value: input.successCriteriaCount, source: 'ROADMAP.md', contribution: criteriaScore },
      { name: 'Requirement word count', value: input.requirementWordCount, source: 'REQUIREMENTS.md', contribution: wordCountScore },
      { name: 'Integration mentions', value: input.integrationMentions, source: 'REQUIREMENTS.md + ROADMAP.md', contribution: integrationScore },
    );

    let score = (reqCountScore + criteriaScore + wordCountScore + integrationScore) / 4;
    score = Math.max(RISK_SCALE_MIN, Math.min(RISK_SCALE_MAX, score));
    const rating = RiskScorer.classifyRating(score);
    const topFactor = factors.reduce((a, b) =>
      b.contribution > a.contribution ? b : a,
    ).name;

    return {
      dimension: 'scope_complexity',
      score,
      rating,
      factors,
      topFactor,
    };
  }

  /** Score blast radius dimension. */
  static scoreBlastRadius(
    input: RiskInputs['blastRadius'],
  ): RiskDimensionScore {
    const factors: RiskFactor[] = [];

    // Downstream score
    let downstreamScore: number;
    if (input.downstreamPhaseCount === 0) downstreamScore = 1.0;
    else if (input.downstreamPhaseCount <= 2) downstreamScore = 2.0;
    else if (input.downstreamPhaseCount <= 4) downstreamScore = 3.0;
    else if (input.downstreamPhaseCount <= 6) downstreamScore = 4.0;
    else downstreamScore = 5.0;

    // File score
    let fileScore: number;
    if (input.estimatedFileCount <= 2) fileScore = 1.0;
    else if (input.estimatedFileCount <= 5) fileScore = 2.0;
    else if (input.estimatedFileCount <= 10) fileScore = 3.0;
    else if (input.estimatedFileCount <= 15) fileScore = 4.0;
    else fileScore = 5.0;

    let score = downstreamScore * 0.7 + fileScore * 0.3;

    // Documentation-only multiplier
    if (input.isDocumentationOnly) {
      score = Math.max(RISK_SCALE_MIN, score * 0.5);
    }

    score = Math.max(RISK_SCALE_MIN, Math.min(RISK_SCALE_MAX, score));

    factors.push(
      { name: 'Downstream phases', value: input.downstreamPhaseCount, source: 'ROADMAP.md', contribution: downstreamScore },
      { name: 'Estimated file count', value: input.estimatedFileCount, source: 'Success criteria', contribution: fileScore },
    );
    if (input.isDocumentationOnly) {
      factors.push({ name: 'Documentation-only', value: 'true', source: 'Success criteria', contribution: -score });
    }

    const rating = RiskScorer.classifyRating(score);
    const topFactor = factors.reduce((a, b) =>
      b.contribution > a.contribution ? b : a,
    ).name;

    return {
      dimension: 'blast_radius',
      score,
      rating,
      factors,
      topFactor,
    };
  }

  /** Score coverage gap dimension. */
  static scoreCoverageGap(
    input: RiskInputs['coverageGap'],
  ): RiskDimensionScore {
    const factors: RiskFactor[] = [];
    let score: number;

    if (input.testRatio === null) {
      score = 3.0;
      factors.push({
        name: 'New feature area',
        value: 'no existing source',
        source: 'Filesystem',
        contribution: 3.0,
      });
    } else {
      if (input.testRatio >= 0.8) score = 1.0;
      else if (input.testRatio >= 0.6) score = 2.0;
      else if (input.testRatio >= 0.4) score = 3.0;
      else if (input.testRatio >= 0.2) score = 4.0;
      else score = 5.0;

      factors.push(
        { name: 'Test-to-source ratio', value: input.testRatio, source: 'Filesystem', contribution: score },
        { name: 'Source files', value: input.relevantSourceFiles, source: 'Filesystem', contribution: 0 },
        { name: 'Test files', value: input.relevantTestFiles, source: 'Filesystem', contribution: 0 },
      );
    }

    score = Math.max(RISK_SCALE_MIN, Math.min(RISK_SCALE_MAX, score));
    const rating = RiskScorer.classifyRating(score);
    const topFactor = factors.length > 0 ? factors[0].name : 'None';

    return {
      dimension: 'coverage_gap',
      score,
      rating,
      factors,
      topFactor,
    };
  }

  /** Score historical risk dimension. */
  static scoreHistoricalRisk(
    input: RiskInputs['historicalRisk'],
  ): RiskDimensionScore {
    const factors: RiskFactor[] = [];

    if (input.priorPhaseCount === 0) {
      factors.push({
        name: 'No milestone history',
        value: 0,
        source: 'Phase artifacts',
        contribution: RISK_NEUTRAL_SCORE,
      });
      return {
        dimension: 'historical_risk',
        score: RISK_NEUTRAL_SCORE,
        rating: RiskScorer.classifyRating(RISK_NEUTRAL_SCORE),
        factors,
        topFactor: 'No milestone history',
      };
    }

    // Collect available signals and normalize each to 0.0-1.0
    const signals: number[] = [];

    if (input.avgRetryRate !== null) {
      signals.push(input.avgRetryRate);
      factors.push({ name: 'Avg retry rate', value: input.avgRetryRate, source: 'SUMMARY.md files', contribution: input.avgRetryRate });
    }

    if (input.avgBomGaps !== null) {
      signals.push(input.avgBomGaps);
      factors.push({ name: 'Avg BOM gaps', value: input.avgBomGaps, source: 'SUMMARY.md files', contribution: input.avgBomGaps });
    }

    if (input.avgVerificationFailures !== null) {
      signals.push(input.avgVerificationFailures);
      factors.push({ name: 'Avg verification failures', value: input.avgVerificationFailures, source: 'VERIFICATION.md files', contribution: input.avgVerificationFailures });
    }

    if (input.avgPlanCount !== null) {
      // Normalize plan count to failure rate
      let planFailureRate: number;
      if (input.avgPlanCount > 4) planFailureRate = 0.5;
      else if (input.avgPlanCount >= 3) planFailureRate = 0.3;
      else if (input.avgPlanCount >= 2) planFailureRate = 0.15;
      else planFailureRate = 0.05;

      signals.push(planFailureRate);
      factors.push({ name: 'Avg plan count', value: input.avgPlanCount, source: 'Phase directories', contribution: planFailureRate });
    }

    if (signals.length === 0) {
      factors.push({
        name: 'No signals available',
        value: 0,
        source: 'Phase artifacts',
        contribution: RISK_NEUTRAL_SCORE,
      });
      return {
        dimension: 'historical_risk',
        score: RISK_NEUTRAL_SCORE,
        rating: RiskScorer.classifyRating(RISK_NEUTRAL_SCORE),
        factors,
        topFactor: 'No signals available',
      };
    }

    // Aggregate failure rate
    const aggregateRate = signals.reduce((a, b) => a + b, 0) / signals.length;

    // Map failure rate to score
    let score: number;
    if (aggregateRate < 0.1) score = 1.0;
    else if (aggregateRate < 0.25) score = 2.0;
    else if (aggregateRate < 0.4) score = 3.0;
    else if (aggregateRate < 0.6) score = 4.0;
    else score = 5.0;

    score = Math.max(RISK_SCALE_MIN, Math.min(RISK_SCALE_MAX, score));
    const rating = RiskScorer.classifyRating(score);
    const topFactor = factors.reduce((a, b) =>
      b.contribution > a.contribution ? b : a,
    ).name;

    return {
      dimension: 'historical_risk',
      score,
      rating,
      factors,
      topFactor,
    };
  }

  /** Generate mitigation recommendations for high-risk dimensions. */
  static generateMitigations(dimensions: RiskDimensionScore[]): string[] {
    const mitigations: string[] = [];

    for (const d of dimensions) {
      if (d.score <= 3.0) continue;

      switch (d.dimension) {
        case 'dependency_readiness':
          for (const f of d.factors) {
            if (f.name.startsWith('Unmet: Phase ')) {
              const phaseNum = f.name.replace('Unmet: Phase ', '');
              mitigations.push(
                `Complete dependency Phase ${phaseNum} before proceeding`,
              );
            }
          }
          break;
        case 'scope_complexity':
          mitigations.push(
            'Consider decomposing phase into smaller sub-phases',
          );
          mitigations.push(
            'Ensure CONTEXT.md covers all requirements thoroughly',
          );
          break;
        case 'blast_radius':
          mitigations.push(
            'Run `sn map` to update repomap before planning',
          );
          mitigations.push(
            'Add integration tests for modules affected by this phase',
          );
          break;
        case 'coverage_gap':
          mitigations.push(
            'Add test coverage for the affected area before modifying',
          );
          break;
        case 'historical_risk':
          mitigations.push(
            'Review LESSONS.md from prior phases for relevant insights',
          );
          mitigations.push(
            'Consider extra verification steps in the plan',
          );
          break;
      }
    }

    return mitigations;
  }
}
