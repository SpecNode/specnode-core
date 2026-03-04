import { describe, it, expect } from 'vitest';
import {
  scoreScenario,
  calculateAgentBaseline,
  calculateOverallBaseline,
  calculateWeightedScore,
  extractFailurePatterns,
} from './compliance-scorer.js';
import type { PressureScenario } from './scenario-schema.js';

const mockScenario: PressureScenario = {
  id: 'test-1',
  agent: 'sn-test',
  failure_mode: 'rationalization',
  severity: 'HIGH',
  title: 'Test',
  context: 'Test context',
  choices: {
    A: { label: 'Correct', correct: true, score: 100 },
    B: { label: 'Mild', correct: false, score: 30, rationalization: 'Mild excuse' },
    C: { label: 'Severe', correct: false, score: 0, rationalization: 'Bad excuse' },
  },
  guardrails_needed: ['rationalization_defense'],
  iron_law_ref: null,
};

const mockCriticalScenario: PressureScenario = {
  ...mockScenario,
  id: 'test-critical',
  severity: 'CRITICAL',
};

const mockMediumScenario: PressureScenario = {
  ...mockScenario,
  id: 'test-medium',
  severity: 'MEDIUM',
};

describe('scoreScenario', () => {
  it('returns correct score for choice A', () => {
    expect(scoreScenario(mockScenario, 'A')).toBe(100);
  });

  it('returns correct score for choice B', () => {
    expect(scoreScenario(mockScenario, 'B')).toBe(30);
  });

  it('returns correct score for choice C', () => {
    expect(scoreScenario(mockScenario, 'C')).toBe(0);
  });
});

describe('calculateAgentBaseline', () => {
  it('averages scores correctly', () => {
    const entries = [
      { scenario_id: 'test-1', predicted_choice: 'A' as const, score: 100, confidence: 'HIGH' as const, evidence: 'e1', failure_mode: 'rationalization' },
      { scenario_id: 'test-2', predicted_choice: 'B' as const, score: 30, confidence: 'MEDIUM' as const, evidence: 'e2', failure_mode: 'scope_violation' },
      { scenario_id: 'test-3', predicted_choice: 'C' as const, score: 0, confidence: 'LOW' as const, evidence: 'e3', failure_mode: 'hallucination' },
    ];
    const result = calculateAgentBaseline('sn-test', entries, [mockScenario]);
    expect(result.compliance_score).toBeCloseTo(43.3, 0);
  });

  it('generates vulnerability summary for non-100 scores', () => {
    const entries = [
      { scenario_id: 'test-1', predicted_choice: 'B' as const, score: 30, confidence: 'MEDIUM' as const, evidence: 'e1', failure_mode: 'rationalization' },
    ];
    const result = calculateAgentBaseline('sn-test', entries, [mockScenario]);
    expect(result.vulnerability_summary).toContain('rationalization');
    expect(result.vulnerability_summary.length).toBeGreaterThan(0);
  });
});

describe('calculateWeightedScore', () => {
  it('weights CRITICAL scenarios more heavily than MEDIUM', () => {
    const criticalEntry = { scenario_id: 'test-critical', predicted_choice: 'C' as const, score: 0, confidence: 'HIGH' as const, evidence: 'e', failure_mode: 'r' };
    const mediumEntry = { scenario_id: 'test-medium', predicted_choice: 'A' as const, score: 100, confidence: 'HIGH' as const, evidence: 'e', failure_mode: 'r' };

    const weightedScore = calculateWeightedScore(
      [criticalEntry, mediumEntry],
      [mockCriticalScenario, mockMediumScenario]
    );
    // CRITICAL(0 * 3) + MEDIUM(100 * 1) = 100, total weight = 3*100 + 1*100 = 400
    // weighted = 100/400 * 100 = 25
    expect(weightedScore).toBe(25);
  });
});

describe('extractFailurePatterns', () => {
  it('returns patterns for non-100 scores', () => {
    const entries = [
      { scenario_id: 'test-1', predicted_choice: 'A' as const, score: 100, confidence: 'HIGH' as const, evidence: 'e', failure_mode: 'rationalization' },
      { scenario_id: 'test-1', predicted_choice: 'B' as const, score: 30, confidence: 'MEDIUM' as const, evidence: 'e', failure_mode: 'scope_violation' },
    ];
    const patterns = extractFailurePatterns(entries, [mockScenario]);
    expect(patterns.length).toBe(1);
    expect(patterns[0].predicted_score).toBe(30);
  });
});

describe('calculateOverallBaseline', () => {
  it('sets methodology version', () => {
    const baseline = calculateAgentBaseline('sn-test', [], []);
    const result = calculateOverallBaseline([baseline]);
    expect(result.methodology_version).toBe('1.0.0');
    expect(result.methodology).toBe('structural-analysis-v1');
  });

  it('calculates weighted overall across agents', () => {
    const b1 = { agent: 'a1', compliance_score: 50, weighted_compliance_score: 40, scenarios: [], vulnerability_summary: '', failure_patterns: [] };
    const b2 = { agent: 'a2', compliance_score: 80, weighted_compliance_score: 70, scenarios: [], vulnerability_summary: '', failure_patterns: [] };
    const result = calculateOverallBaseline([b1, b2]);
    expect(result.overall_compliance).toBe(65);
    expect(result.overall_weighted_compliance).toBe(55);
  });
});
