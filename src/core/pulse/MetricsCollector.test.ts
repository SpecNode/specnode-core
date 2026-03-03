import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { METRIC_IDS } from './types.js';

// Mock fs module
vi.mock('fs', () => ({
  existsSync: vi.fn(() => false),
  readdirSync: vi.fn(() => []),
  readFileSync: vi.fn(() => ''),
  statSync: vi.fn(() => ({ mtimeMs: Date.now() })),
}));

// Mock RoadmapParser
vi.mock('../explorer/RoadmapParser.js', () => ({
  RoadmapParser: {
    parseFile: vi.fn(() => ({ phases: [], warnings: [] })),
  },
}));

import { MetricsCollector } from './MetricsCollector.js';
import { RoadmapParser } from '../explorer/RoadmapParser.js';

function createMockStateManager() {
  return {
    getRepomapEntries: vi.fn(() => []),
    getEstimationAccuracy: vi.fn(() => null),
    getTotalTokenCost: vi.fn(() => 0),
    getDagRetryStats: vi.fn(() => null),
    getHealthSnapshots: vi.fn(() => []),
    insertHealthSnapshot: vi.fn(() => 1),
    getHealthSnapshotsByPhase: vi.fn(() => []),
    initialize: vi.fn(),
    close: vi.fn(),
  } as any;
}

