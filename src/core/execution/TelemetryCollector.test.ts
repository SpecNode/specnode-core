import { describe, it, expect, beforeEach } from 'vitest';
import { TelemetryCollector } from './TelemetryCollector.js';
import type { NodeResult } from './NodeExecutor.js';

// ---------------------------------------------------------------------------
// Factory helper
// ---------------------------------------------------------------------------

function makeNodeResult(overrides: Partial<NodeResult> = {}): NodeResult {
  return {
    nodeId: 'node-01',
    status: 'SUCCESS',
    durationMs: 1000,
    tokensUsed: { input: 500, output: 200 },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// TelemetryCollector
// ---------------------------------------------------------------------------

describe('TelemetryCollector', () => {
  let tc: TelemetryCollector;

  beforeEach(() => {
    tc = new TelemetryCollector('run-test-001');
  });

  it('recordNodeStart tracks the node', () => {
    tc.recordNodeStart('node-01');
    const summary = tc.getSummary();
    expect(summary.nodesExecuted).toBe(1);
  });

  it('duplicate recordNodeStart is skipped (preserves first)', () => {
    tc.recordNodeStart('node-01');
    tc.recordNodeStart('node-01'); // should not create a second entry
    const summary = tc.getSummary();
    expect(summary.nodesExecuted).toBe(1);
  });

  it('recordNodeComplete without prior start creates a fallback entry', () => {
    tc.recordNodeComplete('node-01', makeNodeResult());
    const summary = tc.getSummary();
    expect(summary.nodesExecuted).toBe(1);
    expect(summary.nodesSucceeded).toBe(1);
  });

  it('recordFilesDelta attaches to an existing node', () => {
    tc.recordNodeStart('node-01');
    tc.recordNodeComplete('node-01', makeNodeResult());
    tc.recordFilesDelta('node-01', '2 files changed, 50 insertions(+)');
    const summary = tc.getSummary();
    expect(summary.fileStats).toContain('2 files changed');
  });

  it('recordFilesDelta is silently discarded for unknown node', () => {
    tc.recordFilesDelta('unknown', 'data');
    const summary = tc.getSummary();
    expect(summary.fileStats).toBe('No file changes recorded');
  });

  it('getSummary aggregates tokens and cost', () => {
    tc.recordNodeStart('node-01');
    tc.recordNodeComplete('node-01', makeNodeResult({
      nodeId: 'node-01',
      tokensUsed: { input: 1000, output: 500 },
    }));
    tc.recordNodeStart('node-02');
    tc.recordNodeComplete('node-02', makeNodeResult({
      nodeId: 'node-02',
      tokensUsed: { input: 2000, output: 1000 },
    }));
    const summary = tc.getSummary();
    expect(summary.totalInputTokens).toBe(3000);
    expect(summary.totalOutputTokens).toBe(1500);
    expect(summary.estimatedCostUsd).toBeGreaterThan(0);
    expect(summary.nodesSucceeded).toBe(2);
  });

  it('getSummary counts failed nodes', () => {
    tc.recordNodeStart('node-01');
    tc.recordNodeComplete('node-01', makeNodeResult({ nodeId: 'node-01', status: 'FAILED' }));
    const summary = tc.getSummary();
    expect(summary.nodesFailed).toBe(1);
    expect(summary.nodesSucceeded).toBe(0);
  });

  it('renderTable returns a string', () => {
    tc.recordNodeStart('node-01');
    tc.recordNodeComplete('node-01', makeNodeResult());
    const table = tc.renderTable();
    expect(typeof table).toBe('string');
    expect(table).toContain('node-01');
    expect(table).toContain('Run ID');
  });
});
