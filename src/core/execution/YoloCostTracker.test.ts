import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { SCHEMA } from '../schema.js';
import { StateManager } from '../StateManager.js';
import { YoloCostTracker } from './YoloCostTracker.js';
import type {
  PhaseCompletionRecord,
  WaveSummary,
  ModelBreakdownEntry,
  MilestoneSummary,
} from './YoloCostTracker.js';

// ---------------------------------------------------------------------------
// YoloCostTracker
// ---------------------------------------------------------------------------

describe('YoloCostTracker', () => {
  let tracker: YoloCostTracker;

  beforeEach(() => {
    tracker = new YoloCostTracker('test-run-001', 50);
  });

  // --- Construction ---
  describe('constructor', () => {
    it('initializes with zero cost', () => {
      expect(tracker.getTotalCost()).toBe(0);
    });

    it('defaults budget to $50 when not specified', () => {
      const t = new YoloCostTracker('run');
      expect(t.getRemainingBudget()).toBe(50);
    });

    it('accepts custom budget limit', () => {
      const t = new YoloCostTracker('run', 100);
      expect(t.getRemainingBudget()).toBe(100);
    });

    it('stores the runId', () => {
      expect(tracker.runId).toBe('test-run-001');
    });
  });

  // --- recordPhaseComplete ---
  describe('recordPhaseComplete', () => {
    it('records a phase and accumulates cost', () => {
      tracker.recordPhaseComplete(32, 'YOLO Cost', 0, 'claude-sonnet-4-20250514', 10000, 5000, 30000);
      expect(tracker.getTotalCost()).toBeGreaterThan(0);
      expect(tracker.getRecords()).toHaveLength(1);
    });

    it('accumulates costs across multiple phases', () => {
      tracker.recordPhaseComplete(32, 'Phase A', 0, 'claude-sonnet-4-20250514', 10000, 5000, 30000);
      const cost1 = tracker.getTotalCost();
      tracker.recordPhaseComplete(33, 'Phase B', 0, 'claude-sonnet-4-20250514', 10000, 5000, 30000);
      expect(tracker.getTotalCost()).toBeGreaterThan(cost1);
    });

    it('uses fallback pricing for unknown models', () => {
      tracker.recordPhaseComplete(32, 'Phase', 0, 'unknown-model-xyz', 1000, 1000, 10000);
      expect(tracker.getTotalCost()).toBeGreaterThan(0);
    });

    it('clamps negative token counts to zero', () => {
      tracker.recordPhaseComplete(32, 'Phase', 0, 'claude-sonnet-4-20250514', -500, -200, 10000);
      expect(tracker.getTotalCost()).toBe(0); // zero tokens = zero cost
      expect(tracker.getRecords()[0].inputTokens).toBe(0);
      expect(tracker.getRecords()[0].outputTokens).toBe(0);
    });

    it('returns warning=false, exceeded=false when under 80%', () => {
      const result = tracker.recordPhaseComplete(32, 'Phase', 0, 'claude-haiku-3-20250414', 100, 100, 1000);
      expect(result.warning).toBe(false);
      expect(result.exceeded).toBe(false);
    });

    it('correctly estimates cost for claude-opus-4-6', () => {
      // opus: (1000/1000)*0.015 + (1000/1000)*0.075 = $0.09
      tracker.recordPhaseComplete(1, 'P', 0, 'claude-opus-4-6', 1000, 1000, 1000);
      expect(tracker.getTotalCost()).toBeCloseTo(0.09, 4);
    });

    it('correctly estimates cost for claude-sonnet-4-20250514', () => {
      // sonnet: (1000/1000)*0.003 + (1000/1000)*0.015 = $0.018
      tracker.recordPhaseComplete(1, 'P', 0, 'claude-sonnet-4-20250514', 1000, 1000, 1000);
      expect(tracker.getTotalCost()).toBeCloseTo(0.018, 4);
    });

    it('correctly estimates cost for claude-haiku-3-20250414', () => {
      // haiku: (1000/1000)*0.0008 + (1000/1000)*0.004 = $0.0048
      tracker.recordPhaseComplete(1, 'P', 0, 'claude-haiku-3-20250414', 1000, 1000, 1000);
      expect(tracker.getTotalCost()).toBeCloseTo(0.0048, 4);
    });
  });

  // --- Budget thresholds ---
  describe('budget thresholds', () => {
    it('fires warning at 80% of budget', () => {
      const t = new YoloCostTracker('run', 0.01); // very low budget
      const result = t.recordPhaseComplete(1, 'P', 0, 'claude-opus-4-6', 1000, 1000, 1000);
      // opus pricing: $0.09 >> $0.01
      expect(result.warning).toBe(true);
    });

    it('fires exceeded at 100% of budget', () => {
      const t = new YoloCostTracker('run', 0.01);
      const result = t.recordPhaseComplete(1, 'P', 0, 'claude-opus-4-6', 1000, 1000, 1000);
      expect(result.exceeded).toBe(true);
    });

    it('warning fires only once', () => {
      const t = new YoloCostTracker('run', 0.01);
      const r1 = t.recordPhaseComplete(1, 'P', 0, 'claude-opus-4-6', 1000, 1000, 1000);
      const r2 = t.recordPhaseComplete(2, 'P', 0, 'claude-opus-4-6', 1000, 1000, 1000);
      expect(r1.warning).toBe(true);
      expect(r2.warning).toBe(false); // already fired
    });

    it('exceeded fires only once', () => {
      const t = new YoloCostTracker('run', 0.01);
      t.recordPhaseComplete(1, 'P', 0, 'claude-opus-4-6', 1000, 1000, 1000);
      const r2 = t.recordPhaseComplete(2, 'P', 0, 'claude-opus-4-6', 1000, 1000, 1000);
      expect(r2.exceeded).toBe(false); // already fired in first call
    });

    it('no threshold fires when budget is 0 (disabled)', () => {
      const t = new YoloCostTracker('run', 0);
      const result = t.recordPhaseComplete(1, 'P', 0, 'claude-opus-4-6', 100000, 100000, 1000);
      expect(result.warning).toBe(false);
      expect(result.exceeded).toBe(false);
    });
  });

  // --- getBudgetUsagePercent ---
  describe('getBudgetUsagePercent', () => {
    it('returns 0 when no phases recorded', () => {
      expect(tracker.getBudgetUsagePercent()).toBe(0);
    });

    it('returns percentage based on budget limit', () => {
      tracker.recordPhaseComplete(1, 'P', 0, 'claude-sonnet-4-20250514', 10000, 5000, 1000);
      expect(tracker.getBudgetUsagePercent()).toBeGreaterThan(0);
    });

    it('returns 0 when budget limit is 0 (disabled)', () => {
      const t = new YoloCostTracker('run', 0);
      t.recordPhaseComplete(1, 'P', 0, 'claude-opus-4-6', 10000, 5000, 1000);
      expect(t.getBudgetUsagePercent()).toBe(0);
    });
  });

  // --- getWaveSummary ---
  describe('getWaveSummary', () => {
    it('returns empty summary for wave with no phases', () => {
      const summary = tracker.getWaveSummary(99);
      expect(summary.phaseCount).toBe(0);
      expect(summary.totalCostUsd).toBe(0);
      expect(summary.wallTimeMs).toBe(0);
    });

    it('aggregates phases within a wave', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      tracker.recordPhaseComplete(2, 'B', 0, 'claude-sonnet-4-20250514', 3000, 1000, 8000);
      const summary = tracker.getWaveSummary(0);
      expect(summary.phaseCount).toBe(2);
      expect(summary.totalInputTokens).toBe(8000);
      expect(summary.totalOutputTokens).toBe(3000);
      expect(summary.totalCostUsd).toBeGreaterThan(0);
    });

    it('separates phases by wave index', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      tracker.recordPhaseComplete(2, 'B', 1, 'claude-sonnet-4-20250514', 3000, 1000, 8000);
      expect(tracker.getWaveSummary(0).phaseCount).toBe(1);
      expect(tracker.getWaveSummary(1).phaseCount).toBe(1);
    });

    it('wall time is max of parallel phases (not sum)', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 5000, 2000, 30000);
      tracker.recordPhaseComplete(2, 'B', 0, 'claude-sonnet-4-20250514', 3000, 1000, 20000);
      const summary = tracker.getWaveSummary(0);
      expect(summary.wallTimeMs).toBe(30000); // max, not 50000 (sum)
    });
  });

  // --- getModelBreakdown ---
  describe('getModelBreakdown', () => {
    it('returns empty array when no phases recorded', () => {
      expect(tracker.getModelBreakdown()).toHaveLength(0);
    });

    it('groups costs by model', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-opus-4-6', 5000, 2000, 10000);
      tracker.recordPhaseComplete(2, 'B', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      const breakdown = tracker.getModelBreakdown();
      expect(breakdown).toHaveLength(2);
    });

    it('sorts by cost descending (opus > sonnet)', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-opus-4-6', 5000, 2000, 10000);
      tracker.recordPhaseComplete(2, 'B', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      const breakdown = tracker.getModelBreakdown();
      expect(breakdown[0].model).toBe('claude-opus-4-6');
      expect(breakdown[0].costUsd).toBeGreaterThan(breakdown[1].costUsd);
    });

    it('sums tokens per model across phases', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      tracker.recordPhaseComplete(2, 'B', 1, 'claude-sonnet-4-20250514', 3000, 1000, 8000);
      const breakdown = tracker.getModelBreakdown();
      expect(breakdown).toHaveLength(1);
      expect(breakdown[0].inputTokens).toBe(8000);
      expect(breakdown[0].outputTokens).toBe(3000);
    });

    it('percentages sum to 100', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-opus-4-6', 5000, 2000, 10000);
      tracker.recordPhaseComplete(2, 'B', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      const breakdown = tracker.getModelBreakdown();
      const totalPct = breakdown.reduce((s, e) => s + e.percentage, 0);
      expect(totalPct).toBeCloseTo(100, 0);
    });

    it('does not include models that were not used', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      const breakdown = tracker.getModelBreakdown();
      expect(breakdown).toHaveLength(1);
      expect(breakdown[0].model).toBe('claude-sonnet-4-20250514');
    });
  });

  // --- getSpeedupFactor ---
  describe('getSpeedupFactor', () => {
    it('returns 1.0 when no phases recorded', () => {
      expect(tracker.getSpeedupFactor()).toBe(1.0);
    });

    it('returns >= 1.0 for parallel execution', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 1000, 500, 10000);
      tracker.recordPhaseComplete(2, 'B', 0, 'claude-sonnet-4-20250514', 1000, 500, 10000);
      // Sequential estimate = 20000ms, actual elapsed is very small in test
      const factor = tracker.getSpeedupFactor();
      expect(factor).toBeGreaterThanOrEqual(1.0);
    });

    it('excludes checkpoint time from actual wall time', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 1000, 500, 10000);
      const factorBefore = tracker.getSpeedupFactor();
      tracker.addCheckpointTime(5000);
      const factorAfter = tracker.getSpeedupFactor();
      // With checkpoint excluded, actual time is smaller, so speedup should be higher or equal
      expect(factorAfter).toBeGreaterThanOrEqual(factorBefore);
    });
  });

  // --- getMilestoneSummary ---
  describe('getMilestoneSummary', () => {
    it('returns complete summary with all fields', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      tracker.recordPhaseComplete(2, 'B', 1, 'claude-opus-4-6', 8000, 3000, 15000);
      const summary = tracker.getMilestoneSummary();

      expect(summary.runId).toBe('test-run-001');
      expect(summary.totalPhases).toBe(2);
      expect(summary.totalWaves).toBe(2);
      expect(summary.totalInputTokens).toBe(13000);
      expect(summary.totalOutputTokens).toBe(5000);
      expect(summary.totalCostUsd).toBeGreaterThan(0);
      expect(summary.speedupFactor).toBeGreaterThanOrEqual(1.0);
      expect(summary.modelBreakdown).toHaveLength(2);
      expect(summary.waveSummaries).toHaveLength(2);
      expect(summary.budgetLimitUsd).toBe(50);
      expect(summary.budgetUsagePercent).toBeGreaterThan(0);
    });

    it('returns empty summary when no phases recorded', () => {
      const summary = tracker.getMilestoneSummary();
      expect(summary.totalPhases).toBe(0);
      expect(summary.totalWaves).toBe(0);
      expect(summary.totalCostUsd).toBe(0);
    });
  });

  // --- renderCostTable ---
  describe('renderCostTable', () => {
    it('renders without errors when no phases recorded', () => {
      const output = tracker.renderCostTable();
      expect(output).toContain('YOLO Cost Summary');
      expect(output).toContain('TOTAL');
    });

    it('renders phase rows and model breakdown', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      tracker.recordPhaseComplete(2, 'B', 0, 'claude-opus-4-6', 8000, 3000, 15000);
      const output = tracker.renderCostTable();
      expect(output).toContain('YOLO Cost Summary');
      expect(output).toContain('Model Cost Breakdown');
      expect(output).toContain('Speedup');
      expect(output).toContain('$');
    });

    it('includes budget percentage', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      const output = tracker.renderCostTable();
      expect(output).toContain('Budget');
      expect(output).toContain('%');
    });
  });

  // --- getRecords ---
  describe('getRecords', () => {
    it('returns empty array initially', () => {
      expect(tracker.getRecords()).toHaveLength(0);
    });

    it('returns readonly array of all records', () => {
      tracker.recordPhaseComplete(1, 'A', 0, 'claude-sonnet-4-20250514', 5000, 2000, 10000);
      const records = tracker.getRecords();
      expect(records).toHaveLength(1);
      expect(records[0].phaseNumber).toBe(1);
      expect(records[0].model).toBe('claude-sonnet-4-20250514');
      expect(records[0].estimatedCostUsd).toBeGreaterThan(0);
      expect(records[0].wallTimeMs).toBe(10000);
    });
  });

  // --- addCheckpointTime ---
  describe('addCheckpointTime', () => {
    it('accumulates checkpoint durations', () => {
      tracker.addCheckpointTime(3000);
      tracker.addCheckpointTime(2000);
      const summary = tracker.getMilestoneSummary();
      expect(summary.checkpointTimeMs).toBe(5000);
    });
  });

  // --- getRemainingBudget ---
  describe('getRemainingBudget', () => {
    it('returns full budget when no phases recorded', () => {
      expect(tracker.getRemainingBudget()).toBe(50);
    });

    it('decreases as phases complete', () => {
      tracker.recordPhaseComplete(1, 'P', 0, 'claude-opus-4-6', 10000, 5000, 10000);
      expect(tracker.getRemainingBudget()).toBeLessThan(50);
    });

    it('can go negative when budget exceeded', () => {
      const t = new YoloCostTracker('run', 0.001); // extremely low
      t.recordPhaseComplete(1, 'P', 0, 'claude-opus-4-6', 10000, 5000, 10000);
      expect(t.getRemainingBudget()).toBeLessThan(0);
    });
  });
});

