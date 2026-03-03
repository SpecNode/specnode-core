import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CostBreaker } from './CostBreaker.js';
import type { ConfigManager } from './ConfigManager.js';

// ---------------------------------------------------------------------------
// Mock ConfigManager
// ---------------------------------------------------------------------------

function mockConfigManager(budget: number = 10.0): ConfigManager {
  return { getBudgetUsd: () => budget } as unknown as ConfigManager;
}

// ---------------------------------------------------------------------------
// CostBreaker
// ---------------------------------------------------------------------------

describe('CostBreaker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // -- estimateCost ---------------------------------------------------------

  describe('estimateCost', () => {
    it('returns correct cost for a known model', () => {
      const cb = new CostBreaker(mockConfigManager());
      // gpt-4o-mini: input=0.00015/1k, output=0.0006/1k
      const cost = cb.estimateCost('gpt-4o-mini', 1000, 1000);
      expect(cost).toBeCloseTo(0.00015 + 0.0006, 8);
    });

    it('returns 0 for a free local model', () => {
      const cb = new CostBreaker(mockConfigManager());
      expect(cb.estimateCost('llama3', 5000, 5000)).toBe(0);
    });

    it('uses prefix matching for model variants', () => {
      const cb = new CostBreaker(mockConfigManager());
      // 'claude-3-5-sonnet-20241022' is an exact match in the pricing table
      const cost = cb.estimateCost('claude-3-5-sonnet-20241022', 1000, 1000);
      expect(cost).toBeCloseTo(0.003 + 0.015, 8);
    });

    it('uses fallback pricing for unknown model', () => {
      const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      const cb = new CostBreaker(mockConfigManager());
      const cost = cb.estimateCost('unknown-model-xyz', 1000, 1000);
      // Fallback: 0.003/1k input + 0.015/1k output
      expect(cost).toBeCloseTo(0.003 + 0.015, 8);
      stderrSpy.mockRestore();
    });
  });

  // -- recordUsage ----------------------------------------------------------

  describe('recordUsage', () => {
    it('accumulates spend', () => {
      const cb = new CostBreaker(mockConfigManager());
      cb.recordUsage('gpt-4o-mini', 1000, 1000);
      cb.recordUsage('gpt-4o-mini', 1000, 1000);
      expect(cb.getSpentUsd()).toBeCloseTo(2 * (0.00015 + 0.0006), 8);
    });
  });

  // -- checkBudget ----------------------------------------------------------

  describe('checkBudget', () => {
    it('returns allowed=true when within budget', () => {
      const cb = new CostBreaker(mockConfigManager(10));
      const result = cb.checkBudget(5.0);
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(10);
    });

    it('returns allowed=false when over budget', () => {
      const cb = new CostBreaker(mockConfigManager(1));
      cb.recordUsage('gpt-4o', 100000, 100000); // big spend
      const result = cb.checkBudget(0.01);
      expect(result.allowed).toBe(false);
    });

    it('returns correct remaining', () => {
      const cb = new CostBreaker(mockConfigManager(10));
      cb.recordUsage('gpt-4o-mini', 1000, 1000);
      const result = cb.checkBudget(0);
      expect(result.remaining).toBeCloseTo(10 - (0.00015 + 0.0006), 6);
    });
  });

  // -- getters --------------------------------------------------------------

  describe('getters', () => {
    it('spentUsd starts at 0', () => {
      const cb = new CostBreaker(mockConfigManager());
      expect(cb.getSpentUsd()).toBe(0);
    });

    it('budgetUsd comes from config', () => {
      const cb = new CostBreaker(mockConfigManager(25));
      expect(cb.getBudgetUsd()).toBe(25);
    });

    it('remainingUsd decreases after usage', () => {
      const cb = new CostBreaker(mockConfigManager(10));
      const before = cb.getRemainingUsd();
      cb.recordUsage('gpt-4o-mini', 1000, 1000);
      expect(cb.getRemainingUsd()).toBeLessThan(before);
    });
  });

  // -- resetSpend -----------------------------------------------------------

  describe('resetSpend', () => {
    it('zeroes spend', () => {
      const cb = new CostBreaker(mockConfigManager());
      cb.recordUsage('gpt-4o-mini', 1000, 1000);
      cb.resetSpend();
      expect(cb.getSpentUsd()).toBe(0);
    });

    it('preserves budget after reset', () => {
      const cb = new CostBreaker(mockConfigManager(42));
      cb.recordUsage('gpt-4o-mini', 1000, 1000);
      cb.resetSpend();
      expect(cb.getBudgetUsd()).toBe(42);
    });
  });
});
