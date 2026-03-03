import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Debugger } from './Debugger.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { BudgetTracker } from './BudgetTracker.js';
import type { DebugContext } from './Debugger.js';

function mockRouter(text: string): LLMRouter {
  return {
    execute: vi.fn(async () => ({
      text, model: 'gpt-4o-mini', provider: 'openai', latencyMs: 100,
      usage: { promptTokens: 100, completionTokens: 50, totalTokens: 150 },
    })),
  } as unknown as LLMRouter;
}

function mockBudget(): BudgetTracker {
  return { addUsage: vi.fn() } as unknown as BudgetTracker;
}

function makeContext(overrides: Partial<DebugContext> = {}): DebugContext {
  return {
    nodeId: 'node-01', taskDescription: 'Fix the bug', filePath: 'src/foo.ts',
    sourceCode: 'const x = 1;', validationCommand: 'npx tsc --noEmit',
    stderr: 'Error: type mismatch', stdout: '', previousAttempts: [],
    ...overrides,
  };
}

beforeEach(() => { vi.clearAllMocks(); });

describe('Debugger', () => {
  it('calls LLM with repair prompt and returns fix', async () => {
    const code = 'const x: number = 1;';
    const router = mockRouter(`${code}\n{"explanation":"fixed type","confidence":"high"}`);
    const dbg = new Debugger(router);
    const result = await dbg.generateFix(makeContext());
    expect(result.fixedCode).toBe(code);
    expect(result.explanation).toBe('fixed type');
    expect(result.confidence).toBe('high');
  });

  it('includes previous attempts in prompt', async () => {
    const router = mockRouter('fixed\n{"explanation":"fix","confidence":"medium"}');
    const dbg = new Debugger(router);
    await dbg.generateFix(makeContext({
      previousAttempts: [{ code: 'bad', error: 'err', fixApplied: 'tried', timestamp: Date.now() }],
    }));
    const callArgs = (router.execute as any).mock.calls[0];
    expect(callArgs[1]).toContain('Previously Attempted');
  });

  it('tracks budget when budgetTracker provided', async () => {
    const bt = mockBudget();
    const router = mockRouter('code\n{"explanation":"fix","confidence":"low"}');
    const dbg = new Debugger(router, bt, 'run-1');
    await dbg.generateFix(makeContext());
    expect(bt.addUsage).toHaveBeenCalled();
  });

  it('falls back on no JSON metadata', async () => {
    const router = mockRouter('just plain code here');
    const dbg = new Debugger(router);
    const result = await dbg.generateFix(makeContext());
    expect(result.fixedCode).toBe('just plain code here');
    expect(result.confidence).toBe('low');
  });

  it('strips code fences from response', async () => {
    const router = mockRouter('```typescript\nconst x = 1;\n```\n{"explanation":"fix","confidence":"high"}');
    const dbg = new Debugger(router);
    const result = await dbg.generateFix(makeContext());
    expect(result.fixedCode).toBe('const x = 1;');
  });

  it('includes abstract in prompt when provided', async () => {
    const router = mockRouter('fix\n{"explanation":"f","confidence":"low"}');
    const dbg = new Debugger(router);
    await dbg.generateFix(makeContext({ abstract: 'Technical rationale here' }));
    const prompt = (router.execute as any).mock.calls[0][1];
    expect(prompt).toContain('Technical rationale here');
  });
});
