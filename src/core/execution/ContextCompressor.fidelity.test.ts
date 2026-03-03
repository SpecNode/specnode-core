/**
 * ContextCompressor.fidelity.test.ts — Fidelity audit tests for fallback summary.
 */

import { describe, it, expect, vi } from 'vitest';
import { ContextCompressor } from './ContextCompressor.js';
import type { NodeResult } from './NodeExecutor.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { StateManager } from '../StateManager.js';
import type { VectorStore } from '../memory/VectorStore.js';

function buildFailingMocks() {
  return {
    llmRouter: {
      executeObject: vi.fn().mockRejectedValue(new Error('LLM down')),
      embed: vi.fn().mockRejectedValue(new Error('embed down')),
    } as unknown as LLMRouter,
    stateManager: { insertWaveSummary: vi.fn() } as unknown as StateManager,
    vectorStore: { upsert: vi.fn(), isAvailable: vi.fn().mockReturnValue(false) } as unknown as VectorStore,
  };
}

describe('ContextCompressor fidelity', () => {
  it('fallback preserves explicit error string and command list', async () => {
    const { llmRouter, stateManager, vectorStore } = buildFailingMocks();
    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });

    const results: NodeResult[] = [
      {
        nodeId: 'n1',
        status: 'FAILED',
        durationMs: 120,
        error: "TypeError: Cannot read properties of undefined (reading 'phaseId') at VectorStore.ts:104",
      },
    ];

    const cr = await cc.summarize('p1', 0, results, new Map([['n1', { name: 'run-fidelity-test', command: 'npx vitest run src/core/execution/ContextCompressor.fidelity.test.ts' }]]));
    expect(cr.usedFallback).toBe(true);
    expect(cr.summary.errors[0]).toContain('phaseId');
    expect(cr.summary.commands_run).toContain('npx vitest run src/core/execution/ContextCompressor.fidelity.test.ts');
  });

  it('preserves obscure error string (ENOSPC) in fallback summary', async () => {
    const { llmRouter, stateManager, vectorStore } = buildFailingMocks();
    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });

    const results: NodeResult[] = [
      { nodeId: 'n1', status: 'FAILED', durationMs: 100, error: 'ENOSPC: no space left on device /dev/sda1' },
    ];

    const cr = await cc.summarize('p1', 0, results, new Map([['n1', { name: 'build-app' }]]));
    expect(cr.usedFallback).toBe(true);
    expect(cr.summary.errors[0]).toContain('ENOSPC');
  });

  it('preserves TypeScript compiler error with line numbers', async () => {
    const { llmRouter, stateManager, vectorStore } = buildFailingMocks();
    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });

    const tsError = "src/auth.ts(42,5): error TS2322: Type 'string' is not assignable to type 'number'.";
    const results: NodeResult[] = [
      { nodeId: 'n1', status: 'FAILED', durationMs: 200, error: tsError },
    ];

    const cr = await cc.summarize('p1', 0, results, new Map([['n1', { name: 'tsc --noEmit' }]]));
    expect(cr.summary.errors[0]).toContain('TS2322');
    expect(cr.summary.errors[0]).toContain('42,5');
  });

  it('captures multiple errors from different nodes', async () => {
    const { llmRouter, stateManager, vectorStore } = buildFailingMocks();
    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });

    const results: NodeResult[] = [
      { nodeId: 'n1', status: 'FAILED', durationMs: 100, error: 'Error A' },
      { nodeId: 'n2', status: 'FAILED', durationMs: 200, error: 'Error B' },
      { nodeId: 'n3', status: 'SUCCESS', durationMs: 50 },
    ];

    const cr = await cc.summarize('p1', 0, results, new Map([['n1', { name: 'a' }], ['n2', { name: 'b' }], ['n3', { name: 'c' }]]));
    expect(cr.summary.errors).toHaveLength(2);
    expect(cr.summary.errors[0]).toContain('Error A');
    expect(cr.summary.errors[1]).toContain('Error B');
  });

  it('extracts file paths from node names containing / or .', async () => {
    const { llmRouter, stateManager, vectorStore } = buildFailingMocks();
    const cc = new ContextCompressor({ llmRouter, stateManager, vectorStore });

    const results: NodeResult[] = [
      { nodeId: 'n1', status: 'SUCCESS', durationMs: 100 },
      { nodeId: 'n2', status: 'SUCCESS', durationMs: 200 },
      { nodeId: 'n3', status: 'SUCCESS', durationMs: 50 },
    ];

    const names = new Map([
      ['n1', { name: 'src/core/auth.ts' }],
      ['n2', { name: 'Write unit tests' }],
      ['n3', { name: 'config.json' }],
    ]);

    const cr = await cc.summarize('p1', 0, results, names);
    expect(cr.summary.files_changed).toContain('src/core/auth.ts');
    expect(cr.summary.files_changed).toContain('config.json');
    expect(cr.summary.files_changed).not.toContain('Write unit tests');
  });
});
