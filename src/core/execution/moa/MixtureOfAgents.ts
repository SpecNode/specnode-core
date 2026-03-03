import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import { SubagentManager, type SubagentExecutor } from '../subagent/SubagentManager.js';
import type { SubagentConfig } from '../subagent/types.js';
import type {
  MoAConfig,
  MoALayer,
  MoALayerResult,
  MoAProposal,
  MoAResult,
  MoARunStatus,
  AggregationStrategy,
} from './types.js';

const DEFAULT_TIMEOUT_MS = 300_000; // 5 minutes for a full MoA run

const DEFAULT_SYNTHESIS_PROMPT = `You are a synthesis agent. Below are multiple independent proposals from different agents responding to the same task. Your job is to produce a single, high-quality response that combines the best elements from all proposals.

Rules:
- Preserve correct information from all proposals.
- Resolve contradictions by choosing the most well-reasoned position.
- Do not mention that you are synthesizing multiple proposals — write as if this is your original response.
- Be concise — do not pad with filler.

{{proposals}}

Write your synthesized response:`;

/**
 * MixtureOfAgents implements the MoA pattern:
 *
 *   Layer 0 (proposers):  N agents generate independent responses in parallel.
 *   Layer 1+ (aggregators): One or more agents synthesize the previous layer's
 *                           proposals into a refined response.
 *
 * The key data flow:
 *   - Layer 0 agents receive the original task prompt unchanged.
 *   - Layer 1+ agents receive ALL proposals from the previous layer injected
 *     into their taskPrompt via the {{proposals}} template.
 *   - Each layer applies an aggregation strategy to select or merge its outputs.
 *
 * Supports three aggregation strategies:
 *   - llm-synthesis : Agents synthesize via prompt injection; pick best output.
 *   - voting        : A voter function picks the best proposal.
 *   - ranked        : A scorer function scores each proposal; highest wins.
 *
 * Built on SubagentManager for execution, timeout, and cancellation.
 */
export class MixtureOfAgents extends EventEmitter {
  private subagentManager: SubagentManager;
  private runHistory: MoAResult[] = [];
  private readonly maxHistory: number;

  constructor(executor: SubagentExecutor, options?: { maxHistory?: number }) {
    super();
    this.subagentManager = new SubagentManager(executor);
    this.maxHistory = options?.maxHistory ?? 100;
  }

