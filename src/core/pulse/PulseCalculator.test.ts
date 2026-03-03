import { describe, it, expect } from 'vitest';
import { PulseCalculator } from './PulseCalculator.js';
import { METRIC_IDS, NEUTRAL_SCORE } from './types.js';
import type { RawMetrics } from './types.js';

function makeAllPerfectMetrics(): RawMetrics {
  return {
    phase_completion: 1.0,
    bom_compliance: 1.0,
    verification_rate: 1.0,
    test_coverage: 1.0,
    estimation_accuracy: 1.0,
    todo_throughput: 1.0,
    budget_utilization: 0,      // 0 = perfect (no spending)
    stale_count: 0,             // 0 = perfect (no stale)
    plan_to_ship_time: 0,       // 0 = instant (perfect)
    unplanned_additions: 0,     // 0 = perfect
    retry_rate: 0,              // 0 = perfect (no retries)
    provider_status: 1.0,
  };
}

function makeAllNullMetrics(): RawMetrics {
  return {
    phase_completion: null,
    bom_compliance: null,
    verification_rate: null,
    test_coverage: null,
    estimation_accuracy: null,
    todo_throughput: null,
    budget_utilization: null,
    stale_count: null,
    plan_to_ship_time: null,
    unplanned_additions: null,
    retry_rate: null,
    provider_status: null,
  };
}

function makeAllZeroMetrics(): RawMetrics {
  return {
    phase_completion: 0,
    bom_compliance: 0,
    verification_rate: 0,
    test_coverage: 0,
    estimation_accuracy: 0,
    todo_throughput: 0,
    budget_utilization: 1.0,    // 100% = worst
    stale_count: 5,             // 5+ = worst
    plan_to_ship_time: 5,       // 5+ days = worst
    unplanned_additions: 5,     // 5+ = worst
    retry_rate: 1.0,            // 100% = worst
    provider_status: 0,
  };
}

