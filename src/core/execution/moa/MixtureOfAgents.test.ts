import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MixtureOfAgents } from './MixtureOfAgents.js';
import type { SubagentExecutor } from '../subagent/SubagentManager.js';
import type { SubagentConfig } from '../subagent/types.js';
import type { MoAConfig, MoAProposal } from './types.js';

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

function makeAgent(overrides: Partial<SubagentConfig> = {}): SubagentConfig {
  return {
    name: 'proposer',
    model: 'test-model',
    provider: 'test-provider',
    systemPrompt: 'You are a test agent.',
    taskPrompt: 'Answer the question.',
    ...overrides,
  };
}

function echoExecutor(): SubagentExecutor {
  return async (config) => ({
    output: `response from ${config.name}`,
    tokenUsage: { input: 10, output: 5 },
  });
}

function customOutputExecutor(outputs: Map<string, string>): SubagentExecutor {
  return async (config) => ({
    output: outputs.get(config.name) ?? `default from ${config.name}`,
    tokenUsage: { input: 10, output: 5 },
  });
}

function failingExecutor(failNames: Set<string>): SubagentExecutor {
  return async (config) => {
    if (failNames.has(config.name)) throw new Error(`${config.name} failed`);
    return { output: `response from ${config.name}`, tokenUsage: { input: 10, output: 5 } };
  };
}

function delayedExecutor(delayMs: number): SubagentExecutor {
  return async (_config, signal) => {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      }, { once: true });
    });
    return { output: 'delayed', tokenUsage: { input: 10, output: 5 } };
  };
}

function capturePromptExecutor(): { executor: SubagentExecutor; prompts: string[] } {
  const prompts: string[] = [];
  const executor: SubagentExecutor = async (config) => {
    prompts.push(config.taskPrompt);
    return { output: `synthesis of ${config.name}`, tokenUsage: { input: 20, output: 10 } };
  };
  return { executor, prompts };
}