// ---------------------------------------------------------------------------
// StateManager Integration (in-memory SQLite)
// ---------------------------------------------------------------------------

describe('StateManager yolo_telemetry integration', () => {
  let sm: StateManager;

  beforeEach(() => {
    sm = new StateManager(':memory:');
    sm.initialize();
  });

  it('saveYoloTelemetry inserts records and getYoloTelemetryByRun retrieves them', () => {
    sm.saveYoloTelemetry([
      {
        run_id: 'run-001',
        phase_number: 32,
        phase_name: 'YOLO Cost',
        wave_index: 0,
        model: 'claude-sonnet-4-20250514',
        input_tokens: 10000,
        output_tokens: 5000,
        estimated_cost_usd: 0.105,
        wall_time_ms: 30000,
        completed_at: Date.now(),
      },
      {
        run_id: 'run-001',
        phase_number: 33,
        phase_name: 'YOLO Docs',
        wave_index: 1,
        model: 'claude-opus-4-6',
        input_tokens: 20000,
        output_tokens: 10000,
        estimated_cost_usd: 1.05,
        wall_time_ms: 45000,
        completed_at: Date.now() + 1000,
      },
    ]);

    const records = sm.getYoloTelemetryByRun('run-001');
    expect(records).toHaveLength(2);
    expect(records[0].phase_number).toBe(32);
    expect(records[1].phase_number).toBe(33);
  });

  it('getYoloCostByModel aggregates per model', () => {
    sm.saveYoloTelemetry([
      {
        run_id: 'run-001',
        phase_number: 32,
        phase_name: 'A',
        wave_index: 0,
        model: 'claude-sonnet-4-20250514',
        input_tokens: 5000,
        output_tokens: 2000,
        estimated_cost_usd: 0.045,
        wall_time_ms: 10000,
        completed_at: Date.now(),
      },
      {
        run_id: 'run-001',
        phase_number: 33,
        phase_name: 'B',
        wave_index: 0,
        model: 'claude-sonnet-4-20250514',
        input_tokens: 3000,
        output_tokens: 1000,
        estimated_cost_usd: 0.024,
        wall_time_ms: 8000,
        completed_at: Date.now(),
      },
    ]);

    const breakdown = sm.getYoloCostByModel('run-001');
    expect(breakdown).toHaveLength(1);
    expect(breakdown[0].model).toBe('claude-sonnet-4-20250514');
    expect(breakdown[0].total_input_tokens).toBe(8000);
    expect(breakdown[0].total_output_tokens).toBe(3000);
    expect(breakdown[0].phase_count).toBe(2);
  });

  it('getYoloTotalCost returns sum of costs for a run', () => {
    sm.saveYoloTelemetry([
      { run_id: 'run-001', phase_number: 1, phase_name: 'A', wave_index: 0, model: 'x', input_tokens: 0, output_tokens: 0, estimated_cost_usd: 1.5, wall_time_ms: 0, completed_at: Date.now() },
      { run_id: 'run-001', phase_number: 2, phase_name: 'B', wave_index: 0, model: 'x', input_tokens: 0, output_tokens: 0, estimated_cost_usd: 2.5, wall_time_ms: 0, completed_at: Date.now() },
    ]);

    expect(sm.getYoloTotalCost('run-001')).toBeCloseTo(4.0, 2);
  });

  it('getYoloTotalCost returns 0 for unknown run', () => {
    expect(sm.getYoloTotalCost('nonexistent')).toBe(0);
  });

  it('getYoloTelemetryByRun returns empty array for unknown run', () => {
    expect(sm.getYoloTelemetryByRun('nonexistent')).toHaveLength(0);
  });

  it('saveYoloTelemetry handles empty array without error', () => {
    expect(() => sm.saveYoloTelemetry([])).not.toThrow();
  });
});
