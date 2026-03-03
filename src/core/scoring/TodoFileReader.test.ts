// src/core/scoring/TodoFileReader.test.ts — Unit tests for TodoFileReader

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('fs', () => ({
  readFileSync: vi.fn(),
  readdirSync: vi.fn(),
  existsSync: vi.fn(),
}));

import { readFileSync, readdirSync, existsSync } from 'fs';
import { TodoFileReader } from './TodoFileReader.js';

const mockExistsSync = vi.mocked(existsSync);
const mockReaddirSync = vi.mocked(readdirSync);
const mockReadFileSync = vi.mocked(readFileSync);

describe('TodoFileReader', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  // -- readPendingTodos -------------------------------------------------------

  describe('readPendingTodos', () => {
    it('returns empty array when directory does not exist', () => {
      mockExistsSync.mockReturnValue(false);
      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      expect(reader.readPendingTodos()).toEqual([]);
    });

    it('parses a valid todo file with all frontmatter fields', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['98-todo.md'] as any);
      mockReadFileSync.mockReturnValue(
        `---
feature: 98
title: "Priority Scorer"
tier: public
priority: high
slug: priority-scorer
created: 2026-02-01T00:00:00.000Z
files:
  - src/core/scoring/PriorityScorer.ts
  - src/core/scoring/types.ts
---

## Problem

This is the solution body with some words here for counting purposes.`,
      );

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const results = reader.readPendingTodos();

      expect(results).toHaveLength(1);
      expect(results[0].featureNumber).toBe(98);
      expect(results[0].title).toBe('Priority Scorer');
      expect(results[0].tier).toBe('public');
      expect(results[0].priority).toBe('high');
      expect(results[0].slug).toBe('priority-scorer');
      expect(results[0].files).toEqual([
        'src/core/scoring/PriorityScorer.ts',
        'src/core/scoring/types.ts',
      ]);
      expect(results[0].createdDate).toBeInstanceOf(Date);
      expect(results[0].solutionWordCount).toBeGreaterThan(0);
    });

    it('handles missing created field by setting createdDate to null', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['99-todo.md'] as any);
      mockReadFileSync.mockReturnValue(
        `---
feature: 99
title: "Test Feature"
tier: public
priority: medium
slug: test-feature
files:
  - src/test.ts
---

Body text here.`,
      );

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const results = reader.readPendingTodos();

      expect(results).toHaveLength(1);
      expect(results[0].createdDate).toBeNull();
    });

    it('handles unparseable created date by setting createdDate to null', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['99-todo.md'] as any);
      mockReadFileSync.mockReturnValue(
        `---
feature: 99
title: "Test"
tier: public
priority: medium
slug: test
created: not-a-date
files:
  - src/test.ts
---

Body.`,
      );

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const results = reader.readPendingTodos();

      expect(results).toHaveLength(1);
      expect(results[0].createdDate).toBeNull();
    });

    it('counts solution words correctly from body after closing ---', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['99-todo.md'] as any);
      mockReadFileSync.mockReturnValue(
        `---
feature: 99
title: "Test"
tier: public
priority: medium
slug: test
files:
  - src/test.ts
---

one two three four five`,
      );

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const results = reader.readPendingTodos();

      expect(results[0].solutionWordCount).toBe(5);
    });

    it('skips non-.md files in directory listing', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['readme.txt', '98-todo.md', 'notes.json'] as any);
      mockReadFileSync.mockReturnValue(
        `---
feature: 98
title: "Test"
tier: public
priority: medium
slug: test
files:
  - src/test.ts
---

Body.`,
      );

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const results = reader.readPendingTodos();

      expect(results).toHaveLength(1);
      expect(mockReadFileSync).toHaveBeenCalledTimes(1);
    });

    it('returns null for files with malformed frontmatter (no --- delimiters)', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['bad.md'] as any);
      mockReadFileSync.mockReturnValue('No frontmatter here, just text.');

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const results = reader.readPendingTodos();

      expect(results).toHaveLength(0);
    });

    it('handles files: as multi-line YAML list', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['98-todo.md'] as any);
      mockReadFileSync.mockReturnValue(
        `---
feature: 98
title: "Test"
tier: public
priority: medium
slug: test
files:
  - src/a.ts
  - src/b.ts
  - src/c.ts
---

Body.`,
      );

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const results = reader.readPendingTodos();

      expect(results[0].files).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts']);
    });

    it('parses multiple todo files from directory, filtering out null results', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue(['98-todo.md', 'bad.md', '99-todo.md'] as any);
      mockReadFileSync
        .mockReturnValueOnce(
          `---
feature: 98
title: "First"
tier: public
priority: high
slug: first
files:
  - src/a.ts
---

Body one.`,
        )
        .mockReturnValueOnce('No frontmatter')
        .mockReturnValueOnce(
          `---
feature: 99
title: "Second"
tier: pro
priority: low
slug: second
files:
  - src/b.ts
---

Body two.`,
        );

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const results = reader.readPendingTodos();

      expect(results).toHaveLength(2);
      expect(results[0].featureNumber).toBe(98);
      expect(results[1].featureNumber).toBe(99);
    });
  });

  // -- getGraduatedFeatureNumbers ---------------------------------------------

  describe('getGraduatedFeatureNumbers', () => {
    it('returns empty Set when done directory does not exist', () => {
      mockExistsSync.mockImplementation((p) => {
        if (String(p).includes('done')) return false;
        return true;
      });
      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      expect(reader.getGraduatedFeatureNumbers()).toEqual(new Set());
    });

    it('extracts feature numbers from filenames', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue([
        '98-2026-02-27-priority-scorer.md',
        '7-2026-02-20-connectivity.md',
      ] as any);

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const nums = reader.getGraduatedFeatureNumbers();

      expect(nums.has(98)).toBe(true);
      expect(nums.has(7)).toBe(true);
      expect(nums.size).toBe(2);
    });

    it('handles filenames that do not start with a number', () => {
      mockExistsSync.mockReturnValue(true);
      mockReaddirSync.mockReturnValue([
        'readme.md',
        '98-2026-02-27-something.md',
      ] as any);

      const reader = new TodoFileReader('/fake/pending', '/fake/done');
      const nums = reader.getGraduatedFeatureNumbers();

      expect(nums.size).toBe(1);
      expect(nums.has(98)).toBe(true);
    });
  });

  // -- getDefaultConfig -------------------------------------------------------

  describe('getDefaultConfig', () => {
    it('returns expected default weights', () => {
      const config = TodoFileReader.getDefaultConfig();
      expect(config.weights).toEqual({ impact: 3, effort: 2, readiness: 3, risk: 2 });
    });

    it('returns staleDays: 30 and maxTransitiveDepth: 3', () => {
      const config = TodoFileReader.getDefaultConfig();
      expect(config.staleDays).toBe(30);
      expect(config.maxTransitiveDepth).toBe(3);
    });

    it('does NOT include a thresholds property', () => {
      const config = TodoFileReader.getDefaultConfig();
      expect((config as any).thresholds).toBeUndefined();
    });
  });

  // -- loadConfig -------------------------------------------------------------

  describe('loadConfig', () => {
    it('returns defaults when config file does not exist', () => {
      mockExistsSync.mockReturnValue(false);
      const config = TodoFileReader.loadConfig('/fake/config.json');
      expect(config).toEqual(TodoFileReader.getDefaultConfig());
    });

    it('merges custom weights with defaults (partial override)', () => {
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue(
        JSON.stringify({ priority_scorer: { weights: { impact: 5 } } }),
      );

      const config = TodoFileReader.loadConfig('/fake/config.json');
      expect(config.weights.impact).toBe(5);
      expect(config.weights.effort).toBe(2); // default
      expect(config.weights.readiness).toBe(3); // default
      expect(config.weights.risk).toBe(2); // default
    });

    it('validates and rejects negative weight values, falling back to defaults', () => {
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue(
        JSON.stringify({ priority_scorer: { weights: { impact: -1 } } }),
      );

      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const config = TodoFileReader.loadConfig('/fake/config.json');

      expect(config.weights.impact).toBe(3); // default
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('validates and rejects non-numeric weight values, falling back to defaults', () => {
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue(
        JSON.stringify({ priority_scorer: { weights: { impact: 'abc' } } }),
      );

      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const config = TodoFileReader.loadConfig('/fake/config.json');

      expect(config.weights.impact).toBe(3); // default
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('returns defaults when priority_scorer key is absent from config', () => {
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue(JSON.stringify({ other_key: true }));

      const config = TodoFileReader.loadConfig('/fake/config.json');
      expect(config).toEqual(TodoFileReader.getDefaultConfig());
    });
  });
});