// ---------------------------------------------------------------------------
// Single-layer MoA (proposers only)
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — single layer', () => {
  it('runs proposer agents in parallel and returns best output', async () => {
    const outputs = new Map([
      ['agent-a', 'short'],
      ['agent-b', 'a longer and more thorough response'],
      ['agent-c', 'medium response here'],
    ]);
    const moa = new MixtureOfAgents(customOutputExecutor(outputs));

    const config: MoAConfig = {
      layers: [{
        name: 'proposers',
        agents: [
          makeAgent({ name: 'agent-a' }),
          makeAgent({ name: 'agent-b' }),
          makeAgent({ name: 'agent-c' }),
        ],
      }],
    };

    const result = await moa.run(config);
    expect(result.status).toBe('completed');
    expect(result.layerResults).toHaveLength(1);
    expect(result.layerResults[0].proposals).toHaveLength(3);
    expect(result.finalOutput).toBe('a longer and more thorough response');
    expect(result.totalProposals).toBe(3);
  });

  it('returns single proposal output when only one agent', async () => {
    const moa = new MixtureOfAgents(echoExecutor());

    const config: MoAConfig = {
      layers: [{
        name: 'solo',
        agents: [makeAgent({ name: 'only-one' })],
      }],
    };

    const result = await moa.run(config);
    expect(result.status).toBe('completed');
    expect(result.finalOutput).toBe('response from only-one');
    expect(result.totalProposals).toBe(1);
  });

  it('returns empty string when all proposals are empty', async () => {
    const executor: SubagentExecutor = async () => ({ output: '', tokenUsage: { input: 5, output: 0 } });
    const moa = new MixtureOfAgents(executor);

    const config: MoAConfig = {
      layers: [{
        name: 'empty',
        agents: [makeAgent({ name: 'a' }), makeAgent({ name: 'b' })],
      }],
    };

    const result = await moa.run(config);
    expect(result.status).toBe('completed');
    expect(result.finalOutput).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Multi-layer MoA (proposers → aggregator)
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — multi-layer', () => {
  it('injects proposals from layer 0 into layer 1 agents', async () => {
    const { executor, prompts } = capturePromptExecutor();

    // Override layer 0 to return specific outputs
    let callCount = 0;
    const layeredExecutor: SubagentExecutor = async (config, signal) => {
      callCount++;
      if (callCount <= 2) {
        // Layer 0 proposers
        return { output: `proposal ${callCount}`, tokenUsage: { input: 10, output: 5 } };
      }
      // Layer 1 aggregator
      return executor(config, signal);
    };

    const moa = new MixtureOfAgents(layeredExecutor);

    const config: MoAConfig = {
      layers: [
        {
          name: 'proposers',
          agents: [makeAgent({ name: 'prop-1' }), makeAgent({ name: 'prop-2' })],
        },
        {
          name: 'aggregator',
          agents: [makeAgent({ name: 'synth' })],
        },
      ],
    };

    const result = await moa.run(config);
    expect(result.status).toBe('completed');
    expect(result.layerResults).toHaveLength(2);
    expect(result.totalProposals).toBe(3); // 2 proposers + 1 aggregator

    // Verify proposals were injected into aggregator prompt
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('Proposal 1 (prop-1)');
    expect(prompts[0]).toContain('proposal 1');
    expect(prompts[0]).toContain('Proposal 2 (prop-2)');
    expect(prompts[0]).toContain('proposal 2');
  });

  it('supports custom synthesis prompt template', async () => {
    const { executor, prompts } = capturePromptExecutor();

    let callCount = 0;
    const layeredExecutor: SubagentExecutor = async (config, signal) => {
      callCount++;
      if (callCount <= 2) return { output: `answer ${callCount}`, tokenUsage: { input: 10, output: 5 } };
      return executor(config, signal);
    };

    const moa = new MixtureOfAgents(layeredExecutor);

    const config: MoAConfig = {
      synthesisPrompt: 'Custom template: {{proposals}} — synthesize now.',
      layers: [
        { name: 'proposers', agents: [makeAgent({ name: 'a' }), makeAgent({ name: 'b' })] },
        { name: 'aggregator', agents: [makeAgent({ name: 'synth' })] },
      ],
    };

    await moa.run(config);
    expect(prompts[0]).toMatch(/^Custom template:.*--- Proposal 1.*--- Proposal 2.*— synthesize now\.$/s);
  });

  it('three-layer pipeline: proposers → refiner → final', async () => {
    let callCount = 0;
    const executor: SubagentExecutor = async (config) => {
      callCount++;
      return {
        output: `layer-output-${callCount} from ${config.name}`,
        tokenUsage: { input: 10, output: 5 },
      };
    };

    const moa = new MixtureOfAgents(executor);

    const config: MoAConfig = {
      layers: [
        { name: 'proposers', agents: [makeAgent({ name: 'p1' }), makeAgent({ name: 'p2' }), makeAgent({ name: 'p3' })] },
        { name: 'refiners', agents: [makeAgent({ name: 'r1' }), makeAgent({ name: 'r2' })] },
        { name: 'final', agents: [makeAgent({ name: 'f1' })] },
      ],
    };

    const result = await moa.run(config);
    expect(result.status).toBe('completed');
    expect(result.layerResults).toHaveLength(3);
    expect(result.totalProposals).toBe(6); // 3 + 2 + 1
    expect(result.layerResults[0].proposals).toHaveLength(3);
    expect(result.layerResults[1].proposals).toHaveLength(2);
    expect(result.layerResults[2].proposals).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Aggregation strategies
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — voting strategy', () => {
  it('uses custom voter function', async () => {
    const outputs = new Map([
      ['a', 'option A'],
      ['b', 'option B is better'],
      ['c', 'option C'],
    ]);
    const moa = new MixtureOfAgents(customOutputExecutor(outputs));

    const config: MoAConfig = {
      layers: [{
        name: 'voters',
        agents: [makeAgent({ name: 'a' }), makeAgent({ name: 'b' }), makeAgent({ name: 'c' })],
        aggregation: 'voting',
        voter: (proposals: MoAProposal[]) => {
          // Always vote for proposal index 1
          return 1;
        },
      }],
    };

    const result = await moa.run(config);
    expect(result.finalOutput).toBe('option B is better');
  });

  it('default voting selects median-length proposal', async () => {
    const outputs = new Map([
      ['short', 'hi'],
      ['medium', 'hello there friend'],
      ['long', 'this is a very long and detailed response with extra content'],
    ]);
    const moa = new MixtureOfAgents(customOutputExecutor(outputs));

    const config: MoAConfig = {
      layers: [{
        name: 'voters',
        agents: [makeAgent({ name: 'short' }), makeAgent({ name: 'medium' }), makeAgent({ name: 'long' })],
        aggregation: 'voting',
      }],
    };

    const result = await moa.run(config);
    // Median of [2, 18, 59] sorted = [2, 18, 59], index 1 = 18 chars = "hello there friend"
    expect(result.finalOutput).toBe('hello there friend');
  });

  it('voter clamps out-of-bounds index', async () => {
    const outputs = new Map([['a', 'first'], ['b', 'second']]);
    const moa = new MixtureOfAgents(customOutputExecutor(outputs));

    const config: MoAConfig = {
      layers: [{
        name: 'voters',
        agents: [makeAgent({ name: 'a' }), makeAgent({ name: 'b' })],
        aggregation: 'voting',
        voter: () => 999, // out of bounds
      }],
    };

    const result = await moa.run(config);
    expect(result.finalOutput).toBe('second'); // clamped to last index
  });
});

describe('MixtureOfAgents — ranked strategy', () => {
  it('uses custom scorer function', async () => {
    const outputs = new Map([
      ['a', 'low quality'],
      ['b', 'highest quality answer'],
      ['c', 'mid quality'],
    ]);
    const moa = new MixtureOfAgents(customOutputExecutor(outputs));

    const config: MoAConfig = {
      layers: [{
        name: 'ranked',
        agents: [makeAgent({ name: 'a' }), makeAgent({ name: 'b' }), makeAgent({ name: 'c' })],
        aggregation: 'ranked',
        scorer: (p: MoAProposal) => {
          if (p.agentName === 'b') return 100;
          if (p.agentName === 'c') return 50;
          return 10;
        },
      }],
    };

    const result = await moa.run(config);
    expect(result.finalOutput).toBe('highest quality answer');
    // Scores should be written back to proposals
    const proposals = result.layerResults[0].proposals;
    expect(proposals.find((p) => p.agentName === 'b')?.score).toBe(100);
    expect(proposals.find((p) => p.agentName === 'c')?.score).toBe(50);
    expect(proposals.find((p) => p.agentName === 'a')?.score).toBe(10);
  });

  it('default ranking picks longest output', async () => {
    const outputs = new Map([
      ['short', 'hi'],
      ['long', 'this is the longest response by far and should win the ranking'],
    ]);
    const moa = new MixtureOfAgents(customOutputExecutor(outputs));

    const config: MoAConfig = {
      layers: [{
        name: 'ranked',
        agents: [makeAgent({ name: 'short' }), makeAgent({ name: 'long' })],
        aggregation: 'ranked',
      }],
    };

    const result = await moa.run(config);
    expect(result.finalOutput).toBe('this is the longest response by far and should win the ranking');
  });

  it('async scorer is awaited', async () => {
    const outputs = new Map([['a', 'first'], ['b', 'second']]);
    const moa = new MixtureOfAgents(customOutputExecutor(outputs));

    const config: MoAConfig = {
      layers: [{
        name: 'async-ranked',
        agents: [makeAgent({ name: 'a' }), makeAgent({ name: 'b' })],
        aggregation: 'ranked',
        scorer: async (p: MoAProposal) => {
          await new Promise((r) => setTimeout(r, 5));
          return p.agentName === 'a' ? 99 : 1;
        },
      }],
    };

    const result = await moa.run(config);
    expect(result.finalOutput).toBe('first');
  });
});

// ---------------------------------------------------------------------------
// Token usage tracking
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — token tracking', () => {
  it('accumulates token usage across all layers', async () => {
    const moa = new MixtureOfAgents(echoExecutor());

    const config: MoAConfig = {
      layers: [
        { name: 'layer0', agents: [makeAgent({ name: 'a' }), makeAgent({ name: 'b' })] },
        { name: 'layer1', agents: [makeAgent({ name: 'c' })] },
      ],
    };

    const result = await moa.run(config);
    // 3 agents × { input: 10, output: 5 }
    expect(result.totalTokenUsage).toEqual({ input: 30, output: 15 });
  });
});

