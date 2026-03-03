import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SubagentManager, type SubagentExecutor } from './SubagentManager.js';
import type { SubagentConfig, DelegationPlan } from './types.js';

vi.mock('crypto', () => ({
  randomUUID: vi.fn(() => `uuid-${Math.random().toString(36).slice(2, 8)}`),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConfig(overrides: Partial<SubagentConfig> = {}): SubagentConfig {
  return {
    name: 'test-agent',
    model: 'gpt-4o-mini',
    provider: 'openai',
    systemPrompt: 'You are a helper.',
    taskPrompt: 'Do something.',
    ...overrides,
  };
}

function successExecutor(output = 'success'): SubagentExecutor {
  return async () => ({ output, tokenUsage: { input: 10, output: 5 } });
}

function failExecutor(message = 'boom'): SubagentExecutor {
  return async () => { throw new Error(message); };
}

function delayedExecutor(ms: number, output = 'delayed'): SubagentExecutor {
  return async (_config, signal) => {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    });
    return { output };
  };
}

// ---------------------------------------------------------------------------
// runOne
// ---------------------------------------------------------------------------

describe('SubagentManager — runOne', () => {
  it('executes a single agent successfully', async () => {
    const manager = new SubagentManager(successExecutor('hello'));
    const result = await manager.runOne(makeConfig({ id: 'agent-1' }));
    expect(result.status).toBe('completed');
    expect(result.output).toBe('hello');
    expect(result.id).toBe('agent-1');
    expect(result.tokenUsage).toEqual({ input: 10, output: 5 });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('captures failure with error message', async () => {
    const manager = new SubagentManager(failExecutor('connection refused'));
    const result = await manager.runOne(makeConfig());
    expect(result.status).toBe('failed');
    expect(result.error).toBe('connection refused');
    expect(result.output).toBe('');
  });

  it('times out and reports cancellation', async () => {
    const manager = new SubagentManager(delayedExecutor(5000));
    const result = await manager.runOne(makeConfig({ timeoutMs: 50 }));
    expect(result.status).toBe('cancelled');
    expect(result.error).toContain('Timed out');
    expect(result.cancelled).toBe(true);
  });

  it('emits agent:started and agent:completed events', async () => {
    const manager = new SubagentManager(successExecutor());
    const started = vi.fn();
    const completed = vi.fn();
    manager.on('agent:started', started);
    manager.on('agent:completed', completed);

    await manager.runOne(makeConfig({ id: 'ev-1', name: 'event-test' }));
    expect(started).toHaveBeenCalledWith(expect.objectContaining({ id: 'ev-1', name: 'event-test' }));
    expect(completed).toHaveBeenCalledWith(expect.objectContaining({ id: 'ev-1', status: 'completed' }));
  });

  it('emits agent:failed on error', async () => {
    const manager = new SubagentManager(failExecutor());
    const failed = vi.fn();
    manager.on('agent:failed', failed);
    await manager.runOne(makeConfig());
    expect(failed).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });

  it('records result in history', async () => {
    const manager = new SubagentManager(successExecutor());
    expect(manager.getHistory()).toHaveLength(0);
    await manager.runOne(makeConfig());
    expect(manager.getHistory()).toHaveLength(1);
  });

  it('cancels when parent signal is aborted', async () => {
    const controller = new AbortController();
    const manager = new SubagentManager(delayedExecutor(5000));

    setTimeout(() => controller.abort(), 20);
    const result = await manager.runOne(makeConfig(), controller.signal);
    expect(result.status).toBe('cancelled');
    expect(result.error).toContain('Cancelled by parent');
  });
});

// ---------------------------------------------------------------------------
// delegate — parallel
// ---------------------------------------------------------------------------

describe('SubagentManager — parallel strategy', () => {
  it('runs all agents concurrently', async () => {
    let concurrency = 0;
    let maxConcurrency = 0;
    const executor: SubagentExecutor = async () => {
      concurrency++;
      maxConcurrency = Math.max(maxConcurrency, concurrency);
      await new Promise((r) => setTimeout(r, 20));
      concurrency--;
      return { output: 'done' };
    };

    const manager = new SubagentManager(executor);
    const plan: DelegationPlan = {
      strategy: 'parallel',
      agents: [makeConfig({ name: 'a1' }), makeConfig({ name: 'a2' }), makeConfig({ name: 'a3' })],
    };
    const result = await manager.delegate(plan);
    expect(result.results).toHaveLength(3);
    expect(result.successCount).toBe(3);
    expect(maxConcurrency).toBe(3);
  });

  it('reports mixed success/failure', async () => {
    let callCount = 0;
    const executor: SubagentExecutor = async () => {
      callCount++;
      if (callCount === 2) throw new Error('Agent 2 failed');
      return { output: 'ok' };
    };

    const manager = new SubagentManager(executor);
    const plan: DelegationPlan = {
      strategy: 'parallel',
      agents: [makeConfig({ name: 'a1' }), makeConfig({ name: 'a2' }), makeConfig({ name: 'a3' })],
    };
    const result = await manager.delegate(plan);
    expect(result.successCount).toBe(2);
    expect(result.failureCount).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// delegate — sequential
// ---------------------------------------------------------------------------

describe('SubagentManager — sequential strategy', () => {
  it('runs agents one by one in order', async () => {
    const order: string[] = [];
    const executor: SubagentExecutor = async (config) => {
      order.push(config.name);
      return { output: config.name };
    };

    const manager = new SubagentManager(executor);
    const plan: DelegationPlan = {
      strategy: 'sequential',
      agents: [makeConfig({ name: 'first' }), makeConfig({ name: 'second' }), makeConfig({ name: 'third' })],
    };
    const result = await manager.delegate(plan);
    expect(order).toEqual(['first', 'second', 'third']);
    expect(result.successCount).toBe(3);
  });

  it('continues after failures', async () => {
    let callCount = 0;
    const executor: SubagentExecutor = async () => {
      callCount++;
      if (callCount === 1) throw new Error('first failed');
      return { output: 'ok' };
    };

    const manager = new SubagentManager(executor);
    const plan: DelegationPlan = {
      strategy: 'sequential',
      agents: [makeConfig({ name: 'a1' }), makeConfig({ name: 'a2' })],
    };
    const result = await manager.delegate(plan);
    expect(result.results).toHaveLength(2);
    expect(result.failureCount).toBe(1);
    expect(result.successCount).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// delegate — race
// ---------------------------------------------------------------------------

describe('SubagentManager — race strategy', () => {
  it('first completion wins, others cancelled', async () => {
    const executor: SubagentExecutor = async (config, signal) => {
      const delay = config.name === 'fast' ? 10 : 5000;
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, delay);
        signal.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
      });
      return { output: `${config.name}-output` };
    };

    const manager = new SubagentManager(executor);
    const plan: DelegationPlan = {
      strategy: 'race',
      agents: [makeConfig({ name: 'fast' }), makeConfig({ name: 'slow' })],
    };
    const result = await manager.delegate(plan);
    expect(result.winner).toBeDefined();
    expect(result.winner!.name).toBe('fast');
    expect(result.winner!.status).toBe('completed');
  });

  it('returns winner in delegation result', async () => {
    const manager = new SubagentManager(successExecutor('winner'));
    const plan: DelegationPlan = {
      strategy: 'race',
      agents: [makeConfig({ name: 'only' })],
    };
    const result = await manager.delegate(plan);
    expect(result.winner?.output).toBe('winner');
  });
});

// ---------------------------------------------------------------------------
// delegate — fallback
// ---------------------------------------------------------------------------

describe('SubagentManager — fallback strategy', () => {
  it('stops on first success', async () => {
    const order: string[] = [];
    let callCount = 0;
    const executor: SubagentExecutor = async (config) => {
      order.push(config.name);
      callCount++;
      if (callCount === 1) throw new Error('first failed');
      return { output: 'fallback-success' };
    };

    const manager = new SubagentManager(executor);
    const plan: DelegationPlan = {
      strategy: 'fallback',
      agents: [makeConfig({ name: 'primary' }), makeConfig({ name: 'backup' }), makeConfig({ name: 'never-reached' })],
      stopOnFirstSuccess: true,
    };
    const result = await manager.delegate(plan);
    expect(order).toEqual(['primary', 'backup']);
    expect(result.winner?.name).toBe('backup');
    expect(result.successCount).toBe(1);
    expect(result.failureCount).toBe(1);
  });

  it('tries all when all fail', async () => {
    const manager = new SubagentManager(failExecutor('all-fail'));
    const plan: DelegationPlan = {
      strategy: 'fallback',
      agents: [makeConfig({ name: 'a' }), makeConfig({ name: 'b' })],
    };
    const result = await manager.delegate(plan);
    expect(result.results).toHaveLength(2);
    expect(result.successCount).toBe(0);
    expect(result.winner).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// History management
// ---------------------------------------------------------------------------

describe('SubagentManager — history', () => {
  it('accumulates run history', async () => {
    const manager = new SubagentManager(successExecutor());
    await manager.runOne(makeConfig({ name: 'h1' }));
    await manager.runOne(makeConfig({ name: 'h2' }));
    expect(manager.getHistory()).toHaveLength(2);
  });

  it('clearHistory empties the log', async () => {
    const manager = new SubagentManager(successExecutor());
    await manager.runOne(makeConfig());
    manager.clearHistory();
    expect(manager.getHistory()).toHaveLength(0);
  });

  it('respects maxHistory limit', async () => {
    const manager = new SubagentManager(successExecutor(), { maxHistory: 2 });
    await manager.runOne(makeConfig({ name: 'a' }));
    await manager.runOne(makeConfig({ name: 'b' }));
    await manager.runOne(makeConfig({ name: 'c' }));
    expect(manager.getHistory()).toHaveLength(2);
    expect(manager.getHistory()[0].name).toBe('b');
    expect(manager.getHistory()[1].name).toBe('c');
  });

  it('tracks totalDurationMs in delegation result', async () => {
    const manager = new SubagentManager(successExecutor());
    const plan: DelegationPlan = {
      strategy: 'parallel',
      agents: [makeConfig()],
    };
    const result = await manager.delegate(plan);
    expect(result.totalDurationMs).toBeGreaterThanOrEqual(0);
  });
});
