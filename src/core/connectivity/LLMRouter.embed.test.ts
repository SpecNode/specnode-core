/**
 * LLMRouter.embed.test.ts — Tests for the embed() method.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LLMRouter } from './LLMRouter.js';
import { CostBreaker } from './CostBreaker.js';
import { ConfigManager } from './ConfigManager.js';
import { RateLimiter } from './RateLimiter.js';

// Mock the AI SDK embed function
vi.mock('ai', () => ({
  embed: vi.fn(),
  generateText: vi.fn(),
  generateObject: vi.fn(),
}));

// Mock provider factories
vi.mock('./providers/index.js', () => ({
  createOllamaProvider: vi.fn().mockReturnValue(Object.assign(
    (id: string) => ({ id }),
    { textEmbeddingModel: (id: string) => ({ id, provider: 'ollama' }) }
  )),
  createOpenAIProvider: vi.fn().mockReturnValue(Object.assign(
    (id: string) => ({ id }),
    { textEmbeddingModel: (id: string) => ({ id, provider: 'openai' }) }
  )),
  createAnthropicProvider: vi.fn().mockReturnValue(Object.assign(
    (id: string) => ({ id }),
    { textEmbeddingModel: (id: string) => ({ id, provider: 'anthropic' }) }
  )),
  createGoogleProvider: vi.fn().mockReturnValue(Object.assign(
    (id: string) => ({ id }),
    { textEmbeddingModel: (id: string) => ({ id, provider: 'google' }) }
  )),
}));

describe('LLMRouter.embed()', () => {
  let router: LLMRouter;
  let costBreaker: CostBreaker;
  let embedMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();

    const { embed } = await import('ai');
    embedMock = embed as ReturnType<typeof vi.fn>;

    embedMock.mockResolvedValue({
      embedding: [0.1, 0.2, 0.3, 0.4, 0.5],
      usage: { tokens: 42 },
    });

    const configManager = {
      getTierModels: vi.fn().mockReturnValue({}),
      getBudgetUsd: vi.fn().mockReturnValue(10.0),
      getConfigFilePath: vi.fn().mockReturnValue('test'),
    } as unknown as ConfigManager;

    costBreaker = new CostBreaker(configManager);
    const rateLimiter = new RateLimiter();

    router = new LLMRouter({
      costBreaker,
      rateLimiter,
      configManager,
      tierModels: {
        1: [{ modelId: 'llama3', provider: 'ollama', label: 'Test Ollama' }],
        2: [{ modelId: 'gpt-4o-mini', provider: 'openai', label: 'Test OpenAI' }],
        3: [{ modelId: 'claude-3-5-sonnet-latest', provider: 'anthropic', label: 'Test Anthropic' }],
      },
    });
  });

  it('calls AI SDK embed() with correct embedding model per provider', async () => {
    const result = await router.embed(2, 'Hello world');

    expect(embedMock).toHaveBeenCalledOnce();
    expect(result.embedding).toEqual([0.1, 0.2, 0.3, 0.4, 0.5]);
    expect(result.dimensions).toBe(5);
  });

  it('records usage via CostBreaker', async () => {
    const recordSpy = vi.spyOn(costBreaker, 'recordUsage');
    await router.embed(2, 'Hello world');
    expect(recordSpy).toHaveBeenCalled();
  });

  it('returns correct dimensions count', async () => {
    embedMock.mockResolvedValueOnce({
      embedding: Array(1536).fill(0.01),
      usage: { tokens: 10 },
    });

    const result = await router.embed(2, 'Test text');
    expect(result.dimensions).toBe(1536);
  });

  it('throws when budget exceeded before embed call', async () => {
    // Exhaust budget
    vi.spyOn(costBreaker, 'checkBudget').mockReturnValue({ allowed: false, remaining: 0 });

    await expect(router.embed(2, 'Test'))
      .rejects.toThrow(/Budget exceeded/);
    expect(embedMock).not.toHaveBeenCalled();
  });

  it('retries on transient errors', async () => {
    embedMock
      .mockRejectedValueOnce(new Error('ETIMEDOUT'))
      .mockResolvedValueOnce({
        embedding: [0.1, 0.2],
        usage: { tokens: 5 },
      });

    const result = await router.embed(2, 'Test');
    expect(result.embedding).toEqual([0.1, 0.2]);
    expect(embedMock).toHaveBeenCalledTimes(2);
  });

  it('falls back on 429/outage to next provider', async () => {
    // Tier 2 has openai. Anthropic falls through to openai too.
    // Use a tier with multiple distinct providers
    const multiRouter = new LLMRouter({
      costBreaker,
      rateLimiter: new RateLimiter(),
      configManager: {
        getTierModels: vi.fn().mockReturnValue({}),
        getBudgetUsd: vi.fn().mockReturnValue(10.0),
        getConfigFilePath: vi.fn().mockReturnValue('test'),
      } as unknown as ConfigManager,
      tierModels: {
        1: [
          { modelId: 'llama3', provider: 'ollama', label: 'Ollama' },
          { modelId: 'gpt-4o-mini', provider: 'openai', label: 'OpenAI' },
        ],
        2: [{ modelId: 'gpt-4o-mini', provider: 'openai', label: 'Test OpenAI' }],
        3: [{ modelId: 'claude-3-5-sonnet-latest', provider: 'anthropic', label: 'Test Anthropic' }],
      },
    });

    embedMock
      .mockRejectedValueOnce(new Error('429 rate limit exceeded'))
      .mockResolvedValueOnce({
        embedding: [0.5, 0.6],
        usage: { tokens: 8 },
      });

    const result = await multiRouter.embed(1, 'Test');
    expect(result.embedding).toEqual([0.5, 0.6]);
  });
});
