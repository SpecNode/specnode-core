import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ScoreArbitrator } from './ScoreArbitrator.js';
import type { ConfigManager, PeerReviewConfig } from '../../connectivity/ConfigManager.js';
import type { RawCritiqueOutput, ReviewIteration } from './types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConfigManager(overrides: Partial<PeerReviewConfig> = {}): ConfigManager {
  const defaults: PeerReviewConfig = {
    max_rounds: 3,
    success_threshold: 0.95,
    cost_efficiency_gate: 0.85,
    cost_ratio_limit: 0.5,
    epsilon: 0.001,
    ...overrides,
  };
  return { getPeerReviewConfig: vi.fn().mockReturnValue(defaults) } as never;
}

function makeRawCritique(overrides: Partial<RawCritiqueOutput> = {}): RawCritiqueOutput {
  return {
    adr_score: 0.9,
    logic_score: 0.8,
    efficiency_score: 0.7,
    has_ambiguity: false,
    issues: [],
    ...overrides,
  };
}

function makeNode(id = 'node-01'): { id: string; title: string; node_type: string } {
  return { id, title: `Node ${id}`, node_type: 'implementation' };
}

function makeIteration(round: number, score: number): ReviewIteration {
  return {
    round,
    plan: [makeNode()] as never,
    critique: { ...makeRawCritique(), tightness_score: score },
    score,
    costUsd: 0.01,
  };
}

// ---------------------------------------------------------------------------
// ScoreArbitrator
// ---------------------------------------------------------------------------

