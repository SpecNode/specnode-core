import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ReportDataCollector } from './ReportDataCollector.js';
import type { ReportOptions } from './types.js';

vi.mock('fs');
vi.mock('../pulse/MetricsCollector.js');
vi.mock('../pulse/PulseCalculator.js');
vi.mock('../explorer/RoadmapParser.js');
vi.mock('../scoring/TodoFileReader.js');
vi.mock('./MilestoneDataLoader.js');

import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { MetricsCollector } from '../pulse/MetricsCollector.js';
import { PulseCalculator } from '../pulse/PulseCalculator.js';
import { RoadmapParser } from '../explorer/RoadmapParser.js';
import { TodoFileReader } from '../scoring/TodoFileReader.js';
import { MilestoneDataLoader } from './MilestoneDataLoader.js';

const mockExistsSync = vi.mocked(existsSync);
const mockReaddirSync = vi.mocked(readdirSync);
const mockReadFileSync = vi.mocked(readFileSync);
const mockStatSync = vi.mocked(statSync);
const mockParseFile = vi.mocked(RoadmapParser.parseFile);
const mockCompute = vi.mocked(PulseCalculator.compute);

const mockStateManager = {
  getHealthSnapshots: vi.fn().mockReturnValue([]),
  getTotalTokenCost: vi.fn().mockReturnValue(0),
  getRepomapEntries: vi.fn().mockReturnValue([]),
  getDagRetryStats: vi.fn().mockReturnValue(null),
  getEstimationAccuracy: vi.fn().mockReturnValue(null),
  close: vi.fn(),
  initialize: vi.fn(),
} as any;

const stateContent = '---\nmilestone: v2.2\nmilestone_name: SpecNode Framework Core\nactive_phase: 21\nprogress:\n  total_phases: 8\n  completed_phases: 3\n  total_plans: 18\n  completed_plans: 7\n---';

function defaultOptions(overrides: Partial<ReportOptions> = {}): ReportOptions {
  return {
    audience: 'developer',
    format: 'terminal',
    projectRoot: '/project',
    ...overrides,
  };
}