  /**
   * Executes a full MoA pipeline.
   */
  async run(config: MoAConfig): Promise<MoAResult> {
    const runId = config.id ?? randomUUID();
    const totalTimeout = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const startTime = Date.now();

    if (config.layers.length === 0) {
      const result = this.makeFailedResult(runId, startTime, 'MoA config must have at least one layer');
      this.recordResult(result);
      return result;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort('moa-timeout'), totalTimeout);
    if (timer.unref) timer.unref();

    const layerResults: MoALayerResult[] = [];
    let previousProposals: MoAProposal[] = [];
    let lastSynthesized = '';
    let totalTokens = { input: 0, output: 0 };
    let totalProposals = 0;

    this.emit('moa:started', { id: runId, layers: config.layers.length });

    try {
      for (let li = 0; li < config.layers.length; li++) {
        if (controller.signal.aborted) {
          throw new DOMException('MoA run timed out', 'AbortError');
        }

        const layer = config.layers[li];
        const layerStart = Date.now();
        const aggregation = layer.aggregation ?? 'llm-synthesis';

        this.emit('layer:started', { runId, layerIndex: li, name: layer.name });

        // Prepare agent configs:
        //   Layer 0: agents get their original taskPrompt unchanged.
        //   Layer 1+: ALL proposals from the previous layer are formatted
        //             and injected into the agents' taskPrompt.
        const agentConfigs = li === 0
          ? layer.agents
          : this.injectProposals(layer.agents, previousProposals, config.synthesisPrompt);

        // Run all agents in this layer in parallel
        const proposals = await this.runLayer(agentConfigs, li, controller.signal);
        totalProposals += proposals.length;

        // Check if the run was aborted during layer execution
        if (controller.signal.aborted) {
          throw new DOMException('MoA run timed out', 'AbortError');
        }

        // Accumulate token usage
        for (const p of proposals) {
          if (p.tokenUsage) {
            totalTokens.input += p.tokenUsage.input;
            totalTokens.output += p.tokenUsage.output;
          }
        }

        // Aggregate proposals into a single output for this layer
        const synthesized = await this.aggregate(proposals, aggregation, layer);

        const layerResult: MoALayerResult = {
          layerIndex: li,
          name: layer.name,
          aggregation,
          proposals,
          synthesizedOutput: synthesized,
          durationMs: Date.now() - layerStart,
        };

        layerResults.push(layerResult);
        previousProposals = proposals;
        lastSynthesized = synthesized;

        this.emit('layer:completed', {
          runId,
          layerIndex: li,
          name: layer.name,
          proposalCount: proposals.length,
          durationMs: layerResult.durationMs,
        });
      }

      const result: MoAResult = {
        id: runId,
        status: 'completed',
        layerResults,
        finalOutput: lastSynthesized,
        totalDurationMs: Date.now() - startTime,
        totalProposals,
        totalTokenUsage: totalTokens,
      };

      this.recordResult(result);
      this.emit('moa:completed', { id: runId, totalDurationMs: result.totalDurationMs });
      return result;
    } catch (err: any) {
      const cancelled = err.name === 'AbortError' || controller.signal.aborted;
      const status: MoARunStatus = cancelled ? 'cancelled' : 'failed';
      const error = cancelled ? 'MoA run timed out' : (err.message ?? 'Unknown error');

      const result: MoAResult = {
        id: runId,
        status,
        layerResults,
        finalOutput: lastSynthesized,
        totalDurationMs: Date.now() - startTime,
        totalProposals,
        totalTokenUsage: totalTokens,
        error,
      };

      this.recordResult(result);
      this.emit('moa:failed', { id: runId, error });
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------------------------------------------------------------------------
  // Layer execution
  // ---------------------------------------------------------------------------

  private async runLayer(
    agents: readonly SubagentConfig[],
    layerIndex: number,
    parentSignal: AbortSignal,
  ): Promise<MoAProposal[]> {
    const results = await Promise.all(
      agents.map((agent) => this.subagentManager.runOne(agent, parentSignal))
    );

    return results.map((r, i) => ({
      layerIndex,
      agentIndex: i,
      agentName: r.name,
      output: r.output,
      tokenUsage: r.tokenUsage,
      durationMs: r.durationMs,
      model: r.model,
      provider: r.provider,
    }));
  }

  // ---------------------------------------------------------------------------
  // Aggregation strategies
  // ---------------------------------------------------------------------------

  private async aggregate(
    proposals: MoAProposal[],
    strategy: AggregationStrategy,
    layer: MoALayer,
  ): Promise<string> {
    const valid = proposals.filter((p) => p.output.length > 0);
    if (valid.length === 0) return '';
    if (valid.length === 1) return valid[0].output;

    switch (strategy) {
      case 'llm-synthesis':
        // For LLM-synthesis layers, each agent already received the proposals
        // in its prompt and produced a synthesis. Pick the best output.
        return this.pickBestOutput(valid);

      case 'voting':
        return this.aggregateByVoting(valid, layer);

      case 'ranked':
        return this.aggregateByRanking(valid, layer);

      default:
        return this.pickBestOutput(valid);
    }
  }

  private async aggregateByVoting(proposals: MoAProposal[], layer: MoALayer): Promise<string> {
    if (layer.voter) {
      const winnerIndex = await layer.voter(proposals);
      const clamped = Math.max(0, Math.min(winnerIndex, proposals.length - 1));
      return proposals[clamped].output;
    }
    // Default voting: pick the proposal with median length (balanced quality heuristic)
    const sorted = [...proposals].sort((a, b) => a.output.length - b.output.length);
    const medianIndex = Math.floor(sorted.length / 2);
    return sorted[medianIndex].output;
  }

  private async aggregateByRanking(proposals: MoAProposal[], layer: MoALayer): Promise<string> {
    if (layer.scorer) {
      const scored = await Promise.all(
        proposals.map(async (p) => ({ proposal: p, score: await layer.scorer!(p) }))
      );
      scored.sort((a, b) => b.score - a.score);
      for (const s of scored) {
        s.proposal.score = s.score;
      }
      return scored[0].proposal.output;
    }
    return this.pickBestOutput(proposals);
  }

  private pickBestOutput(proposals: MoAProposal[]): string {
    let best = proposals[0];
    for (let i = 1; i < proposals.length; i++) {
      if (proposals[i].output.length > best.output.length) {
        best = proposals[i];
      }
    }
    return best.output;
  }

  // ---------------------------------------------------------------------------
  // Prompt injection for aggregator layers
  // ---------------------------------------------------------------------------

  private injectProposals(
    agents: readonly SubagentConfig[],
    previousProposals: MoAProposal[],
    customSynthesisPrompt?: string,
  ): SubagentConfig[] {
    const template = customSynthesisPrompt ?? DEFAULT_SYNTHESIS_PROMPT;
    const formatted = MixtureOfAgents.formatProposals(previousProposals);
    const prompt = template.replace('{{proposals}}', formatted);

    return agents.map((a) => ({
      ...a,
      taskPrompt: prompt,
    }));
  }

  /**
   * Format proposals into labeled blocks for injection into aggregator prompts.
   */
  static formatProposals(proposals: MoAProposal[]): string {
    return proposals
      .map((p, i) =>
        `--- Proposal ${i + 1} (${p.agentName}) ---\n${p.output}\n--- End Proposal ${i + 1} ---`
      )
      .join('\n\n');
  }

  // ---------------------------------------------------------------------------
  // History
  // ---------------------------------------------------------------------------

  private recordResult(result: MoAResult): void {
    this.runHistory.push(result);
    if (this.runHistory.length > this.maxHistory) {
      this.runHistory.shift();
    }
  }

  getHistory(): ReadonlyArray<MoAResult> {
    return this.runHistory;
  }

  clearHistory(): void {
    this.runHistory = [];
  }

  private makeFailedResult(id: string, startTime: number, error: string): MoAResult {
    return {
      id,
      status: 'failed',
      layerResults: [],
      finalOutput: '',
      totalDurationMs: Date.now() - startTime,
      totalProposals: 0,
      totalTokenUsage: { input: 0, output: 0 },
      error,
    };
  }
}