// ---------------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — error handling', () => {
  it('fails with zero layers', async () => {
    const moa = new MixtureOfAgents(echoExecutor());

    const config: MoAConfig = { layers: [] };
    const result = await moa.run(config);
    expect(result.status).toBe('failed');
    expect(result.error).toBe('MoA config must have at least one layer');
  });

  it('handles agent failures gracefully (empty output)', async () => {
    const moa = new MixtureOfAgents(failingExecutor(new Set(['bad-agent'])));

    const config: MoAConfig = {
      layers: [{
        name: 'mixed',
        agents: [makeAgent({ name: 'good-agent' }), makeAgent({ name: 'bad-agent' })],
      }],
    };

    const result = await moa.run(config);
    expect(result.status).toBe('completed');
    // Failed agent produces empty output, good agent wins
    expect(result.finalOutput).toBe('response from good-agent');
    expect(result.totalProposals).toBe(2);
  });

  it('returns empty output when all agents fail', async () => {
    const moa = new MixtureOfAgents(failingExecutor(new Set(['a', 'b'])));

    const config: MoAConfig = {
      layers: [{ name: 'all-fail', agents: [makeAgent({ name: 'a' }), makeAgent({ name: 'b' })] }],
    };

    const result = await moa.run(config);
    expect(result.status).toBe('completed');
    expect(result.finalOutput).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Timeout & cancellation
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — timeout', () => {
  it('cancels run when total timeout exceeded', async () => {
    const moa = new MixtureOfAgents(delayedExecutor(5000));

    const config: MoAConfig = {
      timeoutMs: 50,
      layers: [{
        name: 'slow',
        agents: [makeAgent({ name: 'slow-agent' })],
      }],
    };

    const result = await moa.run(config);
    expect(result.status).toBe('cancelled');
    expect(result.error).toContain('timed out');
  });
});

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — events', () => {
  it('emits moa:started and moa:completed', async () => {
    const moa = new MixtureOfAgents(echoExecutor());
    const started = vi.fn();
    const completed = vi.fn();
    moa.on('moa:started', started);
    moa.on('moa:completed', completed);

    await moa.run({
      id: 'run-1',
      layers: [{ name: 'l0', agents: [makeAgent()] }],
    });

    expect(started).toHaveBeenCalledWith(expect.objectContaining({ id: 'run-1', layers: 1 }));
    expect(completed).toHaveBeenCalledWith(expect.objectContaining({ id: 'run-1' }));
  });

  it('emits layer:started and layer:completed per layer', async () => {
    const moa = new MixtureOfAgents(echoExecutor());
    const layerStarted = vi.fn();
    const layerCompleted = vi.fn();
    moa.on('layer:started', layerStarted);
    moa.on('layer:completed', layerCompleted);

    await moa.run({
      layers: [
        { name: 'proposers', agents: [makeAgent({ name: 'p1' })] },
        { name: 'aggregator', agents: [makeAgent({ name: 'a1' })] },
      ],
    });

    expect(layerStarted).toHaveBeenCalledTimes(2);
    expect(layerCompleted).toHaveBeenCalledTimes(2);
    expect(layerStarted).toHaveBeenCalledWith(expect.objectContaining({ layerIndex: 0, name: 'proposers' }));
    expect(layerStarted).toHaveBeenCalledWith(expect.objectContaining({ layerIndex: 1, name: 'aggregator' }));
    expect(layerCompleted).toHaveBeenCalledWith(expect.objectContaining({ layerIndex: 0, proposalCount: 1 }));
    expect(layerCompleted).toHaveBeenCalledWith(expect.objectContaining({ layerIndex: 1, proposalCount: 1 }));
  });

  it('emits moa:failed on error', async () => {
    const moa = new MixtureOfAgents(delayedExecutor(5000));
    const failed = vi.fn();
    moa.on('moa:failed', failed);

    await moa.run({ timeoutMs: 30, layers: [{ name: 'slow', agents: [makeAgent()] }] });

    expect(failed).toHaveBeenCalledWith(expect.objectContaining({ error: expect.stringContaining('timed out') }));
  });
});

