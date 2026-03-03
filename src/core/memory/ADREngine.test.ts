import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ADREngine } from './ADREngine.js';
import type { MemoryManager } from './MemoryManager.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { PlanNodeSchema } from '../planner/schema.js';

function mockMM(overrides: Partial<MemoryManager> = {}): MemoryManager {
  return {
    getActiveADRs: vi.fn(() => []),
    createADR: vi.fn(async () => 'new-id'),
    supersedeADR: vi.fn(),
    search: vi.fn(() => []),
    ...overrides,
  } as unknown as MemoryManager;
}

function mockRouter(text = '{"propose":false}'): LLMRouter {
  return {
    execute: vi.fn(async () => ({ text, model: 'gpt-4o-mini', provider: 'openai', latencyMs: 100 })),
  } as unknown as LLMRouter;
}

function node(id: string, title: string, command = 'echo ok', desc?: string): PlanNodeSchema {
  return { id, title, description: desc, node_type: 'implementation', command, depends_on: [] };
}

beforeEach(() => { vi.clearAllMocks(); });

describe('ADREngine', () => {
  describe('propose', () => {
    it('returns empty on no significant nodes', async () => {
      const engine = new ADREngine(mockMM(), mockRouter());
      const result = await engine.propose([node('n1', 'Simple task')]);
      expect(result).toEqual([]);
    });

    it('detects keyword-significant nodes (schema)', async () => {
      const router = mockRouter('{"propose":true,"title":"DB ADR","content":"## Context\\nSchema change"}');
      const engine = new ADREngine(mockMM(), router);
      const result = await engine.propose([node('n1', 'Add database schema migration')]);
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('DB ADR');
    });

    it('detects dep keywords', async () => {
      const router = mockRouter('{"propose":true,"title":"Dep","content":"content"}');
      const engine = new ADREngine(mockMM(), router);
      const result = await engine.propose([node('n1', 'Install deps', 'npm install zod')]);
      expect(result).toHaveLength(1);
    });

    it('detects state keywords', async () => {
      const router = mockRouter('{"propose":true,"title":"State","content":"c"}');
      const engine = new ADREngine(mockMM(), router);
      const result = await engine.propose([node('n1', 'Add redis cache store')]);
      expect(result).toHaveLength(1);
    });

    it('detects api keywords', async () => {
      const router = mockRouter('{"propose":true,"title":"API","content":"c"}');
      const engine = new ADREngine(mockMM(), router);
      const result = await engine.propose([node('n1', 'Create REST endpoint')]);
      expect(result).toHaveLength(1);
    });

    it('parses conflict from LLM response', async () => {
      const router = mockRouter(JSON.stringify({
        propose: true, title: 'T', content: 'C',
        conflict: { adrId: 'old', adrTitle: 'Old ADR', reason: 'conflicts' },
      }));
      const engine = new ADREngine(mockMM(), router);
      const result = await engine.propose([node('n1', 'Add database table')]);
      expect(result[0].conflict).toBeDefined();
      expect(result[0].conflict!.adrId).toBe('old');
    });

    it('handles LLM failure gracefully', async () => {
      const router = { execute: vi.fn(async () => { throw new Error('LLM down'); }) } as unknown as LLMRouter;
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const engine = new ADREngine(mockMM(), router);
      const result = await engine.propose([node('n1', 'Schema migration')]);
      expect(result).toEqual([]);
      spy.mockRestore();
    });

    it('returns null proposal when propose=false', async () => {
      const router = mockRouter('{"propose":false}');
      const engine = new ADREngine(mockMM(), router);
      const result = await engine.propose([node('n1', 'Database migration')]);
      expect(result).toEqual([]);
    });
  });

  describe('supersede', () => {
    it('creates new ADR and marks old as superseded', async () => {
      const mm = mockMM();
      const engine = new ADREngine(mm, mockRouter());
      const newId = await engine.supersede('old-id', { title: 'New', content: 'Content' });
      expect(newId).toBe('new-id');
      expect(mm.createADR).toHaveBeenCalledWith('New', 'Content');
      expect(mm.supersedeADR).toHaveBeenCalledWith('old-id', 'new-id');
    });
  });
});
