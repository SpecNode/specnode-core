/**
 * TelemetryCollector — Session-wide stats accumulator for post-run summary table.
 *
 * Tracks per-node metrics (start time, end time, token usage, file changes) across
 * an entire WaveOrchestrator run. At completion, getSummary() returns aggregated
 * metrics and renderTable() formats them as a cli-table3 terminal table.
 *
 * Usage:
 *   const telemetry = new TelemetryCollector(runId);
 *   telemetry.recordNodeStart('node-01');
 *   telemetry.recordNodeComplete('node-01', result);
 *   telemetry.recordFilesDelta('node-01', '2 files changed, 50 insertions(+)');
 *   console.log(telemetry.renderTable());
 */

import Table from 'cli-table3';
import type { NodeResult } from './NodeExecutor.js';

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

export interface SessionSummary {
  runId: string;
  totalDurationMs: number;
  nodesExecuted: number;
  nodesSucceeded: number;
  nodesFailed: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedCostUsd: number;
  /** Aggregate git diff --shortstat across all nodes */
  fileStats: string;
  nodeDetails: Array<{
    nodeId: string;
    status: string;
    durationMs: number;
    tokensUsed: number;
  }>;
}

// ---------------------------------------------------------------------------
// Per-node state (internal)
// ---------------------------------------------------------------------------

interface NodeEntry {
  nodeId: string;
  startTimeMs: number;
  endTimeMs?: number;
  status?: string;
  inputTokens: number;
  outputTokens: number;
  filesDelta?: string;
}

// ---------------------------------------------------------------------------
// Pricing estimate (USD per 1k tokens — rough average for cost display)
// ---------------------------------------------------------------------------

const COST_PER_1K_INPUT = 0.003;   // ~$0.003 per 1k input tokens
const COST_PER_1K_OUTPUT = 0.015;  // ~$0.015 per 1k output tokens

// ---------------------------------------------------------------------------
// TelemetryCollector
// ---------------------------------------------------------------------------

export class TelemetryCollector {
  private readonly runId: string;
  private readonly runStartMs: number;
  private readonly nodes: Map<string, NodeEntry> = new Map();

  constructor(runId: string) {
    this.runId = runId;
    this.runStartMs = Date.now();
  }

  /**
   * Records the start of a node execution.
   * Call this when WaveOrchestrator emits 'task:start'.
   */
  recordNodeStart(nodeId: string): void {
    // Preserve existing entry if re-started (edge case)
    if (!this.nodes.has(nodeId)) {
      this.nodes.set(nodeId, {
        nodeId,
        startTimeMs: Date.now(),
        inputTokens: 0,
        outputTokens: 0,
      });
    }
  }

  /**
   * Records completion of a node execution with its final result.
   * Call this when WaveOrchestrator emits 'task:complete' or 'task:failed'.
   */
  recordNodeComplete(nodeId: string, result: NodeResult): void {
    const existing = this.nodes.get(nodeId) ?? {
      nodeId,
      startTimeMs: Date.now() - result.durationMs,
      inputTokens: 0,
      outputTokens: 0,
    };

    existing.endTimeMs = Date.now();
    existing.status = result.status;

    if (result.tokensUsed) {
      existing.inputTokens = result.tokensUsed.input;
      existing.outputTokens = result.tokensUsed.output;
    }

    this.nodes.set(nodeId, existing);
  }

  /**
   * Records the git diff --shortstat output for a node's execution.
   * Call this after each node completes with the diff output from the CWD.
   */
  recordFilesDelta(nodeId: string, diffStat: string): void {
    const existing = this.nodes.get(nodeId);
    if (existing) {
      existing.filesDelta = diffStat;
    }
    // If node not yet tracked, we silently discard — delta is informational only.
  }