describe('MetricsCollector', () => {
  let mockStateManager: ReturnType<typeof createMockStateManager>;
  let collector: MetricsCollector;

  beforeEach(() => {
    mockStateManager = createMockStateManager();
    collector = new MetricsCollector(mockStateManager, '/test/project');
    vi.mocked(existsSync).mockReturnValue(false);
    vi.mocked(readdirSync).mockReturnValue([]);
    vi.mocked(readFileSync).mockReturnValue('');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // --- collect() integration tests ---

  it('collect() returns all 12 metric keys', () => {
    const { metrics } = collector.collect();
    for (const id of METRIC_IDS) {
      expect(metrics).toHaveProperty(id);
    }
  });

  it('collect() returns null or zero for all metrics with empty database', () => {
    const { metrics, warnings } = collector.collect();
    for (const id of METRIC_IDS) {
      // stale_count returns 0 (not null) when RoadmapParser returns empty phases:
      // 0 incomplete phases with all deps met = 0 stale, which is a valid integer result.
      if (id === 'stale_count') {
        expect(metrics[id]).toBe(0);
      } else {
        expect(metrics[id]).toBeNull();
      }
    }
    expect(warnings.length).toBeGreaterThan(0);
  });

  // --- phase_completion ---

  it('phase_completion returns ratio of completed phases', () => {
    vi.mocked(RoadmapParser.parseFile).mockReturnValue({
      phases: [
        { number: 1, name: 'A', completed: true, goal: '', dependsOn: [], featureSlug: '', featureNumber: null, successCriteria: [], milestone: '', planCount: '', status: 'complete' },
        { number: 2, name: 'B', completed: true, goal: '', dependsOn: [], featureSlug: '', featureNumber: null, successCriteria: [], milestone: '', planCount: '', status: 'complete' },
        { number: 3, name: 'C', completed: false, goal: '', dependsOn: [], featureSlug: '', featureNumber: null, successCriteria: [], milestone: '', planCount: '', status: 'planned' },
      ],
      warnings: [],
    });
    const { metrics } = collector.collect();
    expect(metrics.phase_completion).toBeCloseTo(0.667, 2);
  });

  it('phase_completion returns null when no phases exist', () => {
    vi.mocked(RoadmapParser.parseFile).mockReturnValue({ phases: [], warnings: [] });
    const { metrics } = collector.collect();
    expect(metrics.phase_completion).toBeNull();
  });

  // --- bom_compliance ---

  it('bom_compliance returns average compliance percentage', () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockImplementation((dirPath: any) => {
      const dir = String(dirPath);
      if (dir.endsWith('phases')) return [{ name: 'phase-1', isDirectory: () => true } as any];
      if (dir.endsWith('phase-1')) return ['SUMMARY.md'] as any;
      return [];
    });
    vi.mocked(readFileSync).mockReturnValue('BOM_COMPLIANCE: 95%\nUNPLANNED_ADDITIONS: None');

    const { metrics } = collector.collect();
    expect(metrics.bom_compliance).toBeCloseTo(0.95, 2);
  });

  it('bom_compliance returns null when no SUMMARY files found', () => {
    vi.mocked(existsSync).mockReturnValue(false);
    const { metrics } = collector.collect();
    expect(metrics.bom_compliance).toBeNull();
  });

  it('bom_compliance skips SUMMARY files without BOM_COMPLIANCE field and pushes warning', () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockImplementation((dirPath: any) => {
      const dir = String(dirPath);
      if (dir.endsWith('phases')) return [{ name: 'phase-1', isDirectory: () => true } as any];
      if (dir.endsWith('phase-1')) return ['SUMMARY.md'] as any;
      return [];
    });
    vi.mocked(readFileSync).mockReturnValue('No BOM field here');

    const { metrics, warnings } = collector.collect();
    expect(metrics.bom_compliance).toBeNull();
    expect(warnings.some(w => w.includes('BOM Compliance') && w.includes('missing BOM_COMPLIANCE field'))).toBe(true);
  });

  // --- test_coverage ---

  it('test_coverage returns test/source file ratio', () => {
    mockStateManager.getRepomapEntries.mockReturnValue([
      { path: 'src/a.ts' }, { path: 'src/b.ts' }, { path: 'src/c.ts' },
      { path: 'src/d.ts' }, { path: 'src/e.ts' },
      { path: 'src/a.test.ts' }, { path: 'src/b.test.ts' }, { path: 'src/c.spec.ts' },
    ]);
    const { metrics } = collector.collect();
    expect(metrics.test_coverage).toBeCloseTo(0.6, 1);
  });

  it('test_coverage returns null when repomap is empty', () => {
    mockStateManager.getRepomapEntries.mockReturnValue([]);
    const { metrics } = collector.collect();
    expect(metrics.test_coverage).toBeNull();
  });

  it('test_coverage returns null when zero source files (no division by zero)', () => {
    mockStateManager.getRepomapEntries.mockReturnValue([
      { path: 'src/a.test.ts' }, { path: 'src/b.spec.ts' },
    ]);
    const { metrics } = collector.collect();
    expect(metrics.test_coverage).toBeNull();
  });

  // --- estimation_accuracy ---

  it('estimation_accuracy calls stateManager.getEstimationAccuracy()', () => {
    mockStateManager.getEstimationAccuracy.mockReturnValue(0.85);
    const { metrics } = collector.collect();
    expect(mockStateManager.getEstimationAccuracy).toHaveBeenCalled();
    expect(metrics.estimation_accuracy).toBe(0.85);
  });

  it('estimation_accuracy returns null with warning when table missing', () => {
    mockStateManager.getEstimationAccuracy.mockReturnValue(null);
    const { metrics, warnings } = collector.collect();
    expect(metrics.estimation_accuracy).toBeNull();
    expect(warnings.some(w => w.includes('Phase 19'))).toBe(true);
  });

  // --- todo_throughput ---

  it('todo_throughput returns done/total ratio', () => {
    vi.mocked(existsSync).mockImplementation((p: any) => {
      const path = String(p).replace(/\\/g, '/');
      return path.includes('todos/done') || path.includes('todos/pending');
    });
    vi.mocked(readdirSync).mockImplementation((dirPath: any) => {
      const dir = String(dirPath).replace(/\\/g, '/');
      if (dir.includes('todos/done')) return ['a.md', 'b.md', 'c.md'] as any;
      if (dir.includes('todos/pending')) return ['d.md', 'e.md', 'f.md', 'g.md', 'h.md', 'i.md', 'j.md'] as any;
      return [];
    });
    const { metrics } = collector.collect();
    expect(metrics.todo_throughput).toBeCloseTo(0.3, 1);
  });

  it('todo_throughput returns null when total is zero', () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue([]);
    const { metrics } = collector.collect();
    expect(metrics.todo_throughput).toBeNull();
  });

  // --- stale_count ---

  it('stale_count returns integer count of stale phases', () => {
    vi.mocked(RoadmapParser.parseFile).mockReturnValue({
      phases: [
        { number: 1, name: 'A', completed: true, goal: '', dependsOn: [], featureSlug: '', featureNumber: null, successCriteria: [], milestone: '', planCount: '', status: 'complete' },
        { number: 2, name: 'B', completed: false, goal: '', dependsOn: [1], featureSlug: '', featureNumber: null, successCriteria: [], milestone: '', planCount: '', status: 'planned' },
        { number: 3, name: 'C', completed: false, goal: '', dependsOn: [99], featureSlug: '', featureNumber: null, successCriteria: [], milestone: '', planCount: '', status: 'planned' },
      ],
      warnings: [],
    });
    const { metrics } = collector.collect();
    expect(metrics.stale_count).toBe(1); // Phase 2 is stale (dep 1 completed); Phase 3 is not (dep 99 not completed)
  });

  // --- retry_rate ---

  it('retry_rate calls stateManager.getDagRetryStats()', () => {
    mockStateManager.getDagRetryStats.mockReturnValue({ total: 10, retried: 2 });
    const { metrics } = collector.collect();
    expect(mockStateManager.getDagRetryStats).toHaveBeenCalled();
    expect(metrics.retry_rate).toBeCloseTo(0.2, 1);
  });

  it('retry_rate returns null when no nodes exist', () => {
    mockStateManager.getDagRetryStats.mockReturnValue(null);
    const { metrics } = collector.collect();
    expect(metrics.retry_rate).toBeNull();
  });

  // --- budget_utilization ---

  it('budget_utilization reads from projectRoot/specnode.config.json', () => {
    mockStateManager.getTotalTokenCost.mockReturnValue(5.0);
    vi.mocked(existsSync).mockImplementation((p: any) => String(p).endsWith('specnode.config.json'));
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ budget_usd: 10.0 }));

    const { metrics } = collector.collect();
    expect(metrics.budget_utilization).toBeCloseTo(0.5, 1);
  });

  it('budget_utilization returns null when no budget configured', () => {
    vi.mocked(existsSync).mockImplementation((p: any) => String(p).endsWith('specnode.config.json'));
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({}));

    const { metrics, warnings } = collector.collect();
    expect(metrics.budget_utilization).toBeNull();
    expect(warnings.some(w => w.includes('Budget Utilization'))).toBe(true);
  });

  // --- provider_status ---

  it('provider_status returns credential availability ratio', () => {
    vi.mocked(existsSync).mockImplementation((p: any) => String(p).endsWith('specnode.config.json'));
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({
      tiers: {
        '1': [{ provider: 'ollama', modelId: 'llama3' }],
        '2': [{ provider: 'openai', modelId: 'gpt-4o' }],
      },
    }));

    // Ollama is always counted as available; openai needs OPENAI_API_KEY
    const originalEnv = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    const { metrics } = collector.collect();
    // ollama = available (local), openai = not available (no key)
    expect(metrics.provider_status).toBeCloseTo(0.5, 1);

    if (originalEnv !== undefined) process.env.OPENAI_API_KEY = originalEnv;
  });

  // --- Error handling ---

  it('collect() continues when individual metric throws', () => {
    // Make RoadmapParser throw to break phase_completion, stale_count, verification_rate, plan_to_ship_time
    vi.mocked(RoadmapParser.parseFile).mockImplementation(() => { throw new Error('mock error'); });

    const { metrics } = collector.collect();
    // These should be null due to the error
    expect(metrics.phase_completion).toBeNull();
    // But other metrics that don't depend on RoadmapParser should still work
    expect(metrics).toHaveProperty('test_coverage');
    expect(metrics).toHaveProperty('retry_rate');
  });

  it('warnings populated for each failed metric with structured format', () => {
    vi.mocked(RoadmapParser.parseFile).mockImplementation(() => { throw new Error('mock error'); });
    mockStateManager.getRepomapEntries.mockImplementation(() => { throw new Error('db error'); });

    const { warnings } = collector.collect();
    const structuredWarnings = warnings.filter(w => w.includes('(data source:'));
    expect(structuredWarnings.length).toBeGreaterThan(0);
  });
});
