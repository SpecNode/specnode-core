import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { SCHEMA } from '../schema.js';
import { BudgetTracker } from './BudgetTracker.js';

// ---------------------------------------------------------------------------
// BudgetTracker — in-memory SQLite tests
// ---------------------------------------------------------------------------

describe('BudgetTracker', () => {
  let db: Database.Database;

  beforeEach(() => {
    BudgetTracker.resetInstance();
    db = new Database(':memory:');
    db.exec(SCHEMA);
  });

  afterEach(() => {
    BudgetTracker.resetInstance();
    db.close();
  });

  // -- Singleton ------------------------------------------------------------

  describe('Singleton', () => {
    it('throws without limit/db on first call', () => {
      expect(() => BudgetTracker.getInstance()).toThrow(/First call must supply/);
    });

    it('returns the same instance on subsequent calls', () => {
      const a = BudgetTracker.getInstance(10, db);
      const b = BudgetTracker.getInstance();
      expect(a).toBe(b);
    });

    it('resetInstance allows creating a new instance', () => {
      const a = BudgetTracker.getInstance(10, db);
      BudgetTracker.resetInstance();
      const newDb = new Database(':memory:');
      newDb.exec(SCHEMA);
      const b = BudgetTracker.getInstance(20, newDb);
      expect(a).not.toBe(b);
      expect(b.getLimit()).toBe(20);
      newDb.close();
    });
  });

  // -- addUsage -------------------------------------------------------------

  describe('addUsage', () => {
    it('accumulates known model cost', () => {
      const bt = BudgetTracker.getInstance(10, db);
      bt.addUsage('openai', 'gpt-4o-mini', 1000, 1000, 'run-1');
      expect(bt.getCurrentSpend()).toBeGreaterThan(0);
    });

    it('uses fallback pricing for unknown model', () => {
      const bt = BudgetTracker.getInstance(10, db);
      bt.addUsage('custom', 'unknown-model', 1000, 1000, 'run-1');
      expect(bt.getCurrentSpend()).toBeGreaterThan(0);
    });

    it('inserts a token_usage row', () => {
      const bt = BudgetTracker.getInstance(10, db);
      bt.addUsage('openai', 'gpt-4o-mini', 500, 200, 'run-1', 'node-01');
      const rows = db.prepare('SELECT * FROM token_usage').all();
      expect(rows).toHaveLength(1);
    });
  });

  // -- Budget queries -------------------------------------------------------

  describe('Budget queries', () => {
    it('getCurrentSpend starts at 0', () => {
      const bt = BudgetTracker.getInstance(10, db);
      expect(bt.getCurrentSpend()).toBe(0);
    });

    it('getRemainingBudget decreases after usage', () => {
      const bt = BudgetTracker.getInstance(10, db);
      const before = bt.getRemainingBudget();
      bt.addUsage('openai', 'gpt-4o-mini', 1000, 1000, 'run-1');
      expect(bt.getRemainingBudget()).toBeLessThan(before);
    });

    it('canAfford returns true when within budget', () => {
      const bt = BudgetTracker.getInstance(10, db);
      expect(bt.canAfford(5)).toBe(true);
    });

    it('canAfford returns false when over budget', () => {
      const bt = BudgetTracker.getInstance(0.001, db);
      bt.addUsage('openai', 'gpt-4o', 10000, 10000, 'run-1');
      expect(bt.canAfford(0.01)).toBe(false);
    });

    it('getLimit returns configured value', () => {
      const bt = BudgetTracker.getInstance(42, db);
      expect(bt.getLimit()).toBe(42);
    });
  });

  // -- Events ---------------------------------------------------------------

  describe('Events', () => {
    it('emits warning at 80%', () => {
      const bt = BudgetTracker.getInstance(0.001, db);
      let warned = false;
      bt.on('warning', () => { warned = true; });
      // Use a known model to get predictable cost
      // gpt-4o: input=0.005/1k, output=0.015/1k → 1000 tokens each = $0.02 total
      // With limit 0.001, this will blow past 80%
      bt.addUsage('openai', 'gpt-4o', 1000, 1000, 'run-1');
      expect(warned).toBe(true);
    });

    it('emits exceeded at 100%', () => {
      const bt = BudgetTracker.getInstance(0.001, db);
      let exceeded = false;
      bt.on('exceeded', () => { exceeded = true; });
      bt.addUsage('openai', 'gpt-4o', 1000, 1000, 'run-1');
      expect(exceeded).toBe(true);
    });

    it('warning fires exactly once', () => {
      const bt = BudgetTracker.getInstance(0.001, db);
      let count = 0;
      bt.on('warning', () => { count++; });
      bt.addUsage('openai', 'gpt-4o', 1000, 1000, 'run-1');
      bt.addUsage('openai', 'gpt-4o', 1000, 1000, 'run-1');
      expect(count).toBe(1);
    });

    it('exceeded fires exactly once', () => {
      const bt = BudgetTracker.getInstance(0.001, db);
      let count = 0;
      bt.on('exceeded', () => { count++; });
      bt.addUsage('openai', 'gpt-4o', 1000, 1000, 'run-1');
      bt.addUsage('openai', 'gpt-4o', 1000, 1000, 'run-1');
      expect(count).toBe(1);
    });
  });
});