// ---------------------------------------------------------------------------
// History management
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — history', () => {
  it('records runs in history', async () => {
    const moa = new MixtureOfAgents(echoExecutor());
    expect(moa.getHistory()).toHaveLength(0);

    await moa.run({ layers: [{ name: 'l', agents: [makeAgent()] }] });
    expect(moa.getHistory()).toHaveLength(1);

    await moa.run({ layers: [{ name: 'l', agents: [makeAgent()] }] });
    expect(moa.getHistory()).toHaveLength(2);
  });

  it('clearHistory empties the log', async () => {
    const moa = new MixtureOfAgents(echoExecutor());
    await moa.run({ layers: [{ name: 'l', agents: [makeAgent()] }] });
    moa.clearHistory();
    expect(moa.getHistory()).toHaveLength(0);
  });

  it('respects maxHistory limit', async () => {
    const moa = new MixtureOfAgents(echoExecutor(), { maxHistory: 2 });
    await moa.run({ id: 'r1', layers: [{ name: 'l', agents: [makeAgent()] }] });
    await moa.run({ id: 'r2', layers: [{ name: 'l', agents: [makeAgent()] }] });
    await moa.run({ id: 'r3', layers: [{ name: 'l', agents: [makeAgent()] }] });
    expect(moa.getHistory()).toHaveLength(2);
    expect(moa.getHistory()[0].id).toBe('r2');
    expect(moa.getHistory()[1].id).toBe('r3');
  });

  it('records failed runs in history', async () => {
    const moa = new MixtureOfAgents(echoExecutor());
    await moa.run({ layers: [] });
    expect(moa.getHistory()).toHaveLength(1);
    expect(moa.getHistory()[0].status).toBe('failed');
  });
});

