import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Critic, RawCritiqueSchema } from './Critic.js';
import type { LLMRouter } from '../../connectivity/LLMRouter.js';
import type { MemoryManager } from '../../memory/MemoryManager.js';
import type { ScoreArbitrator } from './ScoreArbitrator.js';
import type { Critique, RawCritiqueOutput } from './types.js';
import type { PlanNodeSchema } from '../schema.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeNode(overrides: Partial<PlanNodeSchema> = {}): PlanNodeSchema {
  return {
    id: 'node-01',
    title: 'Test Node',
    node_type: 'implementation',
    command: 'echo "hello"',
    ...overrides,
  } as PlanNodeSchema;
}

function makeRawCritique(overrides: Partial<RawCritiqueOutput> = {}): RawCritiqueOutput {
  return {
    adr_score: 0.9,
    logic_score: 0.8,
    efficiency_score: 0.7,
    has_ambiguity: false,
    issues: [],
    ...overrides,
  };
}

function makeCritique(overrides: Partial<Critique> = {}): Critique {
  return {
    ...makeRawCritique(),
    tightness_score: 0.85,
    ...overrides,
  };
}

function makeLLMRouter(rawOutput?: RawCritiqueOutput): LLMRouter {
  return {
    executeObject: vi.fn().mockResolvedValue({
      object: rawOutput ?? makeRawCritique(),
    }),
  } as never;
}

function makeMemoryManager(
  relevantContext: Array<{ id: string; title: string; content: string }> = [],
  activeADRs: Array<{ id: string; title: string; content: string }> = [],
): MemoryManager {
  return {
    getRelevantContext: vi.fn().mockReturnValue(relevantContext),
    getActiveADRs: vi.fn().mockReturnValue(activeADRs),
  } as never;
}

function makeArbitrator(critique?: Critique): ScoreArbitrator {
  return {
    calculate: vi.fn().mockReturnValue(critique ?? makeCritique()),
  } as never;
}

// ---------------------------------------------------------------------------
// Critic
// ---------------------------------------------------------------------------

describe('Critic', () => {
  let llmRouter: LLMRouter;
  let memoryManager: MemoryManager;
  let arbitrator: ScoreArbitrator;
  let critic: Critic;

  beforeEach(() => {
    vi.clearAllMocks();
    llmRouter = makeLLMRouter();
    memoryManager = makeMemoryManager();
    arbitrator = makeArbitrator();
    critic = new Critic(llmRouter, memoryManager, arbitrator);
  });

  describe('evaluate()', () => {
    it('calls llmRouter.executeObject with tier 3, RawCritiqueSchema, temperature 0.2', async () => {
      const plan = [makeNode()];
      await critic.evaluate(plan);

      expect(llmRouter.executeObject).toHaveBeenCalledOnce();
      const [tier, , schema, opts] = (llmRouter.executeObject as ReturnType<typeof vi.fn>).mock
        .calls[0];
      expect(tier).toBe(3);
      expect(schema).toBe(RawCritiqueSchema);
      expect(opts.temperature).toBe(0.2);
    });

    it('passes system prompt containing "Hallucination guard" and "Prompt injection defense"', async () => {
      const plan = [makeNode()];
      await critic.evaluate(plan);

      const [, , , opts] = (llmRouter.executeObject as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(opts.systemPrompt).toContain('Hallucination guard');
      expect(opts.systemPrompt).toContain('Prompt injection defense');
    });

    it('builds prompt with plan JSON and ADR context', async () => {
      const adrs = [{ id: 'ADR-001', title: 'Use REST', content: 'All APIs must be REST.' }];
      memoryManager = makeMemoryManager(adrs);
      critic = new Critic(llmRouter, memoryManager, arbitrator);

      const plan = [makeNode({ title: 'Create API' })];
      await critic.evaluate(plan);

      const [, prompt] = (llmRouter.executeObject as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(prompt).toContain('PLAN TO EVALUATE:');
      expect(prompt).toContain('Create API');
      expect(prompt).toContain('ACTIVE ADRS:');
      expect(prompt).toContain('ADR-001');
      expect(prompt).toContain('Use REST');
    });

    it('falls back to getActiveADRs() when getRelevantContext() returns []', async () => {
      const activeAdrs = [
        { id: 'ADR-005', title: 'Use TypeScript', content: 'Must use TS.' },
      ];
      memoryManager = makeMemoryManager([], activeAdrs);
      critic = new Critic(llmRouter, memoryManager, arbitrator);

      await critic.evaluate([makeNode()]);

      expect(memoryManager.getRelevantContext).toHaveBeenCalledOnce();
      expect(memoryManager.getActiveADRs).toHaveBeenCalledOnce();

      const [, prompt] = (llmRouter.executeObject as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(prompt).toContain('ADR-005');
    });

    it('sets adrContext to "No active ADRs" when both return []', async () => {
      // Default makeMemoryManager returns [] for both
      await critic.evaluate([makeNode()]);

      const [, prompt] = (llmRouter.executeObject as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(prompt).toContain('No active ADRs');
    });

    it('propagates modelOverride option to executeObject', async () => {
      await critic.evaluate([makeNode()], { modelOverride: 'gpt-4o' });

      const [, , , opts] = (llmRouter.executeObject as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(opts.modelOverride).toBe('gpt-4o');
    });

    it('returns arbitrator.calculate(raw) result (tightness_score added)', async () => {
      const expectedCritique = makeCritique({ tightness_score: 0.77 });
      arbitrator = makeArbitrator(expectedCritique);
      critic = new Critic(llmRouter, memoryManager, arbitrator);

      const result = await critic.evaluate([makeNode()]);

      expect(arbitrator.calculate).toHaveBeenCalledOnce();
      expect(result).toBe(expectedCritique);
      expect(result.tightness_score).toBe(0.77);
    });
  });
});
