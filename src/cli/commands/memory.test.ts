/**
 * memory.test.ts - Unit tests for the sn memory CLI commands (index, context).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockStateManager = {
  initialize: vi.fn(),
  close: vi.fn(),
  getVectorMetadata: vi.fn().mockReturnValue(null),
  setVectorMetadata: vi.fn(),
  getContentChunkHash: vi.fn().mockReturnValue(null),
  upsertContentChunk: vi.fn(),
  deleteContentChunksForFile: vi.fn(),
  getAllContentChunks: vi.fn().mockReturnValue([]),
  getDb: vi.fn().mockReturnValue({ prepare: vi.fn().mockReturnValue({ all: vi.fn().mockReturnValue([]) }) }),
};

const mockEmbeddingManager = {
  initialize: vi.fn(),
  isAvailable: vi.fn().mockReturnValue(true),
  embed: vi.fn().mockResolvedValue(Array(768).fill(0.1)),
  upsert: vi.fn().mockResolvedValue(5),
  getTableStats: vi.fn().mockResolvedValue({ summaries: 10, lessons: 5, decisions: 3, findings: 2, code_context: 20, research: 1, bugs: 0 }),
  dropAllTables: vi.fn(),
  deleteBySourceFile: vi.fn(),
};

const mockContextRetriever = {
  retrieve: vi.fn().mockResolvedValue({
    results: [{ content: 'Test result', score: 0.9, source_file: 'test.md', phase: 1, milestone: 'v1', content_type: 'summaries', heading_path: 'Test', token_count: 100 }],
    totalAvailable: 1,
    totalTokens: 100,
    budgetUsed: 4000,
  }),
  retrieveForPhase: vi.fn().mockResolvedValue({
    results: [{ content: 'Phase result', score: 0.85, source_file: 'p.md', phase: 5, milestone: 'v2', content_type: 'decisions', heading_path: 'Plan', token_count: 200 }],
    totalAvailable: 1,
    totalTokens: 200,
    budgetUsed: 4000,
  }),
  formatResults: vi.fn().mockReturnValue('Formatted results output'),
  isAvailable: vi.fn().mockReturnValue(true),
};

vi.mock('../../core/StateManager.js', () => ({
  StateManager: vi.fn().mockImplementation(() => mockStateManager),
}));

vi.mock('../../core/memory/EmbeddingManager.js', () => ({
  EmbeddingManager: vi.fn().mockImplementation(() => mockEmbeddingManager),
}));

vi.mock('../../core/memory/ContextRetriever.js', () => ({
  ContextRetriever: vi.fn().mockImplementation(() => mockContextRetriever),
}));

vi.mock('../../core/connectivity/ConfigManager.js', () => ({
  ConfigManager: vi.fn().mockImplementation(() => ({
    getEmbeddingsConfig: vi.fn().mockReturnValue({ provider: 'ollama', model: 'nomic-embed-text', dimensions: 768 }),
  })),
}));

vi.mock('../../core/connectivity/LLMRouter.js', () => ({
  LLMRouter: vi.fn().mockImplementation(() => ({})),
}));

vi.mock('../../core/memory/ContentChunker.js', () => ({
  chunkFile: vi.fn().mockReturnValue([{ id: '1', content: 'chunk', content_type: 'summaries', token_count: 50 }]),
  scanPlanningFiles: vi.fn().mockResolvedValue(['/test/.planning/STATE.md']),
  scanSourceFiles: vi.fn().mockResolvedValue(['/test/src/index.ts']),
  classifyFile: vi.fn().mockReturnValue('summaries'),
}));

vi.mock('../../core/mapper/ContentHasher.js', () => ({
  ContentHasher: vi.fn().mockImplementation(() => ({
    hashSync: vi.fn().mockReturnValue('hash123'),
  })),
}));

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    existsSync: vi.fn().mockReturnValue(true),
    readFileSync: vi.fn().mockReturnValue('# Test\nContent'),
  };
});

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { Command } from 'commander';
import memory from './memory.js';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('sn memory CLI', () => {
  let program: Command;

  beforeEach(() => {
    vi.clearAllMocks();
    program = new Command();
    program.exitOverride();
    memory(program);
  });

  describe('index subcommand', () => {
    it('registers the index subcommand', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      expect(memCmd).toBeDefined();
      const indexCmd = memCmd!.commands.find(c => c.name() === 'index');
      expect(indexCmd).toBeDefined();
    });

    it('has --full option', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const indexCmd = memCmd!.commands.find(c => c.name() === 'index');
      const opts = indexCmd!.options.map(o => o.long);
      expect(opts).toContain('--full');
    });

    it('has --reindex option', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const indexCmd = memCmd!.commands.find(c => c.name() === 'index');
      const opts = indexCmd!.options.map(o => o.long);
      expect(opts).toContain('--reindex');
    });

    it('has --dry-run option', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const indexCmd = memCmd!.commands.find(c => c.name() === 'index');
      const opts = indexCmd!.options.map(o => o.long);
      expect(opts).toContain('--dry-run');
    });

    it('has description', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const indexCmd = memCmd!.commands.find(c => c.name() === 'index');
      expect(indexCmd!.description()).toContain('Index');
    });
  });

  describe('context subcommand', () => {
    it('registers the context subcommand', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const contextCmd = memCmd!.commands.find(c => c.name() === 'context');
      expect(contextCmd).toBeDefined();
    });

    it('has --phase option', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const contextCmd = memCmd!.commands.find(c => c.name() === 'context');
      const opts = contextCmd!.options.map(o => o.long);
      expect(opts).toContain('--phase');
    });

    it('has --json option', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const contextCmd = memCmd!.commands.find(c => c.name() === 'context');
      const opts = contextCmd!.options.map(o => o.long);
      expect(opts).toContain('--json');
    });

    it('has --top option', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const contextCmd = memCmd!.commands.find(c => c.name() === 'context');
      const opts = contextCmd!.options.map(o => o.long);
      expect(opts).toContain('--top');
    });

    it('has --budget option', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const contextCmd = memCmd!.commands.find(c => c.name() === 'context');
      const opts = contextCmd!.options.map(o => o.long);
      expect(opts).toContain('--budget');
    });

    it('has --types option', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const contextCmd = memCmd!.commands.find(c => c.name() === 'context');
      const opts = contextCmd!.options.map(o => o.long);
      expect(opts).toContain('--types');
    });

    it('has --all option', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const contextCmd = memCmd!.commands.find(c => c.name() === 'context');
      const opts = contextCmd!.options.map(o => o.long);
      expect(opts).toContain('--all');
    });

    it('has description mentioning context retrieval', () => {
      const memCmd = program.commands.find(c => c.name() === 'memory');
      const contextCmd = memCmd!.commands.find(c => c.name() === 'context');
      expect(contextCmd!.description()).toContain('context');
    });
  });
});