describe('PulseCalculator', () => {
  // --- compute() tests ---

  describe('compute()', () => {
    it('produces composite score from all-perfect metrics', () => {
      const snapshot = PulseCalculator.compute(makeAllPerfectMetrics(), 21, 'v2.2');
      expect(snapshot.compositeScore).toBe(100);
      expect(snapshot.ratingBand).toBe('Excellent');
    });

    it('produces composite score from all-neutral metrics', () => {
      const snapshot = PulseCalculator.compute(makeAllNullMetrics(), 21, 'v2.2');
      expect(snapshot.compositeScore).toBe(50);
      expect(snapshot.ratingBand).toBe('Attention');
    });

    it('produces composite score from all-worst metrics', () => {
      const snapshot = PulseCalculator.compute(makeAllZeroMetrics(), 21, 'v2.2');
      // budget_utilization at 1.0 normalizes to 5 (not 0), contributing 0.25 weighted.
      // composite = round(0.25 * 10) = round(2.5) = 3 (JS rounds half-up via Math.round).
      expect(snapshot.compositeScore).toBe(3);
      expect(snapshot.ratingBand).toBe('Unhealthy');
    });

    it('returns correct phaseNumber and milestone', () => {
      const snapshot = PulseCalculator.compute(makeAllNullMetrics(), 21, 'v2.2');
      expect(snapshot.phaseNumber).toBe(21);
      expect(snapshot.milestone).toBe('v2.2');
    });

    it('returns ISO 8601 capturedAt timestamp', () => {
      const snapshot = PulseCalculator.compute(makeAllNullMetrics(), null, 'unknown');
      expect(snapshot.capturedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });

    it('returns 12 NormalizedMetric entries', () => {
      const snapshot = PulseCalculator.compute(makeAllNullMetrics(), 21, 'v2.2');
      expect(snapshot.metrics).toHaveLength(12);
      const ids = snapshot.metrics.map(m => m.id);
      for (const id of METRIC_IDS) {
        expect(ids).toContain(id);
      }
    });
  });

  // --- normalize() tests ---

  describe('normalize()', () => {
    it('direct ratio: phase_completion 0.75 => 7.5', () => {
      expect(PulseCalculator.normalize('phase_completion', 0.75)).toBe(7.5);
    });

    it('null => NEUTRAL_SCORE 5.0', () => {
      expect(PulseCalculator.normalize('phase_completion', null)).toBe(NEUTRAL_SCORE);
    });

    it('inverse count: stale_count 0 => 10', () => {
      expect(PulseCalculator.normalize('stale_count', 0)).toBe(10);
    });

    it('inverse count: stale_count 3 => 4', () => {
      expect(PulseCalculator.normalize('stale_count', 3)).toBe(4);
    });

    it('inverse count: stale_count 5 => 0 (clamped)', () => {
      expect(PulseCalculator.normalize('stale_count', 5)).toBe(0);
    });

    it('budget_utilization 0 => 10', () => {
      expect(PulseCalculator.normalize('budget_utilization', 0)).toBe(10);
    });

    it('budget_utilization 1.0 => 5', () => {
      expect(PulseCalculator.normalize('budget_utilization', 1.0)).toBe(5);
    });

    it('retry_rate 0 => 10', () => {
      expect(PulseCalculator.normalize('retry_rate', 0)).toBe(10);
    });

    it('retry_rate 0.5 => 5', () => {
      expect(PulseCalculator.normalize('retry_rate', 0.5)).toBe(5);
    });

    it('clamps to [0, 10] range for extreme inputs', () => {
      expect(PulseCalculator.normalize('stale_count', 100)).toBe(0);
      expect(PulseCalculator.normalize('retry_rate', 2.0)).toBe(0);
      expect(PulseCalculator.normalize('phase_completion', 2.0)).toBe(10);
      expect(PulseCalculator.normalize('stale_count', -5)).toBe(10);
    });
  });

  // --- classifyBand() tests ---

  describe('classifyBand()', () => {
    it('95 => Excellent', () => {
      expect(PulseCalculator.classifyBand(95)).toBe('Excellent');
    });

    it('90 => Excellent (boundary)', () => {
      expect(PulseCalculator.classifyBand(90)).toBe('Excellent');
    });

    it('89 => Healthy (boundary)', () => {
      expect(PulseCalculator.classifyBand(89)).toBe('Healthy');
    });

    it('70 => Healthy (boundary)', () => {
      expect(PulseCalculator.classifyBand(70)).toBe('Healthy');
    });

    it('69 => Attention (boundary)', () => {
      expect(PulseCalculator.classifyBand(69)).toBe('Attention');
    });

    it('50 => Attention (boundary)', () => {
      expect(PulseCalculator.classifyBand(50)).toBe('Attention');
    });

    it('49 => Unhealthy (boundary)', () => {
      expect(PulseCalculator.classifyBand(49)).toBe('Unhealthy');
    });

    it('0 => Unhealthy', () => {
      expect(PulseCalculator.classifyBand(0)).toBe('Unhealthy');
    });
  });

  // --- Weighted score verification ---

  describe('weighted score arithmetic', () => {
    it('weighted scores sum correctly', () => {
      const raw: RawMetrics = {
        phase_completion: 0.5,     // normalized: 5.0, weight: 0.10, weighted: 0.50
        bom_compliance: 1.0,       // normalized: 10.0, weight: 0.10, weighted: 1.00
        verification_rate: 0.8,    // normalized: 8.0, weight: 0.10, weighted: 0.80
        test_coverage: 0.6,        // normalized: 6.0, weight: 0.10, weighted: 0.60
        estimation_accuracy: null, // normalized: 5.0, weight: 0.05, weighted: 0.25
        todo_throughput: 0.3,      // normalized: 3.0, weight: 0.10, weighted: 0.30
        budget_utilization: 0.5,   // normalized: 7.5, weight: 0.05, weighted: 0.375
        stale_count: 1,            // normalized: 8.0, weight: 0.10, weighted: 0.80
        plan_to_ship_time: 1,      // normalized: 8.0, weight: 0.05, weighted: 0.40
        unplanned_additions: 2,    // normalized: 6.0, weight: 0.10, weighted: 0.60
        retry_rate: 0.1,           // normalized: 9.0, weight: 0.05, weighted: 0.45
        provider_status: 0.75,     // normalized: 7.5, weight: 0.10, weighted: 0.75
      };

      const snapshot = PulseCalculator.compute(raw, 21, 'v2.2');

      // Manual calculation:
      // sum of weighted = 0.50 + 1.00 + 0.80 + 0.60 + 0.25 + 0.30 + 0.375 + 0.80 + 0.40 + 0.60 + 0.45 + 0.75 = 6.825
      // composite = round(6.825 * 10) = round(68.25) = 68
      expect(snapshot.compositeScore).toBe(68);
      expect(snapshot.ratingBand).toBe('Attention');
    });
  });
});