describe('ScoreArbitrator', () => {
  let arbitrator: ScoreArbitrator;

  beforeEach(() => {
    vi.clearAllMocks();
    arbitrator = new ScoreArbitrator(makeConfigManager());
  });

  // -----------------------------------------------------------------------
  // calculate()
  // -----------------------------------------------------------------------

  describe('calculate()', () => {
    it('returns base weighted score (0.5*adr + 0.3*logic + 0.2*efficiency)', () => {
      const raw = makeRawCritique({ adr_score: 1.0, logic_score: 1.0, efficiency_score: 1.0 });
      const result = arbitrator.calculate(raw);
      // 1.0*0.5 + 1.0*0.3 + 1.0*0.2 = 1.0
      expect(result.tightness_score).toBeCloseTo(1.0, 5);
    });

    it('applies ambiguity penalty (logic_score *= 0.85)', () => {
      const raw = makeRawCritique({
        adr_score: 1.0,
        logic_score: 1.0,
        efficiency_score: 1.0,
        has_ambiguity: true,
      });
      const result = arbitrator.calculate(raw);
      // 1.0*0.5 + (1.0*0.85)*0.3 + 1.0*0.2 = 0.5 + 0.255 + 0.2 = 0.955
      expect(result.tightness_score).toBeCloseTo(0.955, 5);
    });

    it('applies ADR citation penalty (baseScore *= 0.6)', () => {
      const raw = makeRawCritique({
        adr_score: 1.0,
        logic_score: 1.0,
        efficiency_score: 1.0,
        issues: [
          {
            node_id: 'node-01',
            issue_type: 'ADR',
            severity: 'error',
            message: 'Violates ADR-007',
            remediation_step: 'Fix it',
            citation: 'ADR-007',
          },
        ],
      });
      const result = arbitrator.calculate(raw);
      // base = 1.0*0.5 + 1.0*0.3 + 1.0*0.2 = 1.0; after citation penalty: 1.0 * 0.6 = 0.6
      expect(result.tightness_score).toBeCloseTo(0.6, 5);
    });

    it('stacks both ambiguity and ADR citation penalties', () => {
      const raw = makeRawCritique({
        adr_score: 1.0,
        logic_score: 1.0,
        efficiency_score: 1.0,
        has_ambiguity: true,
        issues: [
          {
            node_id: 'node-01',
            issue_type: 'ADR',
            severity: 'error',
            message: 'Violates ADR-007',
            remediation_step: 'Fix it',
            citation: 'ADR-007',
          },
        ],
      });
      const result = arbitrator.calculate(raw);
      // ambiguity: logic 1.0*0.85 = 0.85
      // base = 1.0*0.5 + 0.85*0.3 + 1.0*0.2 = 0.5 + 0.255 + 0.2 = 0.955
      // citation penalty: 0.955 * 0.6 = 0.573
      expect(result.tightness_score).toBeCloseTo(0.573, 5);
    });

    it('clamps score to [0, 1] — does not exceed 1', () => {
      // Even with maximum scores the formula tops out at 1.0
      const raw = makeRawCritique({ adr_score: 1.0, logic_score: 1.0, efficiency_score: 1.0 });
      const result = arbitrator.calculate(raw);
      expect(result.tightness_score).toBeLessThanOrEqual(1);
      expect(result.tightness_score).toBeGreaterThanOrEqual(0);
    });

    it('clamps score to [0, 1] — does not go below 0', () => {
      const raw = makeRawCritique({ adr_score: 0, logic_score: 0, efficiency_score: 0 });
      const result = arbitrator.calculate(raw);
      expect(result.tightness_score).toBe(0);
    });

    it('returns perfect score when all inputs are 1.0 and no issues', () => {
      const raw = makeRawCritique({
        adr_score: 1.0,
        logic_score: 1.0,
        efficiency_score: 1.0,
        has_ambiguity: false,
        issues: [],
      });
      const result = arbitrator.calculate(raw);
      expect(result.tightness_score).toBe(1.0);
    });

    it('does not apply ADR penalty when citation is empty string', () => {
      const raw = makeRawCritique({
        adr_score: 1.0,
        logic_score: 1.0,
        efficiency_score: 1.0,
        issues: [
          {
            node_id: 'node-01',
            issue_type: 'ADR',
            severity: 'warning',
            message: 'Missing context',
            remediation_step: 'Add context',
            citation: '',
          },
        ],
      });
      const result = arbitrator.calculate(raw);
      // Empty citation is trimmed to '' which has length 0 → no penalty
      expect(result.tightness_score).toBeCloseTo(1.0, 5);
    });
  });

  // -----------------------------------------------------------------------
  // isRegressing()
  // -----------------------------------------------------------------------

  describe('isRegressing()', () => {
    it('returns false on empty history', () => {
      expect(arbitrator.isRegressing(0.5, [])).toBe(false);
    });

    it('returns false when score improves', () => {
      const history = [makeIteration(1, 0.8)];
      expect(arbitrator.isRegressing(0.9, history)).toBe(false);
    });

    it('returns true when score drops below best - epsilon', () => {
      const history = [makeIteration(1, 0.9)];
      // 0.85 < 0.9 - 0.001 = 0.899
      expect(arbitrator.isRegressing(0.85, history)).toBe(true);
    });

    it('returns false when score drops by exactly epsilon (boundary)', () => {
      const history = [makeIteration(1, 0.9)];
      // 0.9 - 0.001 = 0.899 → currentScore = 0.899 is NOT < 0.899
      expect(arbitrator.isRegressing(0.9 - 0.001, history)).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // isOscillating()
  // -----------------------------------------------------------------------

  describe('isOscillating()', () => {
    it('returns false with < 3 history entries', () => {
      const history = [makeIteration(1, 0.9), makeIteration(2, 0.85)];
      expect(arbitrator.isOscillating(history)).toBe(false);
    });

    it('returns true when latest ≈ twoBack (within epsilon)', () => {
      const history = [
        makeIteration(1, 0.9),
        makeIteration(2, 0.8),
        makeIteration(3, 0.9),
      ];
      // |0.9 - 0.9| = 0 < 0.001 → oscillating
      expect(arbitrator.isOscillating(history)).toBe(true);
    });

    it('returns false when scores diverge', () => {
      const history = [
        makeIteration(1, 0.9),
        makeIteration(2, 0.8),
        makeIteration(3, 0.7),
      ];
      // |0.7 - 0.9| = 0.2 ≥ 0.001 → not oscillating
      expect(arbitrator.isOscillating(history)).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // getBest()
  // -----------------------------------------------------------------------

  describe('getBest()', () => {
    it('returns undefined on empty history', () => {
      expect(arbitrator.getBest([])).toBeUndefined();
    });

    it('returns the highest-scoring iteration', () => {
      const history = [
        makeIteration(1, 0.7),
        makeIteration(2, 0.95),
        makeIteration(3, 0.85),
      ];
      const best = arbitrator.getBest(history);
      expect(best).toBeDefined();
      expect(best!.round).toBe(2);
      expect(best!.score).toBe(0.95);
    });
  });
});
