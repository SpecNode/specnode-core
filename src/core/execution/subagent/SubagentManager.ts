import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import type {
  SubagentConfig,
  SubagentResult,
  SubagentStatus,
  DelegationPlan,
  DelegationResult,
} from './types.js';

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_DELEGATION_TIMEOUT_MS = 120_000;

/**
 * Executor function signature — the actual LLM call is injected by the caller,
 * keeping SubagentManager transport-agnostic.
 */
export type SubagentExecutor = (config: SubagentConfig, signal: AbortSignal) => Promise<{
  output: string;
  tokenUsage?: { input: number; output: number };
}>;

/**
 * SubagentManager orchestrates multi-agent delegation with:
 * - Four strategies: parallel, sequential, race, fallback
 * - Per-agent and total timeout enforcement
 * - Event emission for progress tracking (started, completed, failed)
 * - Cancellation via AbortController for race/timeout
 * - Result aggregation with winner selection
 *
 * The manager is transport-agnostic — actual LLM calls are provided
 * by a SubagentExecutor function injected at construction.
 */
export class SubagentManager extends EventEmitter {
  private executor: SubagentExecutor;
  private runHistory: SubagentResult[] = [];
  private readonly maxHistory: number;

  constructor(executor: SubagentExecutor, options?: { maxHistory?: number }) {
    super();
    this.executor = executor;
    this.maxHistory = options?.maxHistory ?? 500;
  }

  /**
   * Executes a delegation plan according to its strategy.
   */
  async delegate(plan: DelegationPlan): Promise<DelegationResult> {
    const startTime = Date.now();
    const totalTimeout = plan.timeoutMs ?? DEFAULT_DELEGATION_TIMEOUT_MS;

    // Normalize agent IDs
    const agents = plan.agents.map((a) => ({
      ...a,
      id: a.id ?? randomUUID(),
    }));

    let results: SubagentResult[];

    switch (plan.strategy) {
      case 'parallel':
        results = await this.runParallel(agents, totalTimeout);
        break;
      case 'sequential':
        results = await this.runSequential(agents, totalTimeout);
        break;
      case 'race':
        results = await this.runRace(agents, totalTimeout);
        break;
      case 'fallback':
        results = await this.runFallback(agents, totalTimeout, plan.stopOnFirstSuccess ?? true);
        break;
      default:
        throw new Error(`Unknown delegation strategy: ${plan.strategy}`);
    }

    const successCount = results.filter((r) => r.status === 'completed').length;
    const failureCount = results.filter((r) => r.status === 'failed').length;

    // Determine winner for race/fallback
    let winner: SubagentResult | undefined;
    if (plan.strategy === 'race' || plan.strategy === 'fallback') {
      winner = results.find((r) => r.status === 'completed');
    }

    return {
      strategy: plan.strategy,
      results,
      winner,
      totalDurationMs: Date.now() - startTime,
      successCount,
      failureCount,
    };
  }

  /**
   * Runs a single subagent with timeout enforcement.
   */
  async runOne(config: SubagentConfig, parentSignal?: AbortSignal): Promise<SubagentResult> {
    const id = config.id ?? randomUUID();
    const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const startTime = Date.now();

    this.emit('agent:started', { id, name: config.name });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);
    if (timer.unref) timer.unref();

    // Link to parent signal
    const parentAbortHandler = parentSignal
      ? () => controller.abort('parent-cancelled')
      : undefined;
    if (parentSignal && parentAbortHandler) {
      parentSignal.addEventListener('abort', parentAbortHandler, { once: true });
    }

