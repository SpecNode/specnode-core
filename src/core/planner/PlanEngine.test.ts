/**
 * PlanEngine.test.ts — Tests for Context XML injection and UnderspecifiedContextError enforcement.
 *
 * Uses constructor injection to mock all dependencies and capture the systemPrompt
 * argument passed to llmRouter.execute() for XML injection assertions.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PlanEngine } from './PlanEngine.js';
import { UnderspecifiedContextError } from './ContextParser.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { MapperEngine } from '../mapper/MapperEngine.js';
import type { StateManager } from '../StateManager.js';
import type { MemoryManager } from '../memory/MemoryManager.js';
import type { VectorStore } from '../memory/VectorStore.js';

// ---------------------------------------------------------------------------
// Mock dependencies
// ---------------------------------------------------------------------------

vi.mock('../../cli/commands/init.js', () => ({
  ensureEslintConfig: vi.fn(),
}));

/**
 * Minimal valid CONTEXT.md content for testing — all sections have >= 10 words.
 */
const VALID_CONTEXT = `## Why
The system currently lacks access control, exposing all user data publicly without any restriction.

## How
Implement JWT-based authentication using RS256 signing with proper middleware validation for every request.

## To-Dos
- [ ] Create AuthService with login, logout, and refresh methods
- [ ] Add JWT middleware to all protected routes in the API
- [ ] Write integration tests for the complete authentication flow
- [ ] Update API documentation to reflect the new auth requirements
`;

/**
 * A minimal valid plan node JSON array for the mock LLM response.
 */
const MOCK_PLAN_JSON = JSON.stringify([
  {
    id: 'test-01',
    title: 'Write AuthService tests',
    description: 'Write unit tests for AuthService',
    node_type: 'test',
    command: 'npm run test',
    depends_on: [],
    abstract: 'No AuthService tests exist -> create vitest suite covering login, logout, refresh methods',
  },
  {
    id: 'impl-01',
    title: 'Implement AuthService',
    description: 'Implement the AuthService module',
    node_type: 'implementation',
    command: 'tsc --noEmit',
    depends_on: ['test-01'],
    abstract: 'AuthService missing -> implement login/logout/refresh using JWT RS256 signing strategy',
  },
]);

