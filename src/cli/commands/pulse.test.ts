import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Command } from 'commander';

// Mock StateManager
const mockStateManager = {
  initialize: vi.fn(),
  close: vi.fn(),
  getRepomapEntries: vi.fn(() => []),
  getHealthSnapshots: vi.fn(() => []),
  getHealthSnapshotsByPhase: vi.fn(() => []),
  insertHealthSnapshot: vi.fn(() => 1),
  getEstimationAccuracy: vi.fn(() => null),
  getTotalTokenCost: vi.fn(() => 0),
  getDagRetryStats: vi.fn(() => null),
};

vi.mock('../../core/StateManager.js', () => ({
  StateManager: function () { return mockStateManager; },
}));

// Mock MetricsCollector
const mockCollect = vi.fn(() => ({
  metrics: {
    phase_completion: 0.5,
    bom_compliance: 0.95,
    verification_rate: 0.8,
    test_coverage: 0.6,
    estimation_accuracy: null,
    todo_throughput: 0.3,
    budget_utilization: 0.4,
    stale_count: 1,
    plan_to_ship_time: 1.5,
    unplanned_additions: 2,
    retry_rate: 0.1,
    provider_status: 0.75,
  },
  warnings: ['Estimation Accuracy: table missing or insufficient data (requires Phase 19)'],
}));

vi.mock('../../core/pulse/MetricsCollector.js', () => ({
  MetricsCollector: function () { return { collect: mockCollect }; },
}));

// Mock fs
vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs');
  return {
    ...actual,
    existsSync: vi.fn((p: string) => {
      if (String(p).endsWith('state.db')) return true;
      if (String(p).endsWith('STATE.md')) return true;
      return false;
    }),
    readFileSync: vi.fn((p: string) => {
      if (String(p).endsWith('STATE.md')) {
        return '---\nactive_phase: 21\nmilestone: v2.2\n---';
      }
      return '';
    }),
  };
});

import pulseCommand from './pulse.js';
import { existsSync } from 'node:fs';

describe('sn pulse CLI', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let exitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // Reset mocks but preserve implementations
    mockStateManager.initialize.mockClear();
    mockStateManager.close.mockClear();
    mockStateManager.getHealthSnapshots.mockClear().mockReturnValue([]);
    mockStateManager.insertHealthSnapshot.mockClear().mockReturnValue(1);
    mockStateManager.getEstimationAccuracy.mockClear().mockReturnValue(null);
    mockStateManager.getTotalTokenCost.mockClear().mockReturnValue(0);
    mockStateManager.getDagRetryStats.mockClear().mockReturnValue(null);
    mockStateManager.getRepomapEntries.mockClear().mockReturnValue([]);
    mockCollect.mockClear().mockReturnValue({
      metrics: {
        phase_completion: 0.5,
        bom_compliance: 0.95,
        verification_rate: 0.8,
        test_coverage: 0.6,
        estimation_accuracy: null,
        todo_throughput: 0.3,
        budget_utilization: 0.4,
        stale_count: 1,
        plan_to_ship_time: 1.5,
        unplanned_additions: 2,
        retry_rate: 0.1,
        provider_status: 0.75,
      },
      warnings: ['Estimation Accuracy: table missing or insufficient data (requires Phase 19)'],
    });

    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as any);

    // Restore default existsSync behavior
    vi.mocked(existsSync).mockImplementation((p: any) => {
      if (String(p).endsWith('state.db')) return true;
      if (String(p).endsWith('STATE.md')) return true;
      return false;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function runPulse(args: string[] = []): Promise<void> {
    const program = new Command();
    program.exitOverride();
    pulseCommand(program);
    try {
      await program.parseAsync(['node', 'sn', 'pulse', ...args]);
    } catch {
      // Commander may throw on exitOverride
    }
  }

  it('displays composite score and metrics table', async () => {
    await runPulse();
    expect(consoleSpy).toHaveBeenCalled();
    const output = consoleSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
    expect(output).toContain('Project Health:');
  });

  it('--json outputs valid JSON with version 1', async () => {
    await runPulse(['--json']);
    expect(consoleSpy).toHaveBeenCalled();
    const output = (consoleSpy.mock.calls as any[][])[0][0];
    const parsed = JSON.parse(output);
    expect(parsed.version).toBe(1);
    expect(typeof parsed.compositeScore).toBe('number');
    expect(parsed.metrics).toHaveLength(12);
  });

  it('--no-save suppresses snapshot persistence', async () => {
    await runPulse(['--no-save']);
    expect(mockStateManager.insertHealthSnapshot).not.toHaveBeenCalled();
  });

  it('default auto-saves snapshot', async () => {
    await runPulse();
    expect(mockStateManager.insertHealthSnapshot).toHaveBeenCalled();
    const call = (mockStateManager.insertHealthSnapshot.mock.calls as any[][])[0]?.[0];
    expect(call?.composite_score).toBeGreaterThanOrEqual(0);
    expect(call?.rating_band).toBeTruthy();
  });

  it('--history shows past snapshots', async () => {
    (mockStateManager.getHealthSnapshots as any).mockReturnValue([
      { id: 1, phase_number: 21, milestone: 'v2.2', composite_score: 75, rating_band: 'Healthy', metrics_json: '{}', captured_at: '2026-02-28T12:00:00Z' },
    ]);
    await runPulse(['--history', '5']);
    expect(mockStateManager.getHealthSnapshots).toHaveBeenCalledWith(5);
  });

  it('--trend includes trend data', async () => {
    mockStateManager.getHealthSnapshots.mockReturnValue([]);
    await runPulse(['--trend']);
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('exits with error when no database exists', async () => {
    vi.mocked(existsSync).mockReturnValue(false);
    await runPulse();
    expect(consoleErrorSpy).toHaveBeenCalled();
    const errorOutput = consoleErrorSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
    expect(errorOutput).toContain('No SpecNode project found');
  });

  it('catches unhandled errors and shows user-friendly message', async () => {
    mockCollect.mockImplementationOnce(() => { throw new Error('boom'); });
    await runPulse();
    expect(consoleErrorSpy).toHaveBeenCalled();
    const errorOutput = consoleErrorSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
    expect(errorOutput).toContain('Pulse dashboard error:');
  });
});