    try {
      if (parentSignal?.aborted) {
        throw new DOMException('Parent cancelled', 'AbortError');
      }

      const { output, tokenUsage } = await this.executor(config, controller.signal);

      const result: SubagentResult = {
        id,
        name: config.name,
        status: 'completed',
        output,
        tokenUsage,
        durationMs: Date.now() - startTime,
        model: config.model,
        provider: config.provider,
      };

      this.recordResult(result);
      this.emit('agent:completed', result);
      return result;
    } catch (err: any) {
      const cancelled = err.name === 'AbortError' || controller.signal.aborted;
      const status: SubagentStatus = cancelled ? 'cancelled' : 'failed';
      const error = cancelled
        ? (parentSignal?.aborted ? 'Cancelled by parent' : 'Timed out')
        : (err.message ?? 'Unknown error');

      const result: SubagentResult = {
        id,
        name: config.name,
        status,
        output: '',
        durationMs: Date.now() - startTime,
        error,
        cancelled,
        model: config.model,
        provider: config.provider,
      };

      this.recordResult(result);
      this.emit('agent:failed', result);
      return result;
    } finally {
      clearTimeout(timer);
      if (parentSignal && parentAbortHandler) {
        parentSignal.removeEventListener('abort', parentAbortHandler);
      }
    }
  }

  /** Parallel: all agents run concurrently. */
  private async runParallel(
    agents: SubagentConfig[],
    totalTimeoutMs: number
  ): Promise<SubagentResult[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort('delegation-timeout'), totalTimeoutMs);
    if (timer.unref) timer.unref();

    try {
      return await Promise.all(
        agents.map((agent) => this.runOne(agent, controller.signal))
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /** Sequential: agents run one after another. */
  private async runSequential(
    agents: SubagentConfig[],
    totalTimeoutMs: number
  ): Promise<SubagentResult[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort('delegation-timeout'), totalTimeoutMs);
    if (timer.unref) timer.unref();

    const results: SubagentResult[] = [];
    try {
      for (const agent of agents) {
        if (controller.signal.aborted) {
          results.push({
            id: agent.id ?? randomUUID(),
            name: agent.name,
            status: 'cancelled',
            output: '',
            durationMs: 0,
            error: 'Delegation timed out',
            cancelled: true,
            model: agent.model,
            provider: agent.provider,
          });
          continue;
        }
        results.push(await this.runOne(agent, controller.signal));
      }
      return results;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Race: first completion wins, others are cancelled. */
  private async runRace(
    agents: SubagentConfig[],
    totalTimeoutMs: number
  ): Promise<SubagentResult[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort('delegation-timeout'), totalTimeoutMs);
    if (timer.unref) timer.unref();

    const results: SubagentResult[] = new Array(agents.length);
    let winnerIndex = -1;

    try {
      await Promise.all(
        agents.map(async (agent, index) => {
          const result = await this.runOne(agent, controller.signal);
          results[index] = result;

          // First completion wins — cancel the rest
          if (result.status === 'completed' && winnerIndex === -1) {
            winnerIndex = index;
            controller.abort('race-won');
          }
        })
      );
    } finally {
      clearTimeout(timer);
    }

    // Fill any undefined slots (shouldn't happen, but safety)
    for (let i = 0; i < agents.length; i++) {
      if (!results[i]) {
        results[i] = {
          id: agents[i].id ?? 'unknown',
          name: agents[i].name,
          status: 'cancelled',
          output: '',
          durationMs: 0,
          cancelled: true,
          model: agents[i].model,
          provider: agents[i].provider,
        };
      }
    }

    return results;
  }

  /** Fallback: try agents in order, stop on first success. */
  private async runFallback(
    agents: SubagentConfig[],
    totalTimeoutMs: number,
    stopOnFirstSuccess: boolean
  ): Promise<SubagentResult[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort('delegation-timeout'), totalTimeoutMs);
    if (timer.unref) timer.unref();

    const results: SubagentResult[] = [];
    try {
      for (const agent of agents) {
        if (controller.signal.aborted) break;

        const result = await this.runOne(agent, controller.signal);
        results.push(result);

        if (stopOnFirstSuccess && result.status === 'completed') {
          break;
        }
      }

      return results;
    } finally {
      clearTimeout(timer);
    }
  }

  private recordResult(result: SubagentResult): void {
    this.runHistory.push(result);
    if (this.runHistory.length > this.maxHistory) {
      this.runHistory.shift();
    }
  }

  /** Returns the full run history. */
  getHistory(): ReadonlyArray<SubagentResult> {
    return this.runHistory;
  }

  /** Clears run history. */
  clearHistory(): void {
    this.runHistory = [];
  }
}
