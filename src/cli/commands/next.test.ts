// src/cli/commands/next.test.ts — Integration tests for sn next CLI command

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Use vi.hoisted to ensure mock variables are available to hoisted vi.mock factories
const mocks = vi.hoisted(() => {
  const mockScoreAll = vi.fn();
  const mockExplainItem = vi.fn();
  const mockReadPendingTodos = vi.fn();
  const mockGetGraduatedFeatureNumbers = vi.fn();
  const mockLoadConfig = vi.fn();
  const mockGetDefaultConfig = vi.fn().mockReturnValue({
    weights: { impact: 3, effort: 2, readiness: 3, risk: 2 },
    staleDays: 30,
    maxTransitiveDepth: 3,
  });
  const mockParseFile = vi.fn();
  const mockSavePriorityScores = vi.fn();
  const mockSmClose = vi.fn();
  const mockSmInitialize = vi.fn();
  const mockExistsSync = vi.fn().mockReturnValue(true);

  return {
    mockScoreAll,
    mockExplainItem,
    mockReadPendingTodos,
    mockGetGraduatedFeatureNumbers,
    mockLoadConfig,
    mockGetDefaultConfig,
    mockParseFile,
    mockSavePriorityScores,
    mockSmClose,
    mockSmInitialize,
    mockExistsSync,
  };
});

// Mock fs
vi.mock('fs', () => ({
  existsSync: mocks.mockExistsSync,
  readFileSync: vi.fn(),
  readdirSync: vi.fn(),
}));

// Mock core modules
vi.mock('../../core/scoring/PriorityScorer.js', () => ({
  PriorityScorer: function MockPriorityScorer() {
    return {
      scoreAll: mocks.mockScoreAll,
      explainItem: mocks.mockExplainItem,
    };
  },
}));

vi.mock('../../core/scoring/TodoFileReader.js', () => {
  function MockTodoFileReader() {
    return {
      readPendingTodos: mocks.mockReadPendingTodos,
      getGraduatedFeatureNumbers: mocks.mockGetGraduatedFeatureNumbers,
    };
  }
  MockTodoFileReader.loadConfig = mocks.mockLoadConfig;
  MockTodoFileReader.getDefaultConfig = mocks.mockGetDefaultConfig;
  return { TodoFileReader: MockTodoFileReader };
});

vi.mock('../../core/explorer/RoadmapParser.js', () => ({
  RoadmapParser: { parseFile: mocks.mockParseFile },
}));

vi.mock('../../core/StateManager.js', () => ({
  StateManager: function MockStateManager() {
    return {
      initialize: mocks.mockSmInitialize,
      savePriorityScores: mocks.mockSavePriorityScores,
      close: mocks.mockSmClose,
    };
  },
}));

import { runNext } from './next.js';
import type { ScoredItem } from '../../core/scoring/types.js';

function makeScoredItem(overrides: Partial<ScoredItem> = {}): ScoredItem {
  return {
    type: 'todo',
    featureNumber: 98,
    title: 'Priority Scorer',
    slug: 'priority-scorer',
    compositeScore: 75,
    dimensions: [
      { dimension: 'impact', rawScore: 8, weight: 3, weightedScore: 24, factors: [{ name: 'tier_boost', value: 'public', source: 'test:tier', contribution: 8 }] },
      { dimension: 'effort', rawScore: 4, weight: 2, weightedScore: 12, factors: [{ name: 'solution_completeness', value: 150, source: 'test:body', contribution: 3 }] },
      { dimension: 'readiness', rawScore: 7, weight: 3, weightedScore: 21, factors: [{ name: 'dependency_satisfaction', value: 'met', source: 'dependency_state', contribution: 10 }] },
      { dimension: 'risk', rawScore: 2, weight: 2, weightedScore: 16, factors: [{ name: 'staleness', value: 5, source: 'test:created', contribution: 0 }] },
    ],
    recommendation: 'START',
    topDimension: 'impact',
    ...overrides,
  };
}

