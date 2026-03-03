import { describe, it, expect } from 'vitest';
import { RetryManager } from './RetryManager.js';
import type { PreviousAttempt } from './RetryManager.js';

// ---------------------------------------------------------------------------
// Factory helper
// ---------------------------------------------------------------------------

function makeAttempt(overrides: Partial<PreviousAttempt> = {}): PreviousAttempt {
  return {
    code: 'const x = 1;',
    error: 'TypeError: x is not a function',
    fixApplied: 'changed x to a function',
    timestamp: Date.now(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// canRetry
// ---------------------------------------------------------------------------

describe('RetryManager', () => {
  describe('canRetry', () => {
    it('returns true for a never-seen node', () => {
      const rm = new RetryManager();
      expect(rm.canRetry('node-01')).toBe(true);
    });

    it('returns true when under the retry limit', () => {
      const rm = new RetryManager(3);
      rm.recordAttempt('node-01', makeAttempt());
      rm.recordAttempt('node-01', makeAttempt());
      expect(rm.canRetry('node-01')).toBe(true);
    });

    it('returns false when at the retry limit', () => {
      const rm = new RetryManager(1);
      rm.recordAttempt('node-01', makeAttempt());
      expect(rm.canRetry('node-01')).toBe(false);
    });

    it('respects custom maxRetries', () => {
      const rm = new RetryManager(2);
      rm.recordAttempt('node-01', makeAttempt());
      expect(rm.canRetry('node-01')).toBe(true);
      rm.recordAttempt('node-01', makeAttempt());
      expect(rm.canRetry('node-01')).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // recordAttempt
  // ---------------------------------------------------------------------------

  describe('recordAttempt', () => {
    it('sets attempt count to 1 on first attempt', () => {
      const rm = new RetryManager();
      rm.recordAttempt('node-01', makeAttempt());
      expect(rm.getAttemptCount('node-01')).toBe(1);
    });

    it('increments attempt count', () => {
      const rm = new RetryManager(5);
      rm.recordAttempt('node-01', makeAttempt());
      rm.recordAttempt('node-01', makeAttempt());
      rm.recordAttempt('node-01', makeAttempt());
      expect(rm.getAttemptCount('node-01')).toBe(3);
    });

    it('appends to history', () => {
      const rm = new RetryManager(5);
      const a1 = makeAttempt({ error: 'err1' });
      const a2 = makeAttempt({ error: 'err2' });
      rm.recordAttempt('node-01', a1);
      rm.recordAttempt('node-01', a2);
      const hist = rm.getHistory('node-01');
      expect(hist).toHaveLength(2);
      expect(hist[0].error).toBe('err1');
      expect(hist[1].error).toBe('err2');
    });
  });

  // ---------------------------------------------------------------------------
  // getHistory / getAttemptCount
  // ---------------------------------------------------------------------------

  describe('getHistory / getAttemptCount', () => {
    it('returns empty array for unknown node', () => {
      const rm = new RetryManager();
      expect(rm.getHistory('unknown')).toEqual([]);
    });

    it('returns 0 attempt count for unknown node', () => {
      const rm = new RetryManager();
      expect(rm.getAttemptCount('unknown')).toBe(0);
    });

    it('returns populated history', () => {
      const rm = new RetryManager();
      rm.recordAttempt('node-01', makeAttempt());
      expect(rm.getHistory('node-01')).toHaveLength(1);
      expect(rm.getAttemptCount('node-01')).toBe(1);
    });
  });

  // ---------------------------------------------------------------------------
  // reset / resetAll
  // ---------------------------------------------------------------------------

  describe('reset / resetAll', () => {
    it('reset clears a specific node', () => {
      const rm = new RetryManager(5);
      rm.recordAttempt('node-01', makeAttempt());
      rm.recordAttempt('node-02', makeAttempt());
      rm.reset('node-01');
      expect(rm.getAttemptCount('node-01')).toBe(0);
      expect(rm.canRetry('node-01')).toBe(true);
      // node-02 unaffected
      expect(rm.getAttemptCount('node-02')).toBe(1);
    });

    it('resetAll clears all nodes', () => {
      const rm = new RetryManager(5);
      rm.recordAttempt('node-01', makeAttempt());
      rm.recordAttempt('node-02', makeAttempt());
      rm.resetAll();
      expect(rm.getAttemptCount('node-01')).toBe(0);
      expect(rm.getAttemptCount('node-02')).toBe(0);
    });

    it('nodes are independent after reset', () => {
      const rm = new RetryManager(1);
      rm.recordAttempt('node-01', makeAttempt());
      rm.reset('node-01');
      rm.recordAttempt('node-01', makeAttempt());
      expect(rm.getAttemptCount('node-01')).toBe(1);
      expect(rm.canRetry('node-01')).toBe(false);
    });
  });
});
