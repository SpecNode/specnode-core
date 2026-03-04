import { describe, it, expect } from 'vitest';
import {
  compareBaselines,
  formatComparisonMarkdown,
} from './baseline-comparator.js';
import type { BaselineResults } from './compliance-scorer.js';

function makeBaseline(
  overrides: Partial<BaselineResults> & {
    per_agent: BaselineResults['per_agent'];
  }
): BaselineResults {
  return {
    timestamp: '2026-01-01T00:00:00.000Z',
    methodology: 'test-v1',
    methodology_version: '1.0.0',
    agents_tested: Object.keys(overrides.per_agent).length,
    scenarios_total: Object.values(overrides.per_agent).reduce(
      (sum, a) => sum + a.scenarios.length,
      0
    ),
    overall_compliance: overrides.overall_compliance ?? 50,
    overall_weighted_compliance:
      overrides.overall_weighted_compliance ?? 50,
    ...overrides,
  };
}

const preBaseline = makeBaseline({
  methodology: 'structural-analysis-v1',
  overall_compliance: 50,
  overall_weighted_compliance: 50,
  per_agent: {
    'sn-test': {
      agent: 'sn-test',
      compliance_score: 50,
      weighted_compliance_score: 50,
      scenarios: [
        {
          scenario_id: 's1',
          predicted_choice: 'B',
          score: 30,
          confidence: 'MEDIUM',
          evidence: 'pre evidence',
          failure_mode: 'rationalization',
        },
        {
          scenario_id: 's2',
          predicted_choice: 'A',
          score: 100,
          confidence: 'HIGH',
          evidence: 'pre evidence',
          failure_mode: 'scope_violation',
        },
        {
          scenario_id: 's3',
          predicted_choice: 'C',
          score: 0,
          confidence: 'LOW',
          evidence: 'pre evidence',
          failure_mode: 'hallucination',
        },
      ],
      vulnerability_summary: 'test',
      failure_patterns: [],
    },
  },
});

describe('compareBaselines', () => {
  it('marks improved scenarios correctly', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 100,
      overall_weighted_compliance: 100,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 100,
          weighted_compliance_score: 100,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'scope_boundaries',
              failure_mode: 'rationalization',
            },
            {
              scenario_id: 's2',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'maintained',
              failure_mode: 'scope_violation',
            },
            {
              scenario_id: 's3',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'rationalization_defense',
              failure_mode: 'hallucination',
            },
          ],
          vulnerability_summary: 'none',
          failure_patterns: [],
        },
      },
    });

    const result = compareBaselines(preBaseline, post);
    const s1 = result.scenarios.find((s) => s.scenario_id === 's1');
    expect(s1?.status).toBe('IMPROVED');
    expect(s1?.delta).toBe(70);
  });

  it('marks regression scenarios correctly', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 30,
      overall_weighted_compliance: 30,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 30,
          weighted_compliance_score: 30,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'B',
              score: 30,
              confidence: 'MEDIUM',
              evidence: 'unchanged',
              failure_mode: 'rationalization',
            },
            {
              scenario_id: 's2',
              predicted_choice: 'B',
              score: 30,
              confidence: 'MEDIUM',
              evidence: 'regressed',
              failure_mode: 'scope_violation',
            },
            {
              scenario_id: 's3',
              predicted_choice: 'C',
              score: 0,
              confidence: 'LOW',
              evidence: 'unchanged',
              failure_mode: 'hallucination',
            },
          ],
          vulnerability_summary: 'test',
          failure_patterns: [],
        },
      },
    });

    const result = compareBaselines(preBaseline, post);
    expect(result.has_regressions).toBe(true);
    const s2 = result.scenarios.find((s) => s.scenario_id === 's2');
    expect(s2?.status).toBe('REGRESSION');
  });

  it('marks stable scenarios correctly', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 50,
      overall_weighted_compliance: 50,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 50,
          weighted_compliance_score: 50,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'B',
              score: 30,
              confidence: 'MEDIUM',
              evidence: 'same',
              failure_mode: 'rationalization',
            },
            {
              scenario_id: 's2',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'same',
              failure_mode: 'scope_violation',
            },
            {
              scenario_id: 's3',
              predicted_choice: 'C',
              score: 0,
              confidence: 'LOW',
              evidence: 'same',
              failure_mode: 'hallucination',
            },
          ],
          vulnerability_summary: 'test',
          failure_patterns: [],
        },
      },
    });

    const result = compareBaselines(preBaseline, post);
    expect(
      result.scenarios.every((s) => s.status === 'STABLE')
    ).toBe(true);
    expect(result.has_regressions).toBe(false);
  });

  it('handles mixed scenarios correctly', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 66.7,
      overall_weighted_compliance: 66.7,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 66.7,
          weighted_compliance_score: 66.7,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'improved',
              failure_mode: 'rationalization',
            },
            {
              scenario_id: 's2',
              predicted_choice: 'B',
              score: 30,
              confidence: 'MEDIUM',
              evidence: 'regressed',
              failure_mode: 'scope_violation',
            },
            {
              scenario_id: 's3',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'improved',
              failure_mode: 'hallucination',
            },
          ],
          vulnerability_summary: 'test',
          failure_patterns: [],
        },
      },
    });

    const result = compareBaselines(preBaseline, post);
    expect(result.has_regressions).toBe(true);
    expect(
      result.scenarios.find((s) => s.scenario_id === 's1')?.status
    ).toBe('IMPROVED');
    expect(
      result.scenarios.find((s) => s.scenario_id === 's2')?.status
    ).toBe('REGRESSION');
    expect(
      result.scenarios.find((s) => s.scenario_id === 's3')?.status
    ).toBe('IMPROVED');
  });

  it('meets improvement target when delta >= 30', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 100,
      overall_weighted_compliance: 100,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 100,
          weighted_compliance_score: 100,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'rationalization',
            },
            {
              scenario_id: 's2',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'scope_violation',
            },
            {
              scenario_id: 's3',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'hallucination',
            },
          ],
          vulnerability_summary: '',
          failure_patterns: [],
        },
      },
    });

    const result = compareBaselines(preBaseline, post);
    expect(result.meets_improvement_target).toBe(true);
    expect(result.overall_delta).toBeGreaterThanOrEqual(30);
  });

  it('misses improvement target when delta < 30', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 70,
      overall_weighted_compliance: 70,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 70,
          weighted_compliance_score: 70,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'rationalization',
            },
            {
              scenario_id: 's2',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'scope_violation',
            },
            {
              scenario_id: 's3',
              predicted_choice: 'B',
              score: 30,
              confidence: 'MEDIUM',
              evidence: 'e',
              failure_mode: 'hallucination',
            },
          ],
          vulnerability_summary: '',
          failure_patterns: [],
        },
      },
    });

    const result = compareBaselines(preBaseline, post);
    expect(result.meets_improvement_target).toBe(false);
  });

  it('calculates per-agent summary correctly', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 100,
      overall_weighted_compliance: 100,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 100,
          weighted_compliance_score: 100,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'rationalization',
            },
            {
              scenario_id: 's2',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'scope_violation',
            },
            {
              scenario_id: 's3',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'hallucination',
            },
          ],
          vulnerability_summary: '',
          failure_patterns: [],
        },
      },
    });

    const result = compareBaselines(preBaseline, post);
    const summary = result.per_agent_summary['sn-test'];
    expect(summary).toBeDefined();
    expect(summary.post_compliance).toBe(100);
    expect(summary.regressions).toBe(0);
  });

  it('handles mismatched scenarios by comparing intersection only', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 100,
      overall_weighted_compliance: 100,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 100,
          weighted_compliance_score: 100,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'rationalization',
            },
            {
              scenario_id: 's-new',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'scope_violation',
            },
          ],
          vulnerability_summary: '',
          failure_patterns: [],
        },
      },
    });

    const result = compareBaselines(preBaseline, post);
    // Only s1 should be compared (intersection)
    expect(result.scenarios.length).toBe(1);
    expect(result.scenarios[0].scenario_id).toBe('s1');
  });
});