function buildMocks() {
  let capturedSystemPrompt = '';

  const llmRouter = {
    execute: vi.fn().mockImplementation(
      (_tier: number, _prompt: string, opts: { systemPrompt?: string }) => {
        capturedSystemPrompt = opts?.systemPrompt ?? '';
        return Promise.resolve({ text: MOCK_PLAN_JSON });
      }
    ),
  } as unknown as LLMRouter;

  const mapperEngine = {
    getMap: vi.fn().mockReturnValue('(mock repomap)'),
  } as unknown as MapperEngine;

  const stateManager = {
    getDb: vi.fn().mockReturnValue({
      transaction: vi.fn().mockReturnValue(() => undefined),
      prepare: vi.fn().mockReturnValue({ run: vi.fn() }),
    }),
    ensurePhaseExists: vi.fn(),
  } as unknown as StateManager;

  const memoryManager = {
    getActiveADRs: vi.fn().mockReturnValue([]),
  } as unknown as MemoryManager;

  return { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt: () => capturedSystemPrompt };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('PlanEngine', () => {
  describe('generate() — context validation', () => {
    it('throws UnderspecifiedContextError when contextContent is undefined', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await expect(engine.generate('Add login', 'phase-01', undefined)).rejects.toBeInstanceOf(
        UnderspecifiedContextError
      );
    });

    it('throws UnderspecifiedContextError when contextContent is an empty string', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await expect(engine.generate('Add login', 'phase-01', '')).rejects.toBeInstanceOf(
        UnderspecifiedContextError
      );
    });

    it('does NOT call llmRouter.execute when contextContent is undefined', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      try {
        await engine.generate('Add login', 'phase-01', undefined);
      } catch {
        // Expected
      }

      expect(llmRouter.execute).not.toHaveBeenCalled();
    });

    it('does NOT call llmRouter.execute when contextContent is empty string', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      try {
        await engine.generate('Add login', 'phase-01', '');
      } catch {
        // Expected
      }

      expect(llmRouter.execute).not.toHaveBeenCalled();
    });
  });

  describe('generate() — XML prompt injection', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('injects <why> XML tag into the system prompt', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).toContain('<why>');
      expect(systemPrompt).toContain('</why>');
    });

    it('injects <how> XML tag into the system prompt', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).toContain('<how>');
      expect(systemPrompt).toContain('</how>');
    });

    it('injects <todos> XML tag into the system prompt', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).toContain('<todos>');
      expect(systemPrompt).toContain('</todos>');
    });

    it('injects context content values into the XML tags in the system prompt', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).toContain('access control');
      expect(systemPrompt).toContain('JWT-based authentication');
      expect(systemPrompt).toContain('AuthService');
    });

    it('replaces {{CONTEXT}} placeholder — does NOT leave it in the final system prompt', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).not.toContain('{{CONTEXT}}');
    });

    it('preserves ARCHITECTURAL CONSTRAINTS section after the XML block', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).toContain('ARCHITECTURAL CONSTRAINTS');
    });

    it('injects extra sections as custom XML tags', async () => {
      const contextWithExtra = VALID_CONTEXT + `\n## Design Notes\nThis is an extra section with enough words to be meaningful in the context document.\n`;

      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await engine.generate('Add login', 'phase-01', contextWithExtra);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).toContain('<design_notes>');
      expect(systemPrompt).toContain('</design_notes>');
    });
  });

  describe('generate() — historical context (Phase 11)', () => {
    function buildVectorStore(results: Array<{ id: string; text: string; phaseId: string; waveIndex: number; score: number; createdAt: string }>) {
      return {
        query: vi.fn().mockResolvedValue(results),
        isAvailable: vi.fn().mockReturnValue(true),
        initialize: vi.fn().mockResolvedValue(undefined),
      } as unknown as VectorStore;
    }

    it('{{HISTORICAL_CONTEXT}} replaced when VectorStore returns results', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();

      // Add embed mock
      (llmRouter as any).embed = vi.fn().mockResolvedValue({
        embedding: [0.1, 0.2, 0.3],
        dimensions: 3,
        model: 'text-embedding-3-small',
        provider: 'openai',
        latencyMs: 50,
      });

      const vectorStore = buildVectorStore([
        {
          id: 'sum-1',
          text: 'Previous wave completed auth system.',
          phaseId: 'phase-01',
          waveIndex: 0,
          score: 0.9,
          createdAt: new Date().toISOString(),
        },
      ]);

      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager, undefined, vectorStore);
      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).toContain('HISTORICAL CONTEXT');
      expect(systemPrompt).toContain('<wave_summary');
      expect(systemPrompt).toContain('auth system');
      expect(systemPrompt).not.toContain('{{HISTORICAL_CONTEXT}}');
    });

    it('{{HISTORICAL_CONTEXT}} replaced with empty string when VectorStore undefined', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager);

      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).not.toContain('{{HISTORICAL_CONTEXT}}');
      expect(systemPrompt).not.toContain('HISTORICAL CONTEXT');
    });

    it('{{HISTORICAL_CONTEXT}} replaced with empty string when VectorStore returns empty', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();

      (llmRouter as any).embed = vi.fn().mockResolvedValue({
        embedding: [0.1],
        dimensions: 1,
        model: 'test',
        provider: 'openai',
        latencyMs: 10,
      });

      const vectorStore = buildVectorStore([]);
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager, undefined, vectorStore);

      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).not.toContain('{{HISTORICAL_CONTEXT}}');
      expect(systemPrompt).not.toContain('HISTORICAL CONTEXT');
    });

    it('historical context returns empty when vector results empty', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();

      (llmRouter as any).embed = vi.fn().mockResolvedValue({
        embedding: [0.1],
        dimensions: 1,
        model: 'test',
        provider: 'openai',
        latencyMs: 10,
      });

      const vectorStore = buildVectorStore([]);
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager, undefined, vectorStore);

      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).not.toContain('HISTORICAL CONTEXT');
      expect(systemPrompt).not.toContain('<wave_summary');
    });

    it('historical context returns empty when vector store unavailable', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();

      (llmRouter as any).embed = vi.fn().mockResolvedValue({
        embedding: [0.1],
        dimensions: 1,
        model: 'test',
        provider: 'openai',
        latencyMs: 10,
      });

      const vectorStore = {
        query: vi.fn().mockRejectedValue(new Error('VectorStore unavailable')),
        isAvailable: vi.fn().mockReturnValue(false),
        initialize: vi.fn().mockResolvedValue(undefined),
      } as unknown as VectorStore;

      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager, undefined, vectorStore);
      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      expect(systemPrompt).not.toContain('HISTORICAL CONTEXT');
      expect(systemPrompt).not.toContain('<wave_summary');
    });

    it('historical context injects top 5 summaries only', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();

      (llmRouter as any).embed = vi.fn().mockResolvedValue({
        embedding: [0.1, 0.2, 0.3],
        dimensions: 3,
        model: 'text-embedding-3-small',
        provider: 'openai',
        latencyMs: 50,
      });

      const now = Date.now();
      const vectorStore = buildVectorStore(
        Array.from({ length: 10 }, (_, i) => ({
          id: `sum-${i + 1}`,
          text: `Summary ${i + 1}`,
          phaseId: 'phase-01',
          waveIndex: i,
          score: 0.95 - i * 0.01,
          createdAt: new Date(now - i * 1000 * 60 * 60).toISOString(),
        }))
      );

      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager, undefined, vectorStore);
      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      const matches = systemPrompt.match(/<wave_summary index=\"/g) ?? [];
      expect(matches).toHaveLength(5);
      expect(systemPrompt).toContain('Summary 1');
      expect(systemPrompt).not.toContain('Summary 10');
    });

    it('plan generation succeeds when embedding call fails', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager } = buildMocks();

      (llmRouter as any).embed = vi.fn().mockRejectedValue(new Error('embedding failed'));

      const vectorStore = buildVectorStore([]);
      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager, undefined, vectorStore);

      // Should not throw
      const result = await engine.generate('Add login', 'phase-01', VALID_CONTEXT);
      expect(result.nodes).toBeDefined();
    });

    it('temporal decay: newer result preferred when scores within 0.02', async () => {
      const { llmRouter, mapperEngine, stateManager, memoryManager, getCapturedSystemPrompt } = buildMocks();

      (llmRouter as any).embed = vi.fn().mockResolvedValue({
        embedding: [0.1, 0.2],
        dimensions: 2,
        model: 'test',
        provider: 'openai',
        latencyMs: 10,
      });

      const now = new Date();
      const recent = new Date(now.getTime() - 1000 * 60 * 60); // 1 hour ago
      const older = new Date(now.getTime() - 1000 * 60 * 60 * 24 * 10); // 10 days ago

      const vectorStore = buildVectorStore([
        {
          id: 'old-1', text: 'Old summary from 10 days ago',
          phaseId: 'p1', waveIndex: 0, score: 0.85,
          createdAt: older.toISOString(),
        },
        {
          id: 'new-1', text: 'Recent summary from 1 hour ago',
          phaseId: 'p1', waveIndex: 1, score: 0.84,
          createdAt: recent.toISOString(),
        },
      ]);

      const engine = new PlanEngine(llmRouter, mapperEngine, stateManager, memoryManager, undefined, vectorStore);
      await engine.generate('Add login', 'phase-01', VALID_CONTEXT);

      const systemPrompt = getCapturedSystemPrompt();
      // The newer result should appear first (index="1") due to tiebreak
      const firstSummaryMatch = systemPrompt.match(/<wave_summary index="1"[^>]*>(.*?)<\/wave_summary>/);
      expect(firstSummaryMatch).toBeTruthy();
      expect(firstSummaryMatch![1]).toContain('Recent summary');
    });
  });
});