// ---------------------------------------------------------------------------
// formatProposals static method
// ---------------------------------------------------------------------------

describe('MixtureOfAgents.formatProposals', () => {
  it('formats proposals with agent names and indices', () => {
    const proposals: MoAProposal[] = [
      { layerIndex: 0, agentIndex: 0, agentName: 'gpt-4', output: 'Hello world', durationMs: 100, model: 'm', provider: 'p' },
      { layerIndex: 0, agentIndex: 1, agentName: 'claude', output: 'Hi there', durationMs: 200, model: 'm', provider: 'p' },
    ];

    const formatted = MixtureOfAgents.formatProposals(proposals);
    expect(formatted).toContain('--- Proposal 1 (gpt-4) ---');
    expect(formatted).toContain('Hello world');
    expect(formatted).toContain('--- End Proposal 1 ---');
    expect(formatted).toContain('--- Proposal 2 (claude) ---');
    expect(formatted).toContain('Hi there');
    expect(formatted).toContain('--- End Proposal 2 ---');
  });
});

// ---------------------------------------------------------------------------
// Proposal metadata
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — proposal metadata', () => {
  it('captures model and provider from agent config', async () => {
    const moa = new MixtureOfAgents(echoExecutor());

    const config: MoAConfig = {
      layers: [{
        name: 'diverse',
        agents: [
          makeAgent({ name: 'gpt', model: 'gpt-4o', provider: 'openai' }),
          makeAgent({ name: 'claude', model: 'claude-3', provider: 'anthropic' }),
        ],
      }],
    };

    const result = await moa.run(config);
    const proposals = result.layerResults[0].proposals;
    expect(proposals[0].model).toBe('gpt-4o');
    expect(proposals[0].provider).toBe('openai');
    expect(proposals[1].model).toBe('claude-3');
    expect(proposals[1].provider).toBe('anthropic');
  });

  it('tracks duration per proposal', async () => {
    const moa = new MixtureOfAgents(echoExecutor());

    const result = await moa.run({
      layers: [{ name: 'l', agents: [makeAgent()] }],
    });

    expect(result.layerResults[0].proposals[0].durationMs).toBeGreaterThanOrEqual(0);
  });

  it('tracks duration per layer', async () => {
    const moa = new MixtureOfAgents(echoExecutor());

    const result = await moa.run({
      layers: [
        { name: 'l0', agents: [makeAgent()] },
        { name: 'l1', agents: [makeAgent()] },
      ],
    });

    expect(result.layerResults[0].durationMs).toBeGreaterThanOrEqual(0);
    expect(result.layerResults[1].durationMs).toBeGreaterThanOrEqual(0);
    expect(result.totalDurationMs).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// Concurrency — proposers run in parallel
// ---------------------------------------------------------------------------

describe('MixtureOfAgents — concurrency', () => {
  it('runs proposer agents concurrently within a layer', async () => {
    let concurrency = 0;
    let maxConcurrency = 0;

    const executor: SubagentExecutor = async () => {
      concurrency++;
      maxConcurrency = Math.max(maxConcurrency, concurrency);
      await new Promise((r) => setTimeout(r, 20));
      concurrency--;
      return { output: 'done', tokenUsage: { input: 10, output: 5 } };
    };

    const moa = new MixtureOfAgents(executor);
    await moa.run({
      layers: [{
        name: 'parallel-test',
        agents: [makeAgent({ name: 'a' }), makeAgent({ name: 'b' }), makeAgent({ name: 'c' })],
      }],
    });

    expect(maxConcurrency).toBe(3);
  });
});
