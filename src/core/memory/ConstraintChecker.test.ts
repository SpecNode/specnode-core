import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConstraintChecker } from './ConstraintChecker.js';
import type { MemoryManager } from './MemoryManager.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { ADR } from '../StateManager.js';
import type { PlanNodeSchema } from '../planner/schema.js';

function makeADR(id = 'adr-1', title = 'Test ADR'): ADR {
  return { id, title, content: 'Decision content here', status: 'active', superseded_by: null, created_at: '', updated_at: '' };
}

function node(id: string, title: string, desc?: string): PlanNodeSchema {
  return { id, title, description: desc, node_type: 'implementation', command: 'echo ok', depends_on: [] };
}

function mockMM(adrs: ADR[] = [], searchResults: ADR[] = []): MemoryManager {
  return {
    getActiveADRs: vi.fn(() => adrs),
    search: vi.fn(() => searchResults),
  } as unknown as MemoryManager;
}

function mockRouter(response: string): LLMRouter {
  return {
    execute: vi.fn(async () => ({ text: response, model: 'm', provider: 'openai', latencyMs: 50 })),
  } as unknown as LLMRouter;
}

beforeEach(() => { vi.clearAllMocks(); });

describe('ConstraintChecker', () => {
  it('passed=true when no ADRs', async () => {
    const cc = new ConstraintChecker(mockMM(), mockRouter(''));
    const result = await cc.check([node('n1', 'Task')]);
    expect(result.passed).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it('passed=true when no FTS matches', async () => {
    const adrs = [makeADR()];
    // search returns empty — no relevant matches
    const cc = new ConstraintChecker(mockMM(adrs, []), mockRouter(''));
    const result = await cc.check([node('n1', 'Task')]);
    expect(result.passed).toBe(true);
  });

  it('calls LLM per relevant ADR', async () => {
    const adr = makeADR();
    const router = mockRouter('{"contradicts":false,"reason":"ok","severity":"warning"}');
    const cc = new ConstraintChecker(mockMM([adr], [adr]), router);
    await cc.check([node('n1', 'Something relevant')]);
    expect(router.execute).toHaveBeenCalled();
  });

  it('blocking contradiction → violation', async () => {
    const adr = makeADR();
    const router = mockRouter('{"contradicts":true,"reason":"violates pattern","severity":"blocking"}');
    const cc = new ConstraintChecker(mockMM([adr], [adr]), router);
    const result = await cc.check([node('n1', 'Break something')]);
    expect(result.passed).toBe(false);
    expect(result.violations).toHaveLength(1);
    expect(result.violations[0].severity).toBe('blocking');
  });

  it('warning contradiction → warning only, passed=true', async () => {
    const adr = makeADR();
    const router = mockRouter('{"contradicts":true,"reason":"minor concern","severity":"warning"}');
    const cc = new ConstraintChecker(mockMM([adr], [adr]), router);
    const result = await cc.check([node('n1', 'Adjacent work')]);
    expect(result.passed).toBe(true);
    expect(result.warnings).toHaveLength(1);
  });

  it('passed=false only on blocking violations', async () => {
    const adr = makeADR();
    const router = mockRouter('{"contradicts":true,"reason":"bad","severity":"blocking"}');
    const cc = new ConstraintChecker(mockMM([adr], [adr]), router);
    const result = await cc.check([node('n1', 'Break it')]);
    expect(result.passed).toBe(false);
  });

  it('unparseable LLM response → no contradiction', async () => {
    const adr = makeADR();
    const router = mockRouter('this is not json at all');
    const cc = new ConstraintChecker(mockMM([adr], [adr]), router);
    const result = await cc.check([node('n1', 'Hmm')]);
    expect(result.passed).toBe(true);
  });

  it('LLM call failure → continues without crashing', async () => {
    const adr = makeADR();
    const router = { execute: vi.fn(async () => { throw new Error('timeout'); }) } as unknown as LLMRouter;
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const cc = new ConstraintChecker(mockMM([adr], [adr]), router);
    const result = await cc.check([node('n1', 'Task')]);
    expect(result.passed).toBe(true);
    spy.mockRestore();
  });

  it('caps results at 5 ADRs', async () => {
    const adrs = Array.from({ length: 10 }, (_, i) => makeADR(`adr-${i}`, `ADR ${i}`));
    const router = mockRouter('{"contradicts":false,"reason":"ok","severity":"warning"}');
    const cc = new ConstraintChecker(mockMM(adrs, adrs), router);
    await cc.check([node('n1', 'Something')]);
    // Should not call LLM more than 5 times per node
    expect((router.execute as any).mock.calls.length).toBeLessThanOrEqual(5);
  });
});
