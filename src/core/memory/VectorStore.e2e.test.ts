/**
 * VectorStore.e2e.test.ts - End-to-end fallback tests.
 */

import { describe, it, expect, vi } from 'vitest';
import { VectorStore } from './VectorStore.js';
import type { StateManager } from '../StateManager.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';

// Mock LanceDB import to always fail for fallback-path e2e tests.
vi.mock('@lancedb/lancedb', () => {
  throw new Error('LanceDB not available');
});

function buildMocks(summaries: any[] = []) {
  const stateManager = {
    getMapperState: vi.fn().mockReturnValue(null),
    setMapperState: vi.fn(),
    getWaveSummaries: vi.fn().mockReturnValue(summaries),
    getWaveSummaryCount: vi.fn().mockReturnValue(summaries.length),
    insertWaveSummary: vi.fn(),
  } as unknown as StateManager;

  const llmRouter = {
    embed: vi.fn().mockResolvedValue({
      embedding: [0.1, 0.2, 0.3],
      dimensions: 3,
      model: 'text-embedding-3-small',
      provider: 'openai',
      latencyMs: 50,
      usage: { tokens: 20 },
    }),
  } as unknown as LLMRouter;

  return { stateManager, llmRouter };
}

describe('VectorStore E2E fallback', () => {
  it('lancedb unavailable returns sqlite results without throw', async () => {
    const { stateManager, llmRouter } = buildMocks([
      {
        id: 's1',
        phase_id: 'p1',
        wave_index: 0,
        summary_text: 'Auth system built',
        files_changed: null,
        decisions: null,
        errors: null,
        commands_run: null,
        created_at: '2026-02-26T00:00:00Z',
      },
    ]);

    const vs = new VectorStore({ vectorDir: '/tmp/test', stateManager, llmRouter });
    await vs.initialize();
    expect(vs.isAvailable()).toBe(false);

    await expect(vs.query([0.1], 5)).resolves.toHaveLength(1);
    const results = await vs.query([0.1], 5);
    expect(results[0].text).toBe('Auth system built');
    expect(results[0].fallback).toBe(true);
  });

  it('lancedb unavailable allows upsert without throw', async () => {
    const { stateManager, llmRouter } = buildMocks([]);

    const vs = new VectorStore({ vectorDir: '/tmp/test', stateManager, llmRouter });
    await vs.initialize();

    await expect(
      vs.upsert({
        id: 'x1',
        vector: [0.1, 0.2],
        text: 'summary',
        phaseId: 'p1',
        waveIndex: 0,
        createdAt: '2026-02-26T00:00:00Z',
      })
    ).resolves.toBeUndefined();
  });

  it('initialize logs LanceDB unavailable warning to stderr', async () => {
    const { stateManager, llmRouter } = buildMocks([]);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    const vs = new VectorStore({ vectorDir: '/tmp/test', stateManager, llmRouter });
    await vs.initialize();

    expect(stderrSpy).toHaveBeenCalled();
    const lines = stderrSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(lines).toContain('LanceDB unavailable');

    stderrSpy.mockRestore();
  });

  it('compression writes to SQLite even when embedding fails', async () => {
    const { stateManager, llmRouter } = buildMocks();

    const { ContextCompressor } = await import('../execution/ContextCompressor.js');

    const vectorStore = new VectorStore({ vectorDir: '/tmp/test', stateManager, llmRouter });
    await vectorStore.initialize();

    (llmRouter as any).executeObject = vi.fn().mockResolvedValue({
      object: {
        summary: 'Wave done',
        files_changed: [],
        decisions: [],
        errors: [],
        commands_run: [],
      },
      usage: { promptTokens: 10, completionTokens: 5 },
    });
    (llmRouter as any).embed = vi.fn().mockRejectedValue(new Error('embed crash'));

    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    const result = await cc.summarize(
      'p1',
      0,
      [{ nodeId: 'n1', status: 'SUCCESS' as const, durationMs: 100 }],
      new Map([['n1', { name: 'test' }]])
    );

    expect(result.summaryId).toBeTruthy();
    expect(stateManager.insertWaveSummary).toHaveBeenCalledOnce();
  });
});