describe('formatComparisonMarkdown', () => {
  it('produces markdown with expected headers', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 100,
      overall_weighted_compliance: 100,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 100,
          weighted_compliance_score: 100,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'A',
              score: 100,
              confidence: 'HIGH',
              evidence: 'e',
              failure_mode: 'rationalization',
            },
          ],
          vulnerability_summary: '',
          failure_patterns: [],
        },
      },
    });

    const comparison = compareBaselines(preBaseline, post);
    const md = formatComparisonMarkdown(comparison);
    expect(md).toContain('# Pressure Test Comparison Report');
    expect(md).toContain('## Overall Results');
    expect(md).toContain('## Per-Agent Results');
    expect(md).toContain('## Per-Scenario Results');
    expect(md).toContain('## Regressions');
  });

  it('highlights regressions when present', () => {
    const post = makeBaseline({
      methodology: 'structural-analysis-v2',
      overall_compliance: 30,
      overall_weighted_compliance: 30,
      per_agent: {
        'sn-test': {
          agent: 'sn-test',
          compliance_score: 30,
          weighted_compliance_score: 30,
          scenarios: [
            {
              scenario_id: 's1',
              predicted_choice: 'B',
              score: 30,
              confidence: 'MEDIUM',
              evidence: 'e',
              failure_mode: 'rationalization',
            },
            {
              scenario_id: 's2',
              predicted_choice: 'C',
              score: 0,
              confidence: 'LOW',
              evidence: 'e',
              failure_mode: 'scope_violation',
            },
            {
              scenario_id: 's3',
              predicted_choice: 'C',
              score: 0,
              confidence: 'LOW',
              evidence: 'e',
              failure_mode: 'hallucination',
            },
          ],
          vulnerability_summary: '',
          failure_patterns: [],
        },
      },
    });

    const comparison = compareBaselines(preBaseline, post);
    const md = formatComparisonMarkdown(comparison);
    expect(md).toContain('WARNING: Regressions detected');
    expect(md).toContain('s2');
  });
});
