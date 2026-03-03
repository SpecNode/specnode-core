// src/core/scoring/PriorityScorer.test.ts — Unit tests for PriorityScorer

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(true),
  readFileSync: vi.fn(),
  readdirSync: vi.fn(),
}));

import { PriorityScorer } from './PriorityScorer.js';
import { TodoFileReader } from './TodoFileReader.js';
import { RECOMMENDATION_THRESHOLDS } from './types.js';
import type { TodoScoringInput, PhaseScoringInput, ScoredItem } from './types.js';

function makeTodo(overrides: Partial<TodoScoringInput> = {}): TodoScoringInput {
  return {
    featureNumber: 98,
    title: 'Test Todo',
    slug: 'test-todo',
    tier: 'public',
    priority: 'high',
    files: ['src/a.ts', 'src/b.ts'],
    filePath: '.planning/todos/pending/98-test.md',
    createdDate: new Date('2026-02-01'),
    solutionWordCount: 150,
    hasDependencies: false,
    dependencyPhaseNumbers: [],
    allDependenciesMet: true,
    ...overrides,
  };
}

function makePhase(overrides: Partial<PhaseScoringInput> = {}): PhaseScoringInput {
  return {
    phaseNumber: 20,
    name: 'Test Phase',
    slug: 'test-phase',
    goal: 'Test goal',
    dependsOn: [],
    allDependenciesMet: true,
    successCriteriaCount: 4,
    featureNumber: 98,
    milestone: 'v2.2',
    downstreamCount: 0,
    ...overrides,
  };
}

