/**
 * ContextCompressor.test.ts — Unit tests for post-wave context compression.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContextCompressor, WaveSummarySchema } from './ContextCompressor.js';
import type { NodeResult } from './NodeExecutor.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { StateManager } from '../StateManager.js';
import type { VectorStore } from '../memory/VectorStore.js';

function buildMocks() {
  const llmRouter = {
    executeObject: vi.fn().mockResolvedValue({
      object: {
        summary: 'Wave completed successfully with all tests passing.',
        files_changed: ['src/auth.ts'],
        decisions: ['Used JWT'],
        errors: [],
        commands_run: ['npm test'],
      },
      model: 'llama3',
      provider: 'ollama',
      latencyMs: 200,
      usage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 },
    }),
    embed: vi.fn().mockResolvedValue({
      embedding: [0.1, 0.2, 0.3],
      dimensions: 3,
      model: 'text-embedding-3-small',
      provider: 'openai',
      latencyMs: 50,
      usage: { tokens: 20 },
    }),
  } as unknown as LLMRouter;

  const stateManager = {
    insertWaveSummary: vi.fn(),
  } as unknown as StateManager;

  const vectorStore = {
    upsert: vi.fn().mockResolvedValue(undefined),
    isAvailable: vi.fn().mockReturnValue(true),
  } as unknown as VectorStore;

  return { llmRouter, stateManager, vectorStore };
}

function makeResults(): NodeResult[] {
  return [
    { nodeId: 'node-01', status: 'SUCCESS', durationMs: 500 },
    { nodeId: 'node-02', status: 'SUCCESS', durationMs: 300 },
  ];
}

function makeDagInfo(): Map<string, { name: string; command?: string; abstract?: string }> {
  return new Map([
    ['node-01', { name: 'Write tests for auth' }],
    ['node-02', { name: 'src/auth/service.ts' }],
  ]);
}

describe('ContextCompressor', () => {
  let llmRouter: ReturnType<typeof buildMocks>['llmRouter'];
  let stateManager: ReturnType<typeof buildMocks>['stateManager'];
  let vectorStore: ReturnType<typeof buildMocks>['vectorStore'];

  beforeEach(() => {
    vi.clearAllMocks();
    const mocks = buildMocks();
    llmRouter = mocks.llmRouter;
    stateManager = mocks.stateManager;
    vectorStore = mocks.vectorStore;
  });

  it('summarize() calls executeObject with WaveSummarySchema', async () => {
    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    await cc.summarize('phase-01', 0, makeResults(), makeDagInfo());

    expect(llmRouter.executeObject).toHaveBeenCalledOnce();
    const callArgs = (llmRouter.executeObject as any).mock.calls[0];
    expect(callArgs[0]).toBe(1); // tier
    expect(callArgs[2]).toBe(WaveSummarySchema); // schema
    expect(callArgs[3]).toMatchObject({
      temperature: 0.1,
      maxOutputTokens: 400,
    });
  });

  it('SQLite write happens on LLM success', async () => {
    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    await cc.summarize('phase-01', 0, makeResults(), makeDagInfo());

    expect(stateManager.insertWaveSummary).toHaveBeenCalledOnce();
    const entry = (stateManager.insertWaveSummary as any).mock.calls[0][0];
    expect(entry.phaseId).toBe('phase-01');
    expect(entry.waveIndex).toBe(0);
    expect(entry.summaryText).toBe('Wave completed successfully with all tests passing.');
  });

  it('SQLite write happens on LLM failure (fallback)', async () => {
    (llmRouter.executeObject as any).mockRejectedValueOnce(new Error('LLM unavailable'));

    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    const result = await cc.summarize('phase-01', 0, makeResults(), makeDagInfo());

    expect(result.usedFallback).toBe(true);
    expect(stateManager.insertWaveSummary).toHaveBeenCalledOnce();
    const entry = (stateManager.insertWaveSummary as any).mock.calls[0][0];
    expect(entry.summaryText).toContain('Wave 0');
    expect(entry.summaryText).toContain('2 completed');
  });

  it('_fallbackSummary() preserves error strings from NodeResult.error', async () => {
    (llmRouter.executeObject as any).mockRejectedValueOnce(new Error('fail'));

    const results: NodeResult[] = [
      { nodeId: 'n1', status: 'SUCCESS', durationMs: 100 },
      { nodeId: 'n2', status: 'FAILED', durationMs: 200, error: 'ENOSPC: no space left on device' },
    ];

    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    const result = await cc.summarize('phase-01', 0, results, new Map([['n1', { name: 'task1' }], ['n2', { name: 'task2' }]]));

    expect(result.usedFallback).toBe(true);
    expect(result.summary.errors).toHaveLength(1);
    expect(result.summary.errors[0]).toContain('ENOSPC');
  });

  it('_fallbackSummary() extracts commands_run and decisions from dagNodeInfo map', async () => {
    (llmRouter.executeObject as any).mockRejectedValueOnce(new Error('fallback'));

    const results: NodeResult[] = [
      { nodeId: 'n1', status: 'SUCCESS', durationMs: 100 },
      {
        nodeId: 'n2',
        status: 'FAILED',
        durationMs: 220,
        error: "TypeError: Cannot read properties of undefined (reading 'phaseId') at VectorStore.ts:104",
      },
    ];

    const dagNodeInfo = new Map([
      ['n1', { name: 'task-1', command: 'npx vitest run src/core/execution/ContextCompressor.test.ts', abstract: 'Keep summaries under 400-token target while preserving error strings.' }],
      ['n2', { name: 'task-2', command: 'npx tsc --noEmit' }],
    ]);

    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    const result = await cc.summarize('phase-11', 1, results, dagNodeInfo);

    expect(result.usedFallback).toBe(true);
    expect(result.summary.commands_run).toContain('npx vitest run src/core/execution/ContextCompressor.test.ts');
    expect(result.summary.commands_run).toContain('npx tsc --noEmit');
    expect(result.summary.decisions[0]).toContain('400-token target');
    expect(result.summary.errors[0]).toContain('phaseId');
  });

  it('VectorStore.upsert() failure is non-fatal (SQLite row still written)', async () => {
    (vectorStore.upsert as any).mockRejectedValueOnce(new Error('LanceDB crash'));

    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    const result = await cc.summarize('phase-01', 0, makeResults(), makeDagInfo());

    // Should not throw
    expect(result.summaryId).toBeTruthy();
    expect(stateManager.insertWaveSummary).toHaveBeenCalledOnce();
  });

  it('CompressionResult.usedFallback=true when LLM failed', async () => {
    (llmRouter.executeObject as any).mockRejectedValueOnce(new Error('timeout'));

    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    const result = await cc.summarize('phase-01', 0, makeResults(), makeDagInfo());

    expect(result.usedFallback).toBe(true);
  });

  it('CompressionResult.usedFallback=false when LLM succeeded', async () => {
    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    const result = await cc.summarize('phase-01', 0, makeResults(), makeDagInfo());

    expect(result.usedFallback).toBe(false);
  });

  it('returns token counts from LLM response', async () => {
    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });
    const result = await cc.summarize('phase-01', 0, makeResults(), makeDagInfo());

    expect(result.inputTokens).toBe(100);
    expect(result.outputTokens).toBe(50);
  });
});
