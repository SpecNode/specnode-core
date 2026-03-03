import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GuardrailService, BudgetExceededError } from './GuardrailService.js';
import type { SnapshotService } from './SnapshotService.js';
import type { BudgetTracker } from './BudgetTracker.js';
import { EventEmitter } from 'events';

function mockSnapshot(): SnapshotService {
  return {
    createSnapshot: vi.fn(async () => {}),
    restoreSnapshot: vi.fn(async () => {}),
    dropSnapshot: vi.fn(async () => {}),
    listSnapshots: vi.fn(async () => []),
  } as unknown as SnapshotService;
}

function mockBudget(canAfford = true, spend = 0, limit = 10): BudgetTracker {
  const emitter = new EventEmitter();
  return Object.assign(emitter, {
    canAfford: vi.fn(() => canAfford),
    getCurrentSpend: vi.fn(() => spend),
    getLimit: vi.fn(() => limit),
  }) as unknown as BudgetTracker;
}

beforeEach(() => { vi.clearAllMocks(); });

describe('GuardrailService', () => {
  it('preWaveCheck creates snapshot on budget pass', async () => {
    const ss = mockSnapshot();
    const gs = new GuardrailService({ snapshotService: ss, budgetTracker: mockBudget() });
    await gs.preWaveCheck('w1');
    expect(ss.createSnapshot).toHaveBeenCalledWith('w1');
  });

  it('preWaveCheck throws BudgetExceededError on fail', async () => {
    const gs = new GuardrailService({ snapshotService: mockSnapshot(), budgetTracker: mockBudget(false, 10, 10) });
    await expect(gs.preWaveCheck('w1')).rejects.toThrow(BudgetExceededError);
  });

  it('no snapshot before budget check fails', async () => {
    const ss = mockSnapshot();
    const gs = new GuardrailService({ snapshotService: ss, budgetTracker: mockBudget(false) });
    await expect(gs.preWaveCheck('w1')).rejects.toThrow();
    expect(ss.createSnapshot).not.toHaveBeenCalled();
  });

  it('postWaveCleanup drops on success', async () => {
    const ss = mockSnapshot();
    const gs = new GuardrailService({ snapshotService: ss, budgetTracker: mockBudget() });
    await gs.postWaveCleanup('w1', true);
    expect(ss.dropSnapshot).toHaveBeenCalledWith('w1');
  });

  it('postWaveCleanup retains on failure', async () => {
    const ss = mockSnapshot();
    const gs = new GuardrailService({ snapshotService: ss, budgetTracker: mockBudget() });
    await gs.postWaveCleanup('w1', false);
    expect(ss.dropSnapshot).not.toHaveBeenCalled();
  });

  it('rollbackWave restores + drops + increments counter', async () => {
    const ss = mockSnapshot();
    const gs = new GuardrailService({ snapshotService: ss, budgetTracker: mockBudget() });
    await gs.rollbackWave('w1');
    expect(ss.restoreSnapshot).toHaveBeenCalledWith('w1');
    expect(ss.dropSnapshot).toHaveBeenCalledWith('w1');
    expect(gs.getSessionSummary().rollbacksPerformed).toBe(1);
  });

  it('discardSnapshot drops without restore', async () => {
    const ss = mockSnapshot();
    const gs = new GuardrailService({ snapshotService: ss, budgetTracker: mockBudget() });
    await gs.discardSnapshot('w1');
    expect(ss.dropSnapshot).toHaveBeenCalledWith('w1');
    expect(ss.restoreSnapshot).not.toHaveBeenCalled();
  });

  it('onBudgetWarning registers callback', () => {
    const bt = mockBudget();
    const gs = new GuardrailService({ snapshotService: mockSnapshot(), budgetTracker: bt });
    const cb = vi.fn();
    gs.onBudgetWarning(cb);
    (bt as any).emit('warning');
    expect(cb).toHaveBeenCalled();
  });

  it('onBudgetExceeded registers callback', () => {
    const bt = mockBudget();
    const gs = new GuardrailService({ snapshotService: mockSnapshot(), budgetTracker: bt });
    const cb = vi.fn();
    gs.onBudgetExceeded(cb);
    (bt as any).emit('exceeded');
    expect(cb).toHaveBeenCalled();
  });

  it('getSessionSummary aggregates counters', async () => {
    const gs = new GuardrailService({ snapshotService: mockSnapshot(), budgetTracker: mockBudget(true, 5, 10) });
    await gs.preWaveCheck('w1');
    const summary = gs.getSessionSummary();
    expect(summary.snapshotsCreated).toBe(1);
    expect(summary.totalSpend).toBe(5);
    expect(summary.rollbacksPerformed).toBe(0);
  });
});