describe('ReportDataCollector', () => {
  let collector: ReportDataCollector;

  beforeEach(() => {
    vi.clearAllMocks();
    collector = new ReportDataCollector(mockStateManager, '/project');

    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockReturnValue(stateContent);

    // Default MetricsCollector mock
    (MetricsCollector as any).mockImplementation(function(this: any) {
      this.collect = vi.fn().mockReturnValue({
        metrics: { phase_completion: 0.5, bom_compliance: 0.9, verification_rate: 0.8, test_coverage: 0.7, estimation_accuracy: null, todo_throughput: 0.6, budget_utilization: 0.3, stale_count: 2, plan_to_ship_time: 1.5, unplanned_additions: 1, retry_rate: 0.1, provider_status: 0.5 },
        warnings: [],
      });
    });

    mockCompute.mockReturnValue({
      compositeScore: 78,
      ratingBand: 'Healthy',
      metrics: [],
      capturedAt: '2026-02-28T12:00:00Z',
      phaseNumber: 21,
      milestone: 'v2.2',
    });

    mockParseFile.mockReturnValue({
      phases: [
        { number: 19, name: 'Learning Loop', completed: true, goal: '', dependsOn: [], featureSlug: 'learning-loop', featureNumber: 97, successCriteria: [], milestone: 'v2.2', planCount: '4/4', status: 'Complete' },
        { number: 20, name: 'Priority Scorer', completed: true, goal: '', dependsOn: [], featureSlug: 'priority-scorer', featureNumber: 98, successCriteria: [], milestone: 'v2.2', planCount: '4/4', status: 'Complete' },
        { number: 21, name: 'Pulse Dashboard', completed: true, goal: '', dependsOn: [], featureSlug: 'pulse-dashboard', featureNumber: 99, successCriteria: [], milestone: 'v2.2', planCount: '3/3', status: 'Complete' },
        { number: 22, name: 'Risk Gate', completed: false, goal: '', dependsOn: [], featureSlug: 'risk-gate', featureNumber: 100, successCriteria: [], milestone: 'v2.2', planCount: 'TBD', status: 'Not started' },
        { number: 23, name: 'Progress Reporter', completed: false, goal: '', dependsOn: [], featureSlug: 'progress-reporter', featureNumber: 101, successCriteria: [], milestone: 'v2.2', planCount: 'TBD', status: 'Not started' },
        { number: 24, name: 'Phase Mode', completed: false, goal: '', dependsOn: [], featureSlug: 'phase-mode', featureNumber: 102, successCriteria: [], milestone: 'v2.2', planCount: 'TBD', status: 'Not started' },
        { number: 25, name: 'Framework Docs', completed: false, goal: '', dependsOn: [], featureSlug: 'framework-docs', featureNumber: 103, successCriteria: [], milestone: 'v2.2', planCount: 'TBD', status: 'Not started' },
        { number: 26, name: 'Process Builder', completed: false, goal: '', dependsOn: [], featureSlug: 'process-builder', featureNumber: 81, successCriteria: [], milestone: 'v2.2', planCount: 'TBD', status: 'Not started' },
      ],
      warnings: [],
    });

    (TodoFileReader as any).mockImplementation(function(this: any) {
      this.readPendingTodos = vi.fn().mockReturnValue([
        { title: 'A', featureNumber: 1 },
        { title: 'B', featureNumber: 2 },
        { title: 'C', featureNumber: 3 },
        { title: 'D', featureNumber: 4 },
        { title: 'E', featureNumber: 5 },
      ]);
    });

    mockReaddirSync.mockReturnValue(['todo1.md', 'todo2.md'] as any);
    mockStatSync.mockReturnValue({ mtime: new Date('2026-02-28T12:00:00Z'), mtimeMs: Date.now() } as any);

    (MilestoneDataLoader as any).mockImplementation(function(this: any) {
      this.compareMilestones = vi.fn().mockReturnValue({ left: {}, right: {}, deltas: {} });
      this.getWarnings = vi.fn().mockReturnValue([]);
    });
  });

  it('collects full data with all sources available', () => {
    const data = collector.collect(defaultOptions());
    expect(data.milestoneProgress.name).toBe('v2.2');
    expect(data.phaseStatuses.length).toBe(8);
    expect(data.healthSnapshot).not.toBeNull();
    expect(data.todoSummary.pending).toBe(5);
    expect(data.activeMilestone).toBe('v2.2');
    expect(data.collectedAt).toBeTruthy();
  });

  it('handles MetricsCollector throwing gracefully', () => {
    (MetricsCollector as any).mockImplementation(function(this: any) {
      this.collect = vi.fn().mockImplementation(() => { throw new Error('Metrics failed'); });
    });

    const data = collector.collect(defaultOptions());
    expect(data.healthSnapshot).toBeNull();
    expect(data.warnings.some(w => w.includes('Metrics failed'))).toBe(true);
    expect(data.phaseStatuses.length).toBeGreaterThan(0);
  });

  it('handles RoadmapParser throwing gracefully', () => {
    mockParseFile.mockImplementation(() => { throw new Error('Roadmap failed'); });

    const data = collector.collect(defaultOptions());
    expect(data.phaseStatuses).toEqual([]);
    expect(data.warnings.some(w => w.includes('Roadmap failed'))).toBe(true);
  });

  it('handles TodoFileReader throwing gracefully', () => {
    (TodoFileReader as any).mockImplementation(function(this: any) {
      this.readPendingTodos = vi.fn().mockImplementation(() => { throw new Error('Todos failed'); });
    });

    const data = collector.collect(defaultOptions());
    expect(data.todoSummary.pending).toBe(0);
    expect(data.todoSummary.done).toBe(0);
    expect(data.warnings.some(w => w.includes('Todos failed'))).toBe(true);
  });

  it('applies period filter to create activityPhases', () => {
    const now = Date.now();
    mockStatSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.includes('19-')) return { mtime: new Date(now - 2 * 86400000), mtimeMs: now - 2 * 86400000 } as any;
      if (s.includes('20-')) return { mtime: new Date(now - 10 * 86400000), mtimeMs: now - 10 * 86400000 } as any;
      if (s.includes('21-')) return { mtime: new Date(now - 20 * 86400000), mtimeMs: now - 20 * 86400000 } as any;
      return { mtime: new Date(now), mtimeMs: now } as any;
    });

    const data = collector.collect(defaultOptions({ period: '7d' }));
    expect(data.phaseStatuses.length).toBe(8);
    expect(data.activityPhases).toBeDefined();
    expect(data.activityPhases!.length).toBeLessThanOrEqual(data.phaseStatuses.length);
  });

  it('applies since filter to create activityPhases', () => {
    const data = collector.collect(defaultOptions({ since: '2026-02-25' }));
    expect(data.activityPhases).toBeDefined();
  });

  it('filters phases by milestone', () => {
    mockParseFile.mockReturnValue({
      phases: [
        { number: 1, name: 'A', completed: true, goal: '', dependsOn: [], featureSlug: 'a', featureNumber: 1, successCriteria: [], milestone: 'v1.0 Core', planCount: '3/3', status: 'Complete' },
        { number: 19, name: 'B', completed: false, goal: '', dependsOn: [], featureSlug: 'b', featureNumber: 97, successCriteria: [], milestone: 'v2.2 Framework', planCount: 'TBD', status: 'Not started' },
      ],
      warnings: [],
    });

    const data = collector.collect(defaultOptions({ milestone: 'v2.2' }));
    expect(data.phaseStatuses.length).toBe(1);
    expect(data.phaseStatuses[0].number).toBe(19);
  });

  it('detects critical attention item for low health', () => {
    mockCompute.mockReturnValue({
      compositeScore: 35,
      ratingBand: 'Unhealthy',
      metrics: [],
      capturedAt: '2026-02-28T12:00:00Z',
      phaseNumber: 21,
      milestone: 'v2.2',
    });

    const data = collector.collect(defaultOptions());
    const critical = data.attentionItems.filter(a => a.severity === 'critical');
    expect(critical.length).toBe(1);
    expect(critical[0].message).toContain('Unhealthy');
  });

  it('delegates milestone comparison', () => {
    const data = collector.collect(defaultOptions({ compare: ['v1.0', 'v2.0'] }));
    expect(data.milestoneComparison).not.toBeNull();
  });

  it('parses STATE.md frontmatter correctly', () => {
    const data = collector.collect(defaultOptions());
    expect(data.milestoneProgress.totalPhases).toBe(8);
    expect(data.milestoneProgress.completedPhases).toBe(3);
    expect(data.milestoneProgress.totalPlans).toBe(18);
    expect(data.milestoneProgress.completedPlans).toBe(7);
  });

  it('throws on --period and --since both set', () => {
    expect(() => collector.collect(defaultOptions({ period: '7d', since: '2026-02-01' }))).toThrow('mutually exclusive');
  });

  it('counts only .md files in done directory', () => {
    mockReaddirSync.mockReturnValue(['todo1.md', 'todo2.md', '.gitkeep', 'README.txt'] as any);

    const data = collector.collect(defaultOptions());
    expect(data.todoSummary.done).toBe(2);
  });
});
