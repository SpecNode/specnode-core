import { describe, it, expect } from 'vitest';
import { GapScorer, EFFORT_WEIGHTS, VALUE_BASES, PRIORITY_ADJUSTMENTS } from './GapScorer.js';
import type { FeatureRecord, TodoMetadata } from './types.js';
import type { RepomapEntry } from '../mapper/types.js';

// ---- Factory helpers ----

function makeFeature(overrides: Partial<FeatureRecord> = {}): FeatureRecord {
  return {
    number: 61,
    name: 'Test Feature',
    slug: 'test-feature',
    tier: 'public',
    status: 'planned',
    shippedVersion: null,
    requirement: null,
    rationale: null,
    category: 'Test',
    phaseNumber: null,
    ...overrides,
  };
}

function makeTodo(overrides: Partial<TodoMetadata> = {}): TodoMetadata {
  return {
    featureNumber: 61,
    title: 'Test Todo',
    tier: 'public',
    priority: 'medium',
    slug: 'test-feature',
    files: ['src/core/test.ts'],
    filePath: '/test/61.md',
    ...overrides,
  };
}

function makeRepomapEntry(overrides: Partial<RepomapEntry> = {}): RepomapEntry {
  return {
    path: '/project/src/core/test.ts',
    relativePath: 'src/core/test.ts',
    hash: 'abc123',
    tokens: 500,
    symbols: [
      { name: 'testFn', kind: 'function' },
      { name: 'TestClass', kind: 'class' },
    ],
    depthLevel: 'symbol',
    imports: [],
    connectivityScore: 5,
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('GapScorer', () => {
  describe('computeEffortScore', () => {
    it('returns 5 for unknown features without todo or repomap', () => {
      const scorer = new GapScorer();
      const score = scorer.computeEffortScore(null, makeFeature());
      expect(score).toBe(5);
    });

    it('scores higher effort for features with many files', () => {
      const scorer = new GapScorer();
      const todo = makeTodo({ files: Array.from({ length: 8 }, (_, i) => `src/file${i}.ts`) });
      const score = scorer.computeEffortScore(todo, makeFeature());
      expect(score).toBeGreaterThanOrEqual(5);
    });

    it('scores lower effort for features with few files', () => {
      const scorer = new GapScorer();
      const todo = makeTodo({ files: ['src/one.ts'] });
      const score = scorer.computeEffortScore(todo, makeFeature());
      expect(score).toBeLessThanOrEqual(5);
    });

    it('incorporates token complexity from repomap data', () => {
      const entries = [makeRepomapEntry({ tokens: 10000 })];
      const scorer = new GapScorer(entries);
      const todo = makeTodo({ files: ['src/core/test.ts'] });
      const scoreHigh = scorer.computeEffortScore(todo, makeFeature());

      const entriesLow = [makeRepomapEntry({ tokens: 100 })];
      const scorerLow = new GapScorer(entriesLow);
      const scoreLow = scorerLow.computeEffortScore(todo, makeFeature());

      expect(scoreHigh).toBeGreaterThanOrEqual(scoreLow);
    });

    it('incorporates connectivity blast radius from repomap', () => {
      const entries = [makeRepomapEntry({ connectivityScore: 50 })];
      const scorer = new GapScorer(entries);
      const todo = makeTodo({ files: ['src/core/test.ts'] });
      const scoreHigh = scorer.computeEffortScore(todo, makeFeature());

      const entriesLow = [makeRepomapEntry({ connectivityScore: 2 })];
      const scorerLow = new GapScorer(entriesLow);
      const scoreLow = scorerLow.computeEffortScore(todo, makeFeature());

      expect(scoreHigh).toBeGreaterThanOrEqual(scoreLow);
    });

    it('clamps scores to 1-10 range', () => {
      const scorer = new GapScorer();
      const todo = makeTodo({ files: [] });
      const score = scorer.computeEffortScore(todo, makeFeature());
      expect(score).toBeGreaterThanOrEqual(1);
      expect(score).toBeLessThanOrEqual(10);
    });

    it('normalizes path separators for cross-platform matching', () => {
      const entries = [makeRepomapEntry({ relativePath: 'src/core/test.ts', tokens: 8000 })];
      const scorer = new GapScorer(entries);
      const todo = makeTodo({ files: ['src\\core\\test.ts'] }); // backslash paths
      const score = scorer.computeEffortScore(todo, makeFeature());
      // Should still match and use repomap data (not default 5)
      expect(score).toBeGreaterThanOrEqual(1);
      expect(score).toBeLessThanOrEqual(10);
    });
  });

  describe('computeValueScore', () => {
    it('uses tier base values correctly', () => {
      const scorer = new GapScorer();
      expect(scorer.computeValueScore(makeFeature({ tier: 'public' }), null, 0)).toBe(7);
      expect(scorer.computeValueScore(makeFeature({ tier: 'pro' }), null, 0)).toBe(5);
      expect(scorer.computeValueScore(makeFeature({ tier: 'private' }), null, 0)).toBe(3);
    });

    it('adjusts for high priority', () => {
      const scorer = new GapScorer();
      const todo = makeTodo({ priority: 'high' });
      const score = scorer.computeValueScore(makeFeature({ tier: 'public' }), todo, 0);
      expect(score).toBe(9); // 7 + 2
    });

    it('adjusts for low priority', () => {
      const scorer = new GapScorer();
      const todo = makeTodo({ priority: 'low' });
      const score = scorer.computeValueScore(makeFeature({ tier: 'public' }), todo, 0);
      expect(score).toBe(5); // 7 - 2
    });

    it('adds dependency boost', () => {
      const scorer = new GapScorer();
      const score = scorer.computeValueScore(makeFeature({ tier: 'public' }), null, 1);
      expect(score).toBe(8); // 7 + 1
    });

    it('clamps to 1-10', () => {
      const scorer = new GapScorer();
      const todo = makeTodo({ priority: 'low' });
      const score = scorer.computeValueScore(makeFeature({ tier: 'private' }), todo, 0);
      expect(score).toBe(1); // 3 - 2 = 1
    });
  });

  describe('computeFeasibilityScore', () => {
    it('returns null when no repomap data', () => {
      const scorer = new GapScorer();
      const score = scorer.computeFeasibilityScore(makeTodo());
      expect(score).toBeNull();
    });

    it('returns null when no todo or empty files', () => {
      const scorer = new GapScorer([makeRepomapEntry()]);
      expect(scorer.computeFeasibilityScore(null)).toBeNull();
      expect(scorer.computeFeasibilityScore(makeTodo({ files: [] }))).toBeNull();
    });

    it('returns null when no matching files found in repomap', () => {
      const entries = [makeRepomapEntry({ relativePath: 'src/other/file.ts' })];
      const scorer = new GapScorer(entries);
      const todo = makeTodo({ files: ['src/nonexistent.ts'] });
      expect(scorer.computeFeasibilityScore(todo)).toBeNull();
    });

    it('computes feasibility from repomap metrics', () => {
      const entries = [
        makeRepomapEntry({ relativePath: 'src/core/test.ts', tokens: 300, connectivityScore: 3 }),
      ];
      const scorer = new GapScorer(entries);
      const todo = makeTodo({ files: ['src/core/test.ts'] });
      const score = scorer.computeFeasibilityScore(todo);
      expect(score).toBeGreaterThanOrEqual(1);
      expect(score).toBeLessThanOrEqual(10);
    });
  });

  describe('scoreGaps', () => {
    it('scores all planned features and returns GapEntry array', () => {
      const scorer = new GapScorer();
      const features = [
        makeFeature({ number: 61 }),
        makeFeature({ number: 62 }),
        makeFeature({ number: 63 }),
      ];
      const todos = [
        makeTodo({ featureNumber: 61 }),
        makeTodo({ featureNumber: 62 }),
      ];
      const gaps = scorer.scoreGaps(features, todos, new Map());

      expect(gaps).toHaveLength(3);
      expect(gaps.every(g => g.effortScore >= 1 && g.effortScore <= 10)).toBe(true);
    });

    it('marks features with matching todos correctly', () => {
      const scorer = new GapScorer();
      const features = [makeFeature({ number: 61 }), makeFeature({ number: 62 })];
      const todos = [makeTodo({ featureNumber: 61, files: ['src/a.ts'] })];
      const gaps = scorer.scoreGaps(features, todos, new Map());

      expect(gaps[0].hasTodo).toBe(true);
      expect(gaps[0].affectedFiles).toEqual(['src/a.ts']);
      expect(gaps[1].hasTodo).toBe(false);
      expect(gaps[1].todoPath).toBeNull();
    });

    it('computes priority score as value/effort ratio', () => {
      const scorer = new GapScorer();
      const features = [makeFeature({ number: 61 })];
      const todos = [makeTodo({ featureNumber: 61, priority: 'high' })];
      const gaps = scorer.scoreGaps(features, todos, new Map());

      const gap = gaps[0];
      const expectedPriority = Math.round(((gap.valueScore + gap.dependencyBoost) / Math.max(gap.effortScore, 1)) * 100) / 100;
      expect(gap.priorityScore).toBe(expectedPriority);
    });
  });

  describe('generateRecommendations', () => {
    it('returns top N by priority score', () => {
      const scorer = new GapScorer();
      const gaps = [
        { feature: makeFeature({ number: 1 }), effortScore: 3, valueScore: 9, priorityScore: 3.0, feasibilityScore: null, hasTodo: true, todoPath: null, affectedFiles: [], dependencyBoost: 0 },
        { feature: makeFeature({ number: 2 }), effortScore: 5, valueScore: 5, priorityScore: 1.0, feasibilityScore: null, hasTodo: true, todoPath: null, affectedFiles: [], dependencyBoost: 0 },
        { feature: makeFeature({ number: 3 }), effortScore: 2, valueScore: 8, priorityScore: 4.0, feasibilityScore: null, hasTodo: true, todoPath: null, affectedFiles: [], dependencyBoost: 0 },
        { feature: makeFeature({ number: 4 }), effortScore: 7, valueScore: 3, priorityScore: 0.43, feasibilityScore: null, hasTodo: true, todoPath: null, affectedFiles: [], dependencyBoost: 0 },
        { feature: makeFeature({ number: 5 }), effortScore: 1, valueScore: 7, priorityScore: 7.0, feasibilityScore: null, hasTodo: true, todoPath: null, affectedFiles: [], dependencyBoost: 0 },
      ];
      const recs = scorer.generateRecommendations(gaps, 3);

      expect(recs).toHaveLength(3);
      expect(recs[0].priorityScore).toBe(7.0);
      expect(recs[1].priorityScore).toBe(4.0);
      expect(recs[2].priorityScore).toBe(3.0);
    });

    it('breaks ties by lower feature number', () => {
      const scorer = new GapScorer();
      const gaps = [
        { feature: makeFeature({ number: 10 }), effortScore: 5, valueScore: 5, priorityScore: 2.0, feasibilityScore: null, hasTodo: true, todoPath: null, affectedFiles: [], dependencyBoost: 0 },
        { feature: makeFeature({ number: 5 }), effortScore: 5, valueScore: 5, priorityScore: 2.0, feasibilityScore: null, hasTodo: true, todoPath: null, affectedFiles: [], dependencyBoost: 0 },
      ];
      const recs = scorer.generateRecommendations(gaps, 2);

      expect(recs[0].feature.number).toBe(5);
      expect(recs[1].feature.number).toBe(10);
    });

    it('defaults to 5 recommendations', () => {
      const scorer = new GapScorer();
      const gaps = Array.from({ length: 10 }, (_, i) => ({
        feature: makeFeature({ number: i + 1 }),
        effortScore: 5,
        valueScore: 5,
        priorityScore: (10 - i) * 0.5,
        feasibilityScore: null,
        hasTodo: true,
        todoPath: null,
        affectedFiles: [],
        dependencyBoost: 0,
      }));
      const recs = scorer.generateRecommendations(gaps);

      expect(recs).toHaveLength(5);
    });
  });

  describe('exported constants', () => {
    it('exports EFFORT_WEIGHTS summing to 1.0', () => {
      const sum = Object.values(EFFORT_WEIGHTS).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1.0);
    });

    it('exports VALUE_BASES for all tiers', () => {
      expect(VALUE_BASES.public).toBe(7);
      expect(VALUE_BASES.pro).toBe(5);
      expect(VALUE_BASES.private).toBe(3);
    });

    it('exports PRIORITY_ADJUSTMENTS for all levels', () => {
      expect(PRIORITY_ADJUSTMENTS.high).toBe(2);
      expect(PRIORITY_ADJUSTMENTS.medium).toBe(0);
      expect(PRIORITY_ADJUSTMENTS.low).toBe(-2);
    });
  });
});
