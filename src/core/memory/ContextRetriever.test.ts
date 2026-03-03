/**
 * ContextRetriever.test.ts - Unit tests for ContextRetriever with token budget.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContextRetriever } from './ContextRetriever.js';
import type { EmbeddingManager } from './EmbeddingManager.js';
import type { StateManager } from '../StateManager.js';
import type { RetrievalResult } from './types.js';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeResult(overrides: Partial<RetrievalResult> = {}): RetrievalResult {
  return {
    content: 'Default test content for retrieval result.',
    score: 0.75,
    source_file: 'test.md',
    phase: 1,
    milestone: 'v1.0',
    content_type: 'summaries',
    heading_path: 'Test > Section',
    token_count: 500,
    ...overrides,
  };
}

const fixtures: RetrievalResult[] = [
  makeResult({ score: 0.95, token_count: 500, content: 'Result A', heading_path: 'A' }),
  makeResult({ score: 0.88, token_count: 800, content: 'Result B', heading_path: 'B' }),
  makeResult({ score: 0.75, token_count: 1200, content: 'Result C', heading_path: 'C' }),
  makeResult({ score: 0.60, token_count: 600, content: 'Result D', heading_path: 'D' }),
  makeResult({ score: 0.45, token_count: 300, content: 'Result E', heading_path: 'E' }),
];

// ---------------------------------------------------------------------------
// Mock builder
// ---------------------------------------------------------------------------

function buildMockEmbeddingManager(overrides: Partial<Record<string, any>> = {}) {
  return {
    isAvailable: vi.fn().mockReturnValue(true),
    embed: vi.fn().mockResolvedValue(Array(768).fill(0.1)),
    searchAll: vi.fn().mockResolvedValue([...fixtures]),
    ...overrides,
  } as unknown as EmbeddingManager;
}

function buildMockStateManager(overrides: Partial<Record<string, any>> = {}) {
  return {
    getVectorMetadata: vi.fn().mockReturnValue(null),
    ...overrides,
  } as unknown as StateManager;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ContextRetriever', () => {
  let em: ReturnType<typeof buildMockEmbeddingManager>;
  let retriever: ContextRetriever;

  beforeEach(() => {
    vi.clearAllMocks();
    em = buildMockEmbeddingManager();
    retriever = new ContextRetriever({ embeddingManager: em });
  });

  describe('retrieve', () => {
    it('returns empty when unavailable', async () => {
      em = buildMockEmbeddingManager({ isAvailable: vi.fn().mockReturnValue(false) });
      retriever = new ContextRetriever({ embeddingManager: em });
      const response = await retriever.retrieve('test query');
      expect(response.results).toEqual([]);
      expect(response.totalAvailable).toBe(0);
    });

    it('generates embedding from query', async () => {
      await retriever.retrieve('architecture decisions');
      expect(em.embed).toHaveBeenCalledWith('architecture decisions');
    });

    it('returns results sorted by score', async () => {
      const response = await retriever.retrieve('test');
      // Results are already sorted by searchAll, but verify they're in order
      for (let i = 1; i < response.results.length; i++) {
        expect(response.results[i - 1].score).toBeGreaterThanOrEqual(response.results[i].score);
      }
    });

    it('enforces token budget (1500)', async () => {
      // Budget 1500: A(500) + B(800) = 1300 fits, C(1200) won't fit, D(600) won't fit, E(300) fits
      const response = await retriever.retrieve('test', { tokenBudget: 1500 });
      // A(500) + B(800) + E(300) = 1600 > 1500, so A(500) + B(800) = 1300
      expect(response.totalTokens).toBeLessThanOrEqual(1500);
      expect(response.results.length).toBeGreaterThanOrEqual(2);
    });

    it('provides at-least-one guarantee', async () => {
      const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      // Budget 100 with all results over 100 tokens
      const response = await retriever.retrieve('test', { tokenBudget: 100 });
      expect(response.results.length).toBe(1);
      expect(response.results[0].score).toBe(0.95); // First (best) result
      spy.mockRestore();
    });

    it('logs warning for at-least-one override', async () => {
      const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      await retriever.retrieve('test', { tokenBudget: 100 });
      expect(spy).toHaveBeenCalledWith(expect.stringContaining('exceeds budget'));
      spy.mockRestore();
    });

    it('uses default topK of 10', async () => {
      await retriever.retrieve('test');
      expect(em.searchAll).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ topK: 10 }));
    });

    it('uses default budget of 4000', async () => {
      const response = await retriever.retrieve('test');
      expect(response.budgetUsed).toBe(4000);
    });

    it('caps budget at 8000', async () => {
      const response = await retriever.retrieve('test', { tokenBudget: 99999 });
      expect(response.budgetUsed).toBe(8000);
    });

    it('passes contentTypes to searchAll', async () => {
      await retriever.retrieve('test', { contentTypes: ['lessons', 'decisions'] });
      expect(em.searchAll).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({ contentTypes: ['lessons', 'decisions'] })
      );
    });

    it('passes milestoneFilter to searchAll', async () => {
      await retriever.retrieve('test', { milestoneFilter: 'v2.0' });
      expect(em.searchAll).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({ milestoneFilter: 'v2.0' })
      );
    });

    it('returns totalAvailable count', async () => {
      const response = await retriever.retrieve('test');
      expect(response.totalAvailable).toBe(5);
    });
  });

  describe('retrieveForPhase', () => {
    it('sets phaseRange for target phase', async () => {
      await retriever.retrieveForPhase(15);
      expect(em.searchAll).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({ phaseRange: { min: 15, max: 15 } })
      );
    });

    it('generates synthetic query with phase number', async () => {
      await retriever.retrieveForPhase(15);
      expect(em.embed).toHaveBeenCalledWith('phase 15 context decisions lessons');
    });

    it('merges additional options', async () => {
      await retriever.retrieveForPhase(15, { contentTypes: ['decisions'] });
      expect(em.searchAll).toHaveBeenCalledWith(
        expect.any(Array),
        expect.objectContaining({
          contentTypes: ['decisions'],
          phaseRange: { min: 15, max: 15 },
        })
      );
    });
  });

  describe('isAvailable', () => {
    it('returns true when embedding manager is available', () => {
      expect(retriever.isAvailable()).toBe(true);
    });

    it('returns false when embedding manager is unavailable', () => {
      em = buildMockEmbeddingManager({ isAvailable: vi.fn().mockReturnValue(false) });
      retriever = new ContextRetriever({ embeddingManager: em });
      expect(retriever.isAvailable()).toBe(false);
    });
  });

  describe('formatResults', () => {
    it('includes header with count and tokens', () => {
      const response = { results: [fixtures[0]], totalAvailable: 5, totalTokens: 500, budgetUsed: 4000 };
      const output = retriever.formatResults(response);
      expect(output).toContain('Found 1 relevant chunks');
      expect(output).toContain('500 tokens');
    });

    it('truncates long content at 300 chars', () => {
      const longResult = makeResult({ content: 'x'.repeat(400) });
      const response = { results: [longResult], totalAvailable: 1, totalTokens: 500, budgetUsed: 4000 };
      const output = retriever.formatResults(response);
      expect(output).toContain('...');
    });

    it('includes score in output', () => {
      const response = { results: [fixtures[0]], totalAvailable: 1, totalTokens: 500, budgetUsed: 4000 };
      const output = retriever.formatResults(response);
      expect(output).toContain('0.95');
    });

    it('shows truncation message when more results available', () => {
      const response = { results: [fixtures[0]], totalAvailable: 5, totalTokens: 500, budgetUsed: 4000 };
      const output = retriever.formatResults(response);
      expect(output).toContain('4 more results below budget');
    });
  });

  describe('computeTotalTokens', () => {
    it('sums token_count across results', () => {
      const total = retriever.computeTotalTokens([fixtures[0], fixtures[1]]);
      expect(total).toBe(1300); // 500 + 800
    });
  });

  describe('getStalenessInfo', () => {
    it('returns Infinity age when no index exists', () => {
      const sm = buildMockStateManager();
      const info = ContextRetriever.getStalenessInfo(sm);
      expect(info.lastIndexAt).toBeNull();
      expect(info.ageMs).toBe(Infinity);
    });

    it('computes age in milliseconds', () => {
      const timestamp = new Date(Date.now() - 3600000).toISOString(); // 1 hour ago
      const sm = buildMockStateManager({
        getVectorMetadata: vi.fn().mockReturnValue(timestamp),
      });
      const info = ContextRetriever.getStalenessInfo(sm);
      expect(info.lastIndexAt).toBe(timestamp);
      expect(info.ageMs).toBeGreaterThanOrEqual(3500000); // ~1 hour
      expect(info.ageMs).toBeLessThan(3700000);
    });
  });
});
