import { describe, it, expect } from 'vitest';
import { RiskScorer } from './RiskScorer.js';
import type { RiskInputs } from './types.js';
import { RISK_NEUTRAL_SCORE, DIMENSION_WEIGHTS } from './types.js';

function makeDefaultInputs(): RiskInputs {
  return {
    phaseNumber: 99,
    phaseName: 'Test Phase',
    phaseSlug: 'test-phase',
    dependencyReadiness: { totalDeps: 2, metDeps: 2, unmetDeps: [] },
    scopeComplexity: { requirementCount: 2, successCriteriaCount: 3, requirementWordCount: 60, integrationMentions: 1 },
    blastRadius: { downstreamPhaseCount: 1, estimatedFileCount: 4, isDocumentationOnly: false },
    coverageGap: { relevantSourceFiles: 5, relevantTestFiles: 4, testRatio: 0.8 },
    historicalRisk: { priorPhaseCount: 3, avgRetryRate: 0.1, avgBomGaps: 0.05, avgVerificationFailures: 0.1, avgPlanCount: 2 },
    warnings: [],
  };
}

describe('RiskScorer', () => {
  describe('compute', () => {
    it('returns exactly 5 dimensions', () => {
      const result = RiskScorer.compute(makeDefaultInputs());
      expect(result.dimensions).toHaveLength(5);
      const dims = result.dimensions.map(d => d.dimension);
      expect(dims).toContain('dependency_readiness');
      expect(dims).toContain('scope_complexity');
      expect(dims).toContain('blast_radius');
      expect(dims).toContain('coverage_gap');
      expect(dims).toContain('historical_risk');
    });

    it('computes weighted average using DIMENSION_WEIGHTS', () => {
      const inputs = makeDefaultInputs();
      const result = RiskScorer.compute(inputs);
      const weightedSum = result.dimensions.reduce(
        (sum, d) => sum + d.score * DIMENSION_WEIGHTS[d.dimension],
        0,
      );
      const totalWeight = Object.values(DIMENSION_WEIGHTS).reduce((a, b) => a + b, 0);
      const expected = Math.round((weightedSum / totalWeight) * 10) / 10;
      expect(result.compositeScore).toBe(expected);
    });

    it('returns PASS when composite score < 4.0', () => {
      const result = RiskScorer.compute(makeDefaultInputs());
      expect(result.compositeScore).toBeLessThan(4.0);
      expect(result.gateStatus).toBe('PASS');
    });

    it('returns BLOCKED when composite score >= 4.0', () => {
      const inputs = makeDefaultInputs();
      inputs.dependencyReadiness = { totalDeps: 5, metDeps: 0, unmetDeps: [1, 2, 3, 4, 5] };
      inputs.scopeComplexity = { requirementCount: 10, successCriteriaCount: 10, requirementWordCount: 500, integrationMentions: 10 };
      inputs.blastRadius = { downstreamPhaseCount: 8, estimatedFileCount: 20, isDocumentationOnly: false };
      inputs.coverageGap = { relevantSourceFiles: 10, relevantTestFiles: 0, testRatio: 0.0 };
      inputs.historicalRisk = { priorPhaseCount: 5, avgRetryRate: 0.8, avgBomGaps: 0.8, avgVerificationFailures: 0.8, avgPlanCount: 5 };
      const result = RiskScorer.compute(inputs);
      expect(result.compositeScore).toBeGreaterThanOrEqual(4.0);
      expect(result.gateStatus).toBe('BLOCKED');
    });

    it('identifies the highest-scoring dimension', () => {
      const inputs = makeDefaultInputs();
      inputs.dependencyReadiness = { totalDeps: 5, metDeps: 0, unmetDeps: [1, 2, 3, 4, 5] };
      const result = RiskScorer.compute(inputs);
      expect(result.highestDimension).toBe('dependency_readiness');
    });

    it('includes mitigations for dimensions scoring > 3.0', () => {
      const inputs = makeDefaultInputs();
      inputs.dependencyReadiness = { totalDeps: 5, metDeps: 0, unmetDeps: [1, 2, 3, 4, 5] };
      const result = RiskScorer.compute(inputs);
      expect(result.mitigations.length).toBeGreaterThan(0);
      expect(result.mitigations.some(m => m.includes('Complete dependency'))).toBe(true);
    });

    it('returns empty mitigations for low scores', () => {
      const result = RiskScorer.compute(makeDefaultInputs());
      // All dimensions should be low-risk with default inputs
      expect(result.mitigations).toEqual([]);
    });

    it('rounds composite score to 1 decimal place', () => {
      const result = RiskScorer.compute(makeDefaultInputs());
      const str = result.compositeScore.toString();
      const parts = str.split('.');
      if (parts.length > 1) {
        expect(parts[1].length).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('classifyRating', () => {
    it('returns LOW for 1.0-1.9', () => {
      expect(RiskScorer.classifyRating(1.0)).toBe('LOW');
      expect(RiskScorer.classifyRating(1.5)).toBe('LOW');
      expect(RiskScorer.classifyRating(1.9)).toBe('LOW');
    });

    it('returns MODERATE for 2.0-2.9', () => {
      expect(RiskScorer.classifyRating(2.0)).toBe('MODERATE');
      expect(RiskScorer.classifyRating(2.5)).toBe('MODERATE');
      expect(RiskScorer.classifyRating(2.9)).toBe('MODERATE');
    });

    it('returns ELEVATED for 3.0-3.9', () => {
      expect(RiskScorer.classifyRating(3.0)).toBe('ELEVATED');
      expect(RiskScorer.classifyRating(3.5)).toBe('ELEVATED');
      expect(RiskScorer.classifyRating(3.9)).toBe('ELEVATED');
    });

    it('returns HIGH for 4.0-4.5', () => {
      expect(RiskScorer.classifyRating(4.0)).toBe('HIGH');
      expect(RiskScorer.classifyRating(4.3)).toBe('HIGH');
      expect(RiskScorer.classifyRating(4.5)).toBe('HIGH');
    });

    it('returns CRITICAL for 4.6-5.0', () => {
      expect(RiskScorer.classifyRating(4.6)).toBe('CRITICAL');
      expect(RiskScorer.classifyRating(5.0)).toBe('CRITICAL');
    });

    it('boundary: 2.0 = MODERATE', () => {
      expect(RiskScorer.classifyRating(2.0)).toBe('MODERATE');
    });

    it('boundary: 4.0 = HIGH', () => {
      expect(RiskScorer.classifyRating(4.0)).toBe('HIGH');
    });
  });

  describe('scoreDependencyReadiness', () => {
    it('returns 1.0 for no dependencies', () => {
      const result = RiskScorer.scoreDependencyReadiness({ totalDeps: 0, metDeps: 0, unmetDeps: [] });
      expect(result.score).toBe(1.0);
    });

    it('returns 5.0 for all unmet', () => {
      const result = RiskScorer.scoreDependencyReadiness({ totalDeps: 3, metDeps: 0, unmetDeps: [1, 2, 3] });
      expect(result.score).toBe(5.0);
    });

    it('returns proportional score for partial unmet', () => {
      const result = RiskScorer.scoreDependencyReadiness({ totalDeps: 4, metDeps: 2, unmetDeps: [3, 4] });
      // 1.0 + (2/4) * 4.0 = 1.0 + 2.0 = 3.0
      expect(result.score).toBe(3.0);
    });

    it('returns 1.0 for all met', () => {
      const result = RiskScorer.scoreDependencyReadiness({ totalDeps: 3, metDeps: 3, unmetDeps: [] });
      expect(result.score).toBe(1.0);
    });

    it('creates a factor per unmet dependency', () => {
      const result = RiskScorer.scoreDependencyReadiness({ totalDeps: 3, metDeps: 1, unmetDeps: [2, 3] });
      const unmetFactors = result.factors.filter(f => f.name.startsWith('Unmet:'));
      expect(unmetFactors).toHaveLength(2);
      expect(unmetFactors[0].name).toBe('Unmet: Phase 2');
      expect(unmetFactors[1].name).toBe('Unmet: Phase 3');
    });
  });

  describe('scoreScopeComplexity', () => {
    it('returns low score for simple scope', () => {
      const result = RiskScorer.scoreScopeComplexity({
        requirementCount: 1, successCriteriaCount: 2, requirementWordCount: 30, integrationMentions: 0,
      });
      expect(result.score).toBe(1.0);
    });

    it('returns high score for complex scope', () => {
      const result = RiskScorer.scoreScopeComplexity({
        requirementCount: 10, successCriteriaCount: 10, requirementWordCount: 500, integrationMentions: 10,
      });
      expect(result.score).toBe(5.0);
    });

    it('averages 4 sub-factors', () => {
      const result = RiskScorer.scoreScopeComplexity({
        requirementCount: 4, successCriteriaCount: 4, requirementWordCount: 150, integrationMentions: 3,
      });
      // reqCount=3.0, criteria=3.0, words=3.0, integration=3.0 => avg=3.0
      expect(result.score).toBe(3.0);
    });

    it('returns RISK_NEUTRAL_SCORE when requirementCount is 0', () => {
      const result = RiskScorer.scoreScopeComplexity({
        requirementCount: 0, successCriteriaCount: 5, requirementWordCount: 0, integrationMentions: 0,
      });
      expect(result.score).toBe(RISK_NEUTRAL_SCORE);
    });

    it('considers integration mentions', () => {
      const low = RiskScorer.scoreScopeComplexity({
        requirementCount: 2, successCriteriaCount: 3, requirementWordCount: 60, integrationMentions: 0,
      });
      const high = RiskScorer.scoreScopeComplexity({
        requirementCount: 2, successCriteriaCount: 3, requirementWordCount: 60, integrationMentions: 8,
      });
      expect(high.score).toBeGreaterThan(low.score);
    });
  });

  describe('scoreBlastRadius', () => {
    it('returns low score for zero downstream', () => {
      const result = RiskScorer.scoreBlastRadius({
        downstreamPhaseCount: 0, estimatedFileCount: 1, isDocumentationOnly: false,
      });
      // downstream=1.0 * 0.7 + file=1.0 * 0.3 = 1.0
      expect(result.score).toBe(1.0);
    });

    it('uses 70/30 weighting for downstream vs files', () => {
      const result = RiskScorer.scoreBlastRadius({
        downstreamPhaseCount: 3, estimatedFileCount: 8, isDocumentationOnly: false,
      });
      // downstream=3.0 * 0.7 + file=3.0 * 0.3 = 2.1 + 0.9 = 3.0
      expect(result.score).toBeCloseTo(3.0, 5);
    });

    it('applies 0.5x multiplier for documentation-only', () => {
      const result = RiskScorer.scoreBlastRadius({
        downstreamPhaseCount: 3, estimatedFileCount: 8, isDocumentationOnly: true,
      });
      // (3.0*0.7 + 3.0*0.3) * 0.5 = 3.0 * 0.5 = 1.5
      expect(result.score).toBeCloseTo(1.5, 5);
    });

    it('floors at 1.0', () => {
      const result = RiskScorer.scoreBlastRadius({
        downstreamPhaseCount: 0, estimatedFileCount: 1, isDocumentationOnly: true,
      });
      expect(result.score).toBeGreaterThanOrEqual(1.0);
    });

    it('returns high score for many downstream and files', () => {
      const result = RiskScorer.scoreBlastRadius({
        downstreamPhaseCount: 8, estimatedFileCount: 20, isDocumentationOnly: false,
      });
      expect(result.score).toBe(5.0);
    });
  });

  describe('scoreCoverageGap', () => {
    it('returns 3.0 for null test ratio', () => {
      const result = RiskScorer.scoreCoverageGap({
        relevantSourceFiles: 0, relevantTestFiles: 0, testRatio: null,
      });
      expect(result.score).toBe(3.0);
    });

    it('returns 1.0 for testRatio >= 0.8', () => {
      const result = RiskScorer.scoreCoverageGap({
        relevantSourceFiles: 5, relevantTestFiles: 4, testRatio: 0.8,
      });
      expect(result.score).toBe(1.0);
    });

    it('returns 5.0 for testRatio < 0.2', () => {
      const result = RiskScorer.scoreCoverageGap({
        relevantSourceFiles: 10, relevantTestFiles: 1, testRatio: 0.1,
      });
      expect(result.score).toBe(5.0);
    });

    it('returns intermediate score for mid-range ratio', () => {
      const result = RiskScorer.scoreCoverageGap({
        relevantSourceFiles: 5, relevantTestFiles: 3, testRatio: 0.6,
      });
      expect(result.score).toBe(2.0);
    });
  });

  describe('scoreHistoricalRisk', () => {
    it('returns RISK_NEUTRAL_SCORE for 0 prior phases', () => {
      const result = RiskScorer.scoreHistoricalRisk({
        priorPhaseCount: 0, avgRetryRate: null, avgBomGaps: null, avgVerificationFailures: null, avgPlanCount: null,
      });
      expect(result.score).toBe(RISK_NEUTRAL_SCORE);
    });

    it('aggregates from available signals', () => {
      const result = RiskScorer.scoreHistoricalRisk({
        priorPhaseCount: 5, avgRetryRate: 0.05, avgBomGaps: 0.05, avgVerificationFailures: 0.05, avgPlanCount: 2,
      });
      // signals: [0.05, 0.05, 0.05, 0.15] => avg = 0.075 => score 1.0
      expect(result.score).toBe(1.0);
    });

    it('handles mixed null signals', () => {
      const result = RiskScorer.scoreHistoricalRisk({
        priorPhaseCount: 3, avgRetryRate: 0.3, avgBomGaps: null, avgVerificationFailures: null, avgPlanCount: null,
      });
      // signals: [0.3] => avg = 0.3 => score 3.0
      expect(result.score).toBe(3.0);
    });

    it('maps high failure rates to high scores', () => {
      const result = RiskScorer.scoreHistoricalRisk({
        priorPhaseCount: 5, avgRetryRate: 0.8, avgBomGaps: 0.7, avgVerificationFailures: 0.9, avgPlanCount: 5,
      });
      // signals: [0.8, 0.7, 0.9, 0.5] => avg = 0.725 => score 5.0
      expect(result.score).toBe(5.0);
    });
  });

  describe('generateMitigations', () => {
    it('generates dependency mitigations for score > 3.0', () => {
      const dims = RiskScorer.scoreDependencyReadiness({ totalDeps: 3, metDeps: 0, unmetDeps: [1, 2, 3] });
      const result = RiskScorer.generateMitigations([dims]);
      expect(result.some(m => m.includes('Complete dependency Phase 1'))).toBe(true);
    });

    it('generates scope complexity mitigations', () => {
      const dims = RiskScorer.scoreScopeComplexity({
        requirementCount: 10, successCriteriaCount: 10, requirementWordCount: 500, integrationMentions: 10,
      });
      const result = RiskScorer.generateMitigations([dims]);
      expect(result.some(m => m.includes('decomposing'))).toBe(true);
    });

    it('generates blast radius mitigations', () => {
      const dims = RiskScorer.scoreBlastRadius({
        downstreamPhaseCount: 8, estimatedFileCount: 20, isDocumentationOnly: false,
      });
      const result = RiskScorer.generateMitigations([dims]);
      expect(result.some(m => m.includes('repomap'))).toBe(true);
    });

    it('generates coverage gap mitigations', () => {
      const dims = RiskScorer.scoreCoverageGap({
        relevantSourceFiles: 10, relevantTestFiles: 1, testRatio: 0.1,
      });
      const result = RiskScorer.generateMitigations([dims]);
      expect(result.some(m => m.includes('test coverage'))).toBe(true);
    });

    it('generates historical risk mitigations', () => {
      const dims = RiskScorer.scoreHistoricalRisk({
        priorPhaseCount: 5, avgRetryRate: 0.8, avgBomGaps: 0.7, avgVerificationFailures: 0.9, avgPlanCount: 5,
      });
      const result = RiskScorer.generateMitigations([dims]);
      expect(result.some(m => m.includes('LESSONS.md'))).toBe(true);
    });

    it('returns empty array when all dimensions <= 3.0', () => {
      const inputs = makeDefaultInputs();
      const assessment = RiskScorer.compute(inputs);
      // Default inputs produce low scores
      expect(assessment.mitigations).toEqual([]);
    });
  });
});