  /**
   * Returns aggregated session metrics across all recorded nodes.
   */
  getSummary(): SessionSummary {
    const nodeDetails: SessionSummary['nodeDetails'] = [];
    let totalInput = 0;
    let totalOutput = 0;
    let nodesSucceeded = 0;
    let nodesFailed = 0;
    const fileDeltaParts: string[] = [];

    for (const entry of this.nodes.values()) {
      const durationMs = entry.endTimeMs
        ? entry.endTimeMs - entry.startTimeMs
        : Date.now() - entry.startTimeMs;

      const tokensUsed = entry.inputTokens + entry.outputTokens;

      totalInput += entry.inputTokens;
      totalOutput += entry.outputTokens;

      const status = entry.status ?? 'running';
      if (status === 'SUCCESS') nodesSucceeded++;
      else if (status === 'FAILED' || status === 'BUDGET_EXCEEDED') nodesFailed++;

      if (entry.filesDelta) {
        fileDeltaParts.push(entry.filesDelta);
      }

      nodeDetails.push({
        nodeId: entry.nodeId,
        status,
        durationMs,
        tokensUsed,
      });
    }

    const estimatedCostUsd =
      (totalInput / 1000) * COST_PER_1K_INPUT +
      (totalOutput / 1000) * COST_PER_1K_OUTPUT;

    return {
      runId: this.runId,
      totalDurationMs: Date.now() - this.runStartMs,
      nodesExecuted: this.nodes.size,
      nodesSucceeded,
      nodesFailed,
      totalInputTokens: totalInput,
      totalOutputTokens: totalOutput,
      estimatedCostUsd,
      fileStats: fileDeltaParts.join('; ') || 'No file changes recorded',
      nodeDetails,
    };
  }

  /**
   * Formats the session summary as a cli-table3 terminal table.
   *
   * Columns: Node, Status, Duration, Tokens, Cost
   * Footer:  Totals row with summed values.
   *
   * Example output:
   *   ┌─────────┬─────────┬──────────┬────────┬──────────┐
   *   │ Node    │ Status  │ Duration │ Tokens │ Cost     │
   *   ├─────────┼─────────┼──────────┼────────┼──────────┤
   *   │ node-01 │ SUCCESS │ 2.3s     │ 1,234  │ $0.0042  │
   *   ├─────────┼─────────┼──────────┼────────┼──────────┤
   *   │ TOTAL   │ 1/1     │ 2.3s     │ 1,234  │ $0.0042  │
   *   └─────────┴─────────┴──────────┴────────┴──────────┘
   */
  renderTable(): string {
    const summary = this.getSummary();

    const table = new Table({
      head: ['Node', 'Status', 'Duration', 'Tokens', 'Cost'],
      colWidths: [20, 16, 12, 12, 12],
      wordWrap: true,
      style: {
        head: ['cyan'],
      },
    });

    // Per-node rows
    for (const detail of summary.nodeDetails) {
      const statusColor = this._statusLabel(detail.status);
      const durationStr = this._formatDuration(detail.durationMs);
      const tokensStr = detail.tokensUsed.toLocaleString();
      const costStr = this._estimateNodeCost(detail.tokensUsed);

      table.push([detail.nodeId, statusColor, durationStr, tokensStr, costStr]);
    }

    // Separator before totals
    table.push([{ colSpan: 5, content: '─'.repeat(68), hAlign: 'center' }]);

    // Totals footer row
    const totalTokens = summary.totalInputTokens + summary.totalOutputTokens;
    table.push([
      'TOTAL',
      `${summary.nodesSucceeded}/${summary.nodesExecuted} ok`,
      this._formatDuration(summary.totalDurationMs),
      totalTokens.toLocaleString(),
      `$${summary.estimatedCostUsd.toFixed(4)}`,
    ]);

    const lines: string[] = [
      '',
      '=== Run Summary ===',
      `Run ID: ${summary.runId}`,
      `File changes: ${summary.fileStats}`,
      '',
      table.toString(),
    ];

    return lines.join('\n');
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private _formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
    const mins = Math.floor(ms / 60_000);
    const secs = Math.floor((ms % 60_000) / 1000);
    return `${mins}m${secs}s`;
  }

  private _statusLabel(status: string): string {
    switch (status) {
      case 'SUCCESS': return 'SUCCESS';
      case 'FAILED': return 'FAILED';
      case 'BUDGET_EXCEEDED': return 'BUDGET_EXCEEDED';
      case 'running': return 'running';
      default: return status;
    }
  }

  /** Rough per-node cost estimate using total tokens as proxy input+output split. */
  private _estimateNodeCost(totalTokens: number): string {
    // Assume 60% input / 40% output split for display purposes
    const inputTokens = Math.round(totalTokens * 0.6);
    const outputTokens = totalTokens - inputTokens;
    const cost = (inputTokens / 1000) * COST_PER_1K_INPUT + (outputTokens / 1000) * COST_PER_1K_OUTPUT;
    return `$${cost.toFixed(4)}`;
  }
}