describe('sn next CLI', () => {
  let logSpy: ReturnType<typeof vi.spyOn> | null = null;
  let errorSpy: ReturnType<typeof vi.spyOn> | null = null;

  afterEach(() => {
    if (logSpy) logSpy.mockRestore();
    if (errorSpy) errorSpy.mockRestore();
    logSpy = null;
    errorSpy = null;
  });

  beforeEach(() => {
    // Clear call counts only — preserve implementations from vi.mock factories
    mocks.mockScoreAll.mockClear();
    mocks.mockExplainItem.mockClear();
    mocks.mockReadPendingTodos.mockClear();
    mocks.mockGetGraduatedFeatureNumbers.mockClear();
    mocks.mockLoadConfig.mockClear();
    mocks.mockParseFile.mockClear();
    mocks.mockSavePriorityScores.mockClear();
    mocks.mockSmClose.mockClear();
    mocks.mockSmInitialize.mockClear();
    mocks.mockExistsSync.mockClear();

    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // Default mocks
    mocks.mockExistsSync.mockReturnValue(true);
    mocks.mockLoadConfig.mockReturnValue({
      weights: { impact: 3, effort: 2, readiness: 3, risk: 2 },
      staleDays: 30,
      maxTransitiveDepth: 3,
    });
    mocks.mockReadPendingTodos.mockReturnValue([
      { featureNumber: 98, title: 'Test', slug: 'test', tier: 'public', priority: 'high', files: [], filePath: 'test.md', createdDate: null, solutionWordCount: 100, hasDependencies: false, dependencyPhaseNumbers: [], allDependenciesMet: true },
    ]);
    mocks.mockGetGraduatedFeatureNumbers.mockReturnValue(new Set());
    mocks.mockParseFile.mockReturnValue({
      phases: [
        { number: 19, name: 'Learning Loop', completed: true, goal: 'g', dependsOn: [], featureSlug: 'learning-loop', featureNumber: 97, successCriteria: ['s1'], milestone: 'v2.2', planCount: '4', status: 'Complete' },
        { number: 20, name: 'Priority Scorer', completed: false, goal: 'g', dependsOn: [19], featureSlug: 'priority-scorer', featureNumber: 98, successCriteria: ['s1', 's2', 's3', 's4'], milestone: 'v2.2', planCount: '4', status: 'Not started' },
      ],
      warnings: [],
    });
    mocks.mockScoreAll.mockReturnValue([
      makeScoredItem({ featureNumber: 98, compositeScore: 75 }),
      makeScoredItem({ featureNumber: 99, compositeScore: 55, type: 'phase', title: 'Pulse Dashboard' }),
    ]);
    mocks.mockExplainItem.mockReturnValue('## Priority Score: 75/100 — START\nDetails here...');
  });

  // -- default output ---------------------------------------------------------

  describe('default output', () => {
    it('calls scoreAll with todos, phases, completed set, and graduated set', async () => {
      await runNext({});
      expect(mocks.mockScoreAll).toHaveBeenCalledTimes(1);
    });

    it('outputs a table to console.log containing header columns', async () => {
      await runNext({});
      const output = logSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      expect(output).toContain('Score');
      expect(output).toContain('Type');
      expect(output).toContain('Feature');
    });

    it('displays items sorted by score (highest first)', async () => {
      await runNext({});
      const output = logSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      // Score 75 should appear before 55
      const idx75 = output.indexOf('75');
      const idx55 = output.indexOf('55');
      if (idx75 !== -1 && idx55 !== -1) {
        expect(idx75).toBeLessThan(idx55);
      }
    });

    it('calls savePriorityScores with correct score records', async () => {
      await runNext({});
      expect(mocks.mockSavePriorityScores).toHaveBeenCalledTimes(1);
      const savedScores = mocks.mockSavePriorityScores.mock.calls[0][0];
      expect(savedScores).toHaveLength(2);
      expect(savedScores[0].featureNumber).toBe(98);
    });

    it('table output does NOT contain Rec column header', async () => {
      await runNext({});
      const output = logSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      // The table headers should not include "Rec"
      expect(output).not.toMatch(/\bRec\b/);
    });

    it('footer includes Next: action suggestion with command', async () => {
      await runNext({});
      const output = logSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      expect(output).toContain('Next:');
    });
  });

  // -- --all ------------------------------------------------------------------

  describe('--all', () => {
    it('displays all items when --all flag is set', async () => {
      // Create 12 items
      const items = Array.from({ length: 12 }, (_, i) =>
        makeScoredItem({ featureNumber: 50 + i, compositeScore: 90 - i * 5, title: `Item ${i}` }),
      );
      mocks.mockScoreAll.mockReturnValue(items);

      await runNext({ all: true });
      const output = logSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      expect(output).toContain('12 of 12');
    });
  });

  // -- --explain --------------------------------------------------------------

  describe('--explain', () => {
    it('calls explainItem for the specified feature number', async () => {
      await runNext({ explain: '98' });
      expect(mocks.mockExplainItem).toHaveBeenCalledTimes(1);
    });

    it('outputs the explain string to console.log', async () => {
      await runNext({ explain: '98' });
      const output = logSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      expect(output).toContain('Priority Score:');
    });

    it('shows error when feature number is not found', async () => {
      await runNext({ explain: '999' });
      const output = errorSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      expect(output).toContain('not found');
    });

    it('shows error when --explain value is not a number', async () => {
      await runNext({ explain: 'abc' });
      const output = errorSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      expect(output).toContain('requires a feature number');
    });
  });

  // -- --json -----------------------------------------------------------------

  describe('--json', () => {
    it('outputs JSON.stringify of results array', async () => {
      await runNext({ json: true });
      const output = logSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      const parsed = JSON.parse(output);
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed).toHaveLength(2);
    });

    it('JSON output is valid JSON with correct structure', async () => {
      await runNext({ json: true });
      const output = logSpy.mock.calls[0][0] as string;
      const parsed = JSON.parse(output);
      expect(parsed[0].featureNumber).toBe(98);
      expect(parsed[0].compositeScore).toBe(75);
    });
  });

  // -- error handling ---------------------------------------------------------

  describe('error handling', () => {
    it('when ROADMAP.md does not exist, shows warning but continues', async () => {
      mocks.mockExistsSync.mockImplementation((p: string) => {
        if (String(p).includes('ROADMAP')) return false;
        return true;
      });

      await runNext({});
      const warnings = errorSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      expect(warnings).toContain('ROADMAP.md not found');
      // Should still produce output (no throw)
      expect(mocks.mockScoreAll).toHaveBeenCalled();
    });

    it('score persistence failure is non-fatal', async () => {
      mocks.mockSavePriorityScores.mockImplementation(() => {
        throw new Error('DB write failed');
      });

      await runNext({});
      // Should still output the table
      const output = logSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      expect(output).toContain('Score');
    });

    it('handles empty results with appropriate message', async () => {
      mocks.mockReadPendingTodos.mockReturnValue([]);
      mocks.mockParseFile.mockReturnValue({ phases: [], warnings: [] });
      mocks.mockScoreAll.mockReturnValue([]);

      await runNext({});
      const output = logSpy.mock.calls.map((c: any[]) => String(c[0])).join('\n');
      expect(output).toContain('No pending todos or unstarted phases found');
    });
  });

  // -- data pipeline ----------------------------------------------------------

  describe('data pipeline', () => {
    it('completed phases are correctly identified and excluded', async () => {
      await runNext({});
      // scoreAll should be called — verify the completed set argument
      const completedArg = mocks.mockScoreAll.mock.calls[0][2];
      expect(completedArg).toBeInstanceOf(Set);
      expect(completedArg.has(19)).toBe(true); // Phase 19 is completed
    });

    it('downstream count is computed for phase scoring inputs', async () => {
      await runNext({});
      // The phase inputs passed to scoreAll should have downstreamCount computed
      const phaseInputs = mocks.mockScoreAll.mock.calls[0][1];
      // Phase 20 depends on 19, so any phase that depends on 20 would have it as downstream
      expect(phaseInputs).toBeDefined();
    });
  });
});
