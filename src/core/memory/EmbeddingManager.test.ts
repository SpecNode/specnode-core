/**
 * EmbeddingManager.test.ts - Unit tests for EmbeddingManager LanceDB wrapper.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { StateManager } from '../StateManager.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { ConfigManager } from '../connectivity/ConfigManager.js';
import type { ContentType, VectorRecord } from './types.js';

// ---------------------------------------------------------------------------
// Hoisted mocks
// ---------------------------------------------------------------------------

const lance = vi.hoisted(() => {
  const mockAdd = vi.fn();
  const mockVectorSearch = vi.fn();
  const mockDelete = vi.fn();
  const mockCountRows = vi.fn().mockResolvedValue(42);

  const table = {
    add: mockAdd,
    vectorSearch: mockVectorSearch,
    delete: mockDelete,
    countRows: mockCountRows,
  };

  const mockTableNames = vi.fn().mockResolvedValue([]);
  const mockOpenTable = vi.fn().mockResolvedValue(table);
  const mockCreateTable = vi.fn().mockResolvedValue(table);
  const mockDropTable = vi.fn();

  const db = {
    tableNames: mockTableNames,
    openTable: mockOpenTable,
    createTable: mockCreateTable,
    dropTable: mockDropTable,
  };

  const mockConnect = vi.fn().mockResolvedValue(db);

  return { table, db, mockConnect, mockAdd, mockVectorSearch, mockDelete, mockCountRows, mockTableNames, mockOpenTable, mockCreateTable, mockDropTable };
});

vi.mock('@lancedb/lancedb', () => ({
  connect: lance.mockConnect,
}));

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    mkdirSync: vi.fn(),
  };
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildMocks() {
  const stateManager = {
    getVectorMetadata: vi.fn().mockReturnValue(null),
    setVectorMetadata: vi.fn(),
    getContentChunkHash: vi.fn().mockReturnValue(null),
    upsertContentChunk: vi.fn(),
    deleteContentChunksForFile: vi.fn(),
    getAllContentChunks: vi.fn().mockReturnValue([]),
  } as unknown as StateManager;

  const llmRouter = {
    embed: vi.fn().mockResolvedValue({
      embedding: Array(768).fill(0.1),
      dimensions: 768,
      model: 'nomic-embed-text',
      provider: 'ollama',
      latencyMs: 50,
    }),
  } as unknown as LLMRouter;

  const configManager = {
    getEmbeddingsConfig: vi.fn().mockReturnValue({
      provider: 'ollama',
      model: 'nomic-embed-text',
      dimensions: 768,
    }),
  } as unknown as ConfigManager;

  return { stateManager, llmRouter, configManager };
}

function makeRecord(contentType: ContentType = 'summaries', overrides: Partial<VectorRecord> = {}): VectorRecord {
  return {
    id: 'test-id',
    phase: 1,
    milestone: 'v1.0',
    content: 'test content',
    vector: Array(768).fill(0.1),
    source_file: 'test.md',
    content_type: contentType,
    content_hash: 'abc123',
    token_count: 100,
    heading_path: 'Test > Section',
    frozen: false,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

import { EmbeddingManager } from './EmbeddingManager.js';

describe('EmbeddingManager', () => {
  let em: EmbeddingManager;
  let mocks: ReturnType<typeof buildMocks>;

  beforeEach(() => {
    vi.clearAllMocks();
    lance.mockTableNames.mockResolvedValue([]);
    lance.mockConnect.mockResolvedValue(lance.db);
    lance.mockCreateTable.mockResolvedValue(lance.table);
    lance.mockOpenTable.mockResolvedValue(lance.table);
    mocks = buildMocks();
    em = new EmbeddingManager({
      vectorDir: '/tmp/test-vectors',
      stateManager: mocks.stateManager,
      llmRouter: mocks.llmRouter,
      configManager: mocks.configManager,
    });
  });

  describe('initialize', () => {
    it('sets available to true on success', async () => {
      await em.initialize();
      expect(em.isAvailable()).toBe(true);
    });

    it('sets available to false on import failure', async () => {
      lance.mockConnect.mockRejectedValueOnce(new Error('Module not found'));
      await em.initialize();
      expect(em.isAvailable()).toBe(false);
    });

    it('opens existing tables during initialization', async () => {
      lance.mockTableNames.mockResolvedValue(['summaries', 'lessons']);
      await em.initialize();
      expect(lance.mockOpenTable).toHaveBeenCalledTimes(2);
      expect(em.isAvailable()).toBe(true);
    });
  });

  describe('upsert', () => {
    it('creates table on first upsert', async () => {
      await em.initialize();
      const records = [makeRecord('summaries')];
      const count = await em.upsert('summaries', records);
      expect(lance.mockCreateTable).toHaveBeenCalledWith('summaries', records);
      expect(count).toBe(1);
    });

    it('adds to existing table', async () => {
      lance.mockTableNames.mockResolvedValue(['summaries']);
      await em.initialize();
      const records = [makeRecord('summaries')];
      const count = await em.upsert('summaries', records);
      expect(lance.table.add).toHaveBeenCalledWith(records);
      expect(count).toBe(1);
    });

    it('returns 0 when unavailable', async () => {
      // Don't initialize - unavailable
      const count = await em.upsert('summaries', [makeRecord()]);
      expect(count).toBe(0);
    });

    it('throws on dimension mismatch', async () => {
      await em.initialize();
      (mocks.stateManager.getVectorMetadata as any).mockReturnValue('512');
      const records = [makeRecord('summaries')];
      await expect(em.upsert('summaries', records)).rejects.toThrow('Embedding dimension mismatch');
    });

    it('stores dimension in metadata', async () => {
      await em.initialize();
      await em.upsert('summaries', [makeRecord()]);
      expect(mocks.stateManager.setVectorMetadata).toHaveBeenCalledWith('embedding_dim', '768');
    });
  });

  describe('search', () => {
    it('returns empty when unavailable', async () => {
      const results = await em.search([0.1], 'summaries');
      expect(results).toEqual([]);
    });

    it('returns ranked results', async () => {
      lance.mockTableNames.mockResolvedValue(['summaries']);
      const mockResults = [
        { content: 'a', _distance: 0.1, source_file: 'a.md', phase: 1, milestone: 'v1', content_type: 'summaries', heading_path: 'A', token_count: 50 },
        { content: 'b', _distance: 0.5, source_file: 'b.md', phase: 2, milestone: 'v2', content_type: 'summaries', heading_path: 'B', token_count: 80 },
      ];
      lance.table.vectorSearch.mockReturnValue({
        limit: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue(mockResults) }),
      });
      await em.initialize();
      const results = await em.search([0.1], 'summaries', 10);
      expect(results).toHaveLength(2);
      expect(results[0].score).toBeGreaterThan(results[1].score);
    });

    it('maps _distance to score via 1/(1+d)', async () => {
      lance.mockTableNames.mockResolvedValue(['summaries']);
      const mockResults = [
        { content: 'test', _distance: 1.0, source_file: 'test.md', phase: 1, milestone: 'v1', content_type: 'summaries', heading_path: 'T', token_count: 10 },
      ];
      lance.table.vectorSearch.mockReturnValue({
        limit: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue(mockResults) }),
      });
      await em.initialize();
      const results = await em.search([0.1], 'summaries');
      expect(results[0].score).toBeCloseTo(0.5, 5);
    });
  });

  describe('searchAll', () => {
    it('merges from multiple tables', async () => {
      lance.mockTableNames.mockResolvedValue(['summaries', 'lessons']);
      lance.table.vectorSearch.mockReturnValue({
        limit: vi.fn().mockReturnValue({
          toArray: vi.fn().mockResolvedValue([
            { content: 'x', _distance: 0.2, source_file: 'x.md', phase: 1, milestone: 'v1', content_type: 'summaries', heading_path: 'X', token_count: 10 },
          ]),
        }),
      });
      await em.initialize();
      const results = await em.searchAll([0.1]);
      expect(results.length).toBeGreaterThanOrEqual(1);
    });

    it('filters by contentTypes', async () => {
      lance.mockTableNames.mockResolvedValue(['summaries', 'lessons']);
      lance.table.vectorSearch.mockReturnValue({
        limit: vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue([]) }),
      });
      await em.initialize();
      // Only search 'summaries'
      await em.searchAll([0.1], { contentTypes: ['summaries'] });
      // vectorSearch should have been called only for summaries table
      expect(lance.table.vectorSearch).toHaveBeenCalledTimes(1);
    });

    it('applies phaseRange filter', async () => {
      lance.mockTableNames.mockResolvedValue(['summaries']);
      lance.table.vectorSearch.mockReturnValue({
        limit: vi.fn().mockReturnValue({
          toArray: vi.fn().mockResolvedValue([
            { content: 'a', _distance: 0.1, source_file: 'a.md', phase: 1, milestone: 'v1', content_type: 'summaries', heading_path: 'A', token_count: 10 },
            { content: 'b', _distance: 0.2, source_file: 'b.md', phase: 5, milestone: 'v2', content_type: 'summaries', heading_path: 'B', token_count: 20 },
          ]),
        }),
      });
      await em.initialize();
      const results = await em.searchAll([0.1], { phaseRange: { min: 1, max: 3 } });
      expect(results.every(r => r.phase >= 1 && r.phase <= 3)).toBe(true);
    });
  });

  describe('embed', () => {
    it('calls LLMRouter tier 1 without override', async () => {
      await em.initialize();
      const vector = await em.embed('test text');
      expect(mocks.llmRouter.embed).toHaveBeenCalledWith(1, 'test text');
      expect(vector).toHaveLength(768);
    });

    it('uses fallback on primary failure', async () => {
      (mocks.configManager.getEmbeddingsConfig as any).mockReturnValue({
        provider: 'ollama',
        model: 'nomic-embed-text',
        dimensions: 768,
        fallback: 'openai',
      });
      (mocks.llmRouter.embed as any)
        .mockRejectedValueOnce(new Error('ollama down'))
        .mockResolvedValueOnce({ embedding: Array(768).fill(0.2) });
      const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      await em.initialize();
      const vector = await em.embed('test');
      expect(mocks.llmRouter.embed).toHaveBeenCalledTimes(2);
      expect(vector).toHaveLength(768);
      spy.mockRestore();
    });

    it('throws when no fallback configured', async () => {
      (mocks.configManager.getEmbeddingsConfig as any).mockReturnValue({
        provider: 'ollama',
        model: 'nomic-embed-text',
        dimensions: 768,
      });
      (mocks.llmRouter.embed as any).mockRejectedValueOnce(new Error('ollama down'));
      await em.initialize();
      await expect(em.embed('test')).rejects.toThrow('ollama down');
    });
  });

  describe('deleteBySourceFile', () => {
    it('escapes single quotes in source file path', async () => {
      lance.mockTableNames.mockResolvedValue(['summaries']);
      await em.initialize();
      await em.deleteBySourceFile("file's.md", 'summaries');
      expect(lance.table.delete).toHaveBeenCalledWith("source_file = 'file''s.md'");
    });
  });

  describe('dropAllTables', () => {
    it('drops all 7 tables and clears maps', async () => {
      await em.initialize();
      await em.dropAllTables();
      expect(lance.db.dropTable).toHaveBeenCalledTimes(7);
    });
  });
});