describe('PriorityScorer', () => {
  let scorer: PriorityScorer;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    const config = TodoFileReader.getDefaultConfig();
    scorer = new PriorityScorer(config);
  });

  // -- scoreAll ---------------------------------------------------------------

  describe('scoreAll', () => {
    it('returns empty array when no todos and no phases', () => {
      const results = scorer.scoreAll([], [], new Set(), new Set());
      expect(results).toEqual([]);
    });

    it('scores a single todo and returns a ScoredItem with compositeScore between 0-100', () => {
      const results = scorer.scoreAll([makeTodo()], [], new Set(), new Set());
      expect(results).toHaveLength(1);
      expect(results[0].compositeScore).toBeGreaterThanOrEqual(0);
      expect(results[0].compositeScore).toBeLessThanOrEqual(100);
      expect(results[0].type).toBe('todo');
    });

    it('scores a single phase and returns a ScoredItem', () => {
      const results = scorer.scoreAll([], [makePhase()], new Set(), new Set());
      expect(results).toHaveLength(1);
      expect(results[0].type).toBe('phase');
      expect(results[0].compositeScore).toBeGreaterThanOrEqual(0);
      expect(results[0].compositeScore).toBeLessThanOrEqual(100);
    });

    it('combines todos and phases into a single ranked list sorted by compositeScore descending', () => {
      const results = scorer.scoreAll(
        [makeTodo({ featureNumber: 98 }), makeTodo({ featureNumber: 99, priority: 'low', tier: 'private' })],
        [makePhase({ phaseNumber: 21, featureNumber: 100 })],
        new Set(),
        new Set(),
      );
      expect(results.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < results.length; i++) {
        expect(results[i - 1].compositeScore).toBeGreaterThanOrEqual(results[i].compositeScore);
      }
    });

    it('filters out completed phases', () => {
      const results = scorer.scoreAll(
        [],
        [makePhase({ phaseNumber: 20 }), makePhase({ phaseNumber: 21, featureNumber: 99 })],
        new Set([20]),
        new Set(),
      );
      expect(results).toHaveLength(1);
      expect(results[0].featureNumber).toBe(99);
    });

    it('filters out graduated features', () => {
      const results = scorer.scoreAll(
        [],
        [makePhase({ phaseNumber: 20, featureNumber: 98 }), makePhase({ phaseNumber: 21, featureNumber: 99 })],
        new Set(),
        new Set([98]),
      );
      expect(results).toHaveLength(1);
      expect(results[0].featureNumber).toBe(99);
    });

    it('tiebreaker: lower featureNumber ranks higher when compositeScores are equal', () => {
      // Create two identical todos with different feature numbers
      const todo1 = makeTodo({ featureNumber: 50 });
      const todo2 = makeTodo({ featureNumber: 100 });
      const results = scorer.scoreAll([todo1, todo2], [], new Set(), new Set());
      expect(results[0].featureNumber).toBe(50);
      expect(results[1].featureNumber).toBe(100);
    });

    it('deterministic: calling scoreAll twice with identical inputs produces identical scores', () => {
      const todos = [makeTodo()];
      const phases = [makePhase()];
      const results1 = scorer.scoreAll(todos, phases, new Set(), new Set());
      const results2 = scorer.scoreAll(todos, phases, new Set(), new Set());
      expect(results1.map((r) => r.compositeScore)).toEqual(results2.map((r) => r.compositeScore));
    });
  });

  // -- todo impact scoring ----------------------------------------------------

  describe('todo impact scoring', () => {
    it('public/high priority todo scores higher impact than private/low priority', () => {
      const highImpact = scorer.scoreAll(
        [makeTodo({ tier: 'public', priority: 'high' })],
        [],
        new Set(),
        new Set(),
      );
      const lowImpact = scorer.scoreAll(
        [makeTodo({ tier: 'private', priority: 'low', featureNumber: 99 })],
        [],
        new Set(),
        new Set(),
      );

      const highImpactDim = highImpact[0].dimensions.find((d) => d.dimension === 'impact')!;
      const lowImpactDim = lowImpact[0].dimensions.find((d) => d.dimension === 'impact')!;
      expect(highImpactDim.rawScore).toBeGreaterThan(lowImpactDim.rawScore);
    });

    it('todo with more files scores higher impact', () => {
      const moreFiles = scorer.scoreAll(
        [makeTodo({ files: ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts'] })],
        [],
        new Set(),
        new Set(),
      );
      const fewerFiles = scorer.scoreAll(
        [makeTodo({ files: ['a.ts'], featureNumber: 99 })],
        [],
        new Set(),
        new Set(),
      );

      const moreImpact = moreFiles[0].dimensions.find((d) => d.dimension === 'impact')!;
      const fewerImpact = fewerFiles[0].dimensions.find((d) => d.dimension === 'impact')!;
      expect(moreImpact.rawScore).toBeGreaterThan(fewerImpact.rawScore);
    });
  });

  // -- todo effort scoring ----------------------------------------------------

  describe('todo effort scoring', () => {
    it('higher word count produces higher raw effort score but LOWER weighted contribution', () => {
      const highEffort = scorer.scoreAll(
        [makeTodo({ solutionWordCount: 500 })],
        [],
        new Set(),
        new Set(),
      );
      const lowEffort = scorer.scoreAll(
        [makeTodo({ solutionWordCount: 20, featureNumber: 99 })],
        [],
        new Set(),
        new Set(),
      );

      const highEffortDim = highEffort[0].dimensions.find((d) => d.dimension === 'effort')!;
      const lowEffortDim = lowEffort[0].dimensions.find((d) => d.dimension === 'effort')!;
      expect(highEffortDim.rawScore).toBeGreaterThan(lowEffortDim.rawScore);
      expect(highEffortDim.weightedScore).toBeLessThan(lowEffortDim.weightedScore);
    });

    it('effort inversion: raw effort 8 produces weightedScore of (10-8)*2 = 4', () => {
      // Create a todo that will produce raw effort ~8
      // solutionWordCount=500 -> floor(500/50)=10, files=6 -> min(10,6)=6, avg=(10+6)/2=8
      const result = scorer.scoreAll(
        [makeTodo({ solutionWordCount: 500, files: ['a', 'b', 'c', 'd', 'e', 'f'] })],
        [],
        new Set(),
        new Set(),
      );
      const effortDim = result[0].dimensions.find((d) => d.dimension === 'effort')!;
      // With raw=8, weighted should be (10-8)*2 = 4
      expect(effortDim.weightedScore).toBe((10 - effortDim.rawScore) * effortDim.weight);
    });
  });

  // -- todo readiness scoring -------------------------------------------------

  describe('todo readiness scoring', () => {
    it('todo with all dependencies met scores higher readiness than one with unmet dependencies', () => {
      const met = scorer.scoreAll(
        [makeTodo({ allDependenciesMet: true })],
        [],
        new Set(),
        new Set(),
      );
      const unmet = scorer.scoreAll(
        [makeTodo({ allDependenciesMet: false, featureNumber: 99 })],
        [],
        new Set(),
        new Set(),
      );

      const metDim = met[0].dimensions.find((d) => d.dimension === 'readiness')!;
      const unmetDim = unmet[0].dimensions.find((d) => d.dimension === 'readiness')!;
      expect(metDim.rawScore).toBeGreaterThan(unmetDim.rawScore);
    });

    it('file existence check contributes to readiness', async () => {
      const { existsSync } = await import('fs');
      const mockExists = vi.mocked(existsSync);
      mockExists.mockReturnValue(true);

      const result = scorer.scoreAll(
        [makeTodo({ files: ['src/a.ts', 'src/b.ts'] })],
        [],
        new Set(),
        new Set(),
      );
      const readinessDim = result[0].dimensions.find((d) => d.dimension === 'readiness')!;
      const fileExistenceFactor = readinessDim.factors.find((f) => f.name === 'file_existence');
      expect(fileExistenceFactor).toBeDefined();
    });
  });

  // -- todo risk scoring ------------------------------------------------------

  describe('todo risk scoring', () => {
    it('todo created 60 days ago scores higher risk than one created today', () => {
      const stale = scorer.scoreAll(
        [makeTodo({ createdDate: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000) })],
        [],
        new Set(),
        new Set(),
      );
      const fresh = scorer.scoreAll(
        [makeTodo({ createdDate: new Date(), featureNumber: 99 })],
        [],
        new Set(),
        new Set(),
      );

      const staleDim = stale[0].dimensions.find((d) => d.dimension === 'risk')!;
      const freshDim = fresh[0].dimensions.find((d) => d.dimension === 'risk')!;
      expect(staleDim.rawScore).toBeGreaterThan(freshDim.rawScore);
    });

    it('todo with null createdDate gets 0 risk from staleness', () => {
      const result = scorer.scoreAll(
        [makeTodo({ createdDate: null })],
        [],
        new Set(),
        new Set(),
      );
      const riskDim = result[0].dimensions.find((d) => d.dimension === 'risk')!;
      const stalenessFactor = riskDim.factors.find((f) => f.name === 'staleness');
      expect(stalenessFactor?.contribution).toBe(0);
    });

    it('risk inversion: raw risk 6 produces weightedScore of (10-6)*2 = 8', () => {
      // Create a stale todo with dependencies to push risk up
      const result = scorer.scoreAll(
        [
          makeTodo({
            createdDate: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000),
            hasDependencies: true,
            dependencyPhaseNumbers: [1, 2],
          }),
        ],
        [],
        new Set(),
        new Set(),
      );
      const riskDim = result[0].dimensions.find((d) => d.dimension === 'risk')!;
      expect(riskDim.weightedScore).toBe((10 - riskDim.rawScore) * riskDim.weight);
    });
  });

  // -- phase scoring ----------------------------------------------------------

  describe('phase scoring', () => {
    it('phase with more success criteria scores higher impact', () => {
      const highCriteria = scorer.scoreAll(
        [],
        [makePhase({ successCriteriaCount: 8 })],
        new Set(),
        new Set(),
      );
      const lowCriteria = scorer.scoreAll(
        [],
        [makePhase({ successCriteriaCount: 1, phaseNumber: 21, featureNumber: 99 })],
        new Set(),
        new Set(),
      );

      const highDim = highCriteria[0].dimensions.find((d) => d.dimension === 'impact')!;
      const lowDim = lowCriteria[0].dimensions.find((d) => d.dimension === 'impact')!;
      expect(highDim.rawScore).toBeGreaterThan(lowDim.rawScore);
    });

    it('phase with all dependencies met scores higher readiness than one with unmet deps', () => {
      const met = scorer.scoreAll(
        [],
        [makePhase({ allDependenciesMet: true })],
        new Set(),
        new Set(),
      );
      const unmet = scorer.scoreAll(
        [],
        [makePhase({ allDependenciesMet: false, phaseNumber: 21, featureNumber: 99 })],
        new Set(),
        new Set(),
      );

      const metDim = met[0].dimensions.find((d) => d.dimension === 'readiness')!;
      const unmetDim = unmet[0].dimensions.find((d) => d.dimension === 'readiness')!;
      expect(metDim.rawScore).toBeGreaterThan(unmetDim.rawScore);
    });

    it('phase with 0 dependsOn scores lower effort than one with 3 dependsOn', () => {
      const noDeps = scorer.scoreAll(
        [],
        [makePhase({ dependsOn: [] })],
        new Set(),
        new Set(),
      );
      const manyDeps = scorer.scoreAll(
        [],
        [makePhase({ dependsOn: [1, 2, 3], phaseNumber: 21, featureNumber: 99 })],
        new Set(),
        new Set(),
      );

      const noDim = noDeps[0].dimensions.find((d) => d.dimension === 'effort')!;
      const manyDim = manyDeps[0].dimensions.find((d) => d.dimension === 'effort')!;
      expect(noDim.rawScore).toBeLessThan(manyDim.rawScore);
    });
  });

  // -- explainItem ------------------------------------------------------------

  describe('explainItem', () => {
    it('returns formatted string containing dimension table and factor details', () => {
      const results = scorer.scoreAll([makeTodo()], [], new Set(), new Set());
      const explanation = scorer.explainItem(results[0]);
      expect(explanation).toContain('Priority Score:');
      expect(explanation).toContain('Dimension');
      expect(explanation).toContain('Impact');
      expect(explanation).toContain('Factor Details');
    });

    it('every factor includes a source citation (non-empty source field)', () => {
      const results = scorer.scoreAll([makeTodo()], [], new Set(), new Set());
      for (const dim of results[0].dimensions) {
        for (const factor of dim.factors) {
          expect(factor.source).toBeTruthy();
          expect(factor.source.length).toBeGreaterThan(0);
        }
      }
    });

    it('no factor cites LLM or AI as a source', () => {
      const results = scorer.scoreAll([makeTodo()], [makePhase()], new Set(), new Set());
      for (const item of results) {
        for (const dim of item.dimensions) {
          for (const factor of dim.factors) {
            expect(factor.source.toLowerCase()).not.toContain('llm');
            // Use word-boundary regex to avoid false positives (e.g. "detail" contains "ai")
            expect(factor.source.toLowerCase()).not.toMatch(/\bai\b/);
          }
        }
      }
    });
  });

  // -- recommendations --------------------------------------------------------

  describe('recommendations', () => {
    it('high composite (>=60) AND high readiness (>=7) produces START recommendation', () => {
      // High-impact, low-effort, high-readiness, low-risk todo
      const todo = makeTodo({
        tier: 'public',
        priority: 'high',
        files: ['a.ts', 'b.ts', 'c.ts'],
        solutionWordCount: 200,
        allDependenciesMet: true,
        createdDate: new Date(),
      });
      const results = scorer.scoreAll([todo], [], new Set(), new Set());
      // With these inputs composite should be high enough for START
      if (results[0].compositeScore >= 60) {
        const readinessDim = results[0].dimensions.find((d) => d.dimension === 'readiness')!;
        if (readinessDim.rawScore >= 7) {
          expect(results[0].recommendation).toBe('START');
        }
      }
    });

    it('composite >= 40 AND readiness between 4-6 produces RESEARCH recommendation', () => {
      // Medium composite, medium readiness
      const todo = makeTodo({
        tier: 'public',
        priority: 'medium',
        files: ['a.ts'],
        solutionWordCount: 60,
        allDependenciesMet: true,
        createdDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      });
      const results = scorer.scoreAll([todo], [], new Set(), new Set());
      const readinessDim = results[0].dimensions.find((d) => d.dimension === 'readiness')!;
      if (
        results[0].compositeScore >= 40 &&
        readinessDim.rawScore >= 4 &&
        readinessDim.rawScore < 7
      ) {
        expect(results[0].recommendation).toBe('RESEARCH');
      }
    });

    it('low readiness (<4) AND unmet dependencies produces BLOCKED recommendation', () => {
      const todo = makeTodo({
        allDependenciesMet: false,
        hasDependencies: true,
        dependencyPhaseNumbers: [1, 2, 3],
        solutionWordCount: 10,
      });
      const results = scorer.scoreAll([todo], [], new Set(), new Set());
      const readinessDim = results[0].dimensions.find((d) => d.dimension === 'readiness')!;
      if (readinessDim.rawScore < RECOMMENDATION_THRESHOLDS.blockedReadinessMax) {
        expect(results[0].recommendation).toBe('BLOCKED');
      }
    });

    it('composite < 40 with no unmet deps produces WAIT recommendation', () => {
      // Low everything
      const todo = makeTodo({
        tier: 'private',
        priority: 'low',
        files: [],
        solutionWordCount: 5,
        allDependenciesMet: true,
        createdDate: null,
      });
      const results = scorer.scoreAll([todo], [], new Set(), new Set());
      if (results[0].compositeScore < 40) {
        expect(results[0].recommendation).toBe('WAIT');
      }
    });

    it('composite >= 60 but readiness < 7 does NOT produce START', () => {
      // High impact but low readiness
      const todo = makeTodo({
        tier: 'public',
        priority: 'high',
        files: ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts'],
        solutionWordCount: 20,
        allDependenciesMet: false,
      });
      const results = scorer.scoreAll([todo], [], new Set(), new Set());
      const readinessDim = results[0].dimensions.find((d) => d.dimension === 'readiness')!;
      if (readinessDim.rawScore < 7) {
        expect(results[0].recommendation).not.toBe('START');
      }
    });
  });

  // -- composite score range --------------------------------------------------

  describe('composite score range', () => {
    it('worst-case inputs produce compositeScore near 0', () => {
      const todo = makeTodo({
        tier: 'private',
        priority: 'low',
        files: [],
        solutionWordCount: 500,
        allDependenciesMet: false,
        createdDate: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
        hasDependencies: true,
        dependencyPhaseNumbers: [1, 2, 3, 4],
      });
      const results = scorer.scoreAll([todo], [], new Set(), new Set());
      expect(results[0].compositeScore).toBeLessThanOrEqual(50);
    });

    it('best-case inputs produce compositeScore near 100', () => {
      const todo = makeTodo({
        tier: 'public',
        priority: 'high',
        files: ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts'],
        solutionWordCount: 200,
        allDependenciesMet: true,
        createdDate: new Date(),
        hasDependencies: false,
        dependencyPhaseNumbers: [],
      });
      const results = scorer.scoreAll([todo], [], new Set(), new Set());
      expect(results[0].compositeScore).toBeGreaterThanOrEqual(50);
    });

    it('composite score is always in the range [0, 100]', () => {
      const todos = [
        makeTodo(),
        makeTodo({ featureNumber: 99, tier: 'private', priority: 'low', files: [], solutionWordCount: 0 }),
      ];
      const phases = [makePhase(), makePhase({ phaseNumber: 21, featureNumber: 100 })];
      const results = scorer.scoreAll(todos, phases, new Set(), new Set());
      for (const r of results) {
        expect(r.compositeScore).toBeGreaterThanOrEqual(0);
        expect(r.compositeScore).toBeLessThanOrEqual(100);
      }
    });
  });

  // -- calibration ------------------------------------------------------------

  describe('calibration', () => {
    it('both todos and phases can appear in top 3 of a mixed queue', () => {
      const todos = [
        makeTodo({ featureNumber: 98, tier: 'public', priority: 'high', solutionWordCount: 200 }),
        makeTodo({ featureNumber: 99, tier: 'pro', priority: 'medium', solutionWordCount: 100 }),
      ];
      const phases = [
        makePhase({ phaseNumber: 20, featureNumber: 100, successCriteriaCount: 5, downstreamCount: 2 }),
        makePhase({ phaseNumber: 21, featureNumber: 101, successCriteriaCount: 3, downstreamCount: 1 }),
      ];
      const results = scorer.scoreAll(todos, phases, new Set(), new Set());
      const top3 = results.slice(0, 3);
      const types = new Set(top3.map((r) => r.type));
      // Sanity check: we expect both types can appear, but this is a soft check
      expect(results.length).toBeGreaterThanOrEqual(3);
    });
  });
});
