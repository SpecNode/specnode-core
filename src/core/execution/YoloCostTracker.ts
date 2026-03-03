/**
 * YoloCostTracker — YOLO pipeline cost aggregation and parallel execution metrics.
 *
 * Tracks per-phase costs across wave groups for milestone-level budget monitoring.
 * NOT coupled to BudgetTracker singleton — this is a standalone aggregator constructed
 * per milestone YOLO run. Maintains its own pricing map intentionally to avoid
 * lifecycle coupling with BudgetTracker's singleton pattern.
 *
 * Features:
 *   - Per-phase cost recording with model-specific pricing
 *   - Per-wave and cumulative cost aggregation
 *   - Per-model cost breakdown with token counts
 *   - Budget threshold detection (80% warning, 100% hard stop)
 *   - Speedup factor: sequential estimate / actual wall time (excluding checkpoints)
 *   - cli-table3 terminal rendering matching TelemetryCollector style
 *   - Readonly record export for StateManager persistence
 *
 * Usage:
 *   const tracker = new YoloCostTracker('run-001', 50);
 *   const { warning, exceeded } = tracker.recordPhaseComplete(32, 'Phase', 0, 'claude-sonnet-4-20250514', 10000, 5000, 30000);
 *   tracker.addCheckpointTime(5000); // human review pause
 *   console.log(tracker.renderCostTable());
 *   const records = tracker.getRecords(); // for StateManager persistence
 */

import Table from 'cli-table3';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Record of a completed phase with cost and timing data. */
export interface PhaseCompletionRecord {
  phaseNumber: number;
  phaseName: string;
  waveIndex: number;
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  wallTimeMs: number;
  completedAt: number;
}

/** Summary of costs and timing for a single wave. */
export interface WaveSummary {
  waveIndex: number;
  phaseCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  /** Max wall time among parallel phases (not sum). */
  wallTimeMs: number;
  phases: PhaseCompletionRecord[];
}

/** Per-model cost breakdown entry. */
export interface ModelBreakdownEntry {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** Percentage of total milestone cost this model represents. */
  percentage: number;
}

/** Complete milestone-level summary with all metrics. */
export interface MilestoneSummary {
  runId: string;
  totalPhases: number;
  totalWaves: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  totalWallTimeMs: number;
  checkpointTimeMs: number;
  speedupFactor: number;
  modelBreakdown: ModelBreakdownEntry[];
  waveSummaries: WaveSummary[];
  budgetLimitUsd: number;
  budgetUsagePercent: number;
}

// ---------------------------------------------------------------------------
// Pricing — standalone map (intentionally not imported from BudgetTracker)
// ---------------------------------------------------------------------------

const PRICING: Record<string, { inputPer1k: number; outputPer1k: number }> = {
  // Anthropic — current model IDs from SUITABILITY_MODEL_MAP (milestone/yolo.ts)
  'claude-opus-4-6':            { inputPer1k: 0.015,  outputPer1k: 0.075 },
  'claude-sonnet-4-20250514':   { inputPer1k: 0.003,  outputPer1k: 0.015 },
  'claude-haiku-3-20250414':    { inputPer1k: 0.0008, outputPer1k: 0.004 },
  // Legacy model IDs (backward compat)
  'claude-3-5-sonnet-latest':   { inputPer1k: 0.003,  outputPer1k: 0.015 },
  'claude-3-5-sonnet-20241022': { inputPer1k: 0.003,  outputPer1k: 0.015 },
  'claude-3-5-haiku-latest':    { inputPer1k: 0.0008, outputPer1k: 0.004 },
  'claude-3-opus-latest':       { inputPer1k: 0.015,  outputPer1k: 0.075 },
  // OpenAI
  'gpt-4o':                     { inputPer1k: 0.005,  outputPer1k: 0.015 },
  'gpt-4o-mini':                { inputPer1k: 0.00015, outputPer1k: 0.0006 },
  // Google
  'gemini-2.0-flash':           { inputPer1k: 0.0001, outputPer1k: 0.0004 },
};

/** Fallback pricing for unknown models — conservative estimate. */
const FALLBACK_PRICING = { inputPer1k: 0.005, outputPer1k: 0.015 };

function estimateCost(model: string, inputTokens: number, outputTokens: number): number {
  const prices = PRICING[model] ?? FALLBACK_PRICING;
  return (inputTokens / 1000) * prices.inputPer1k + (outputTokens / 1000) * prices.outputPer1k;
}

// ---------------------------------------------------------------------------
// YoloCostTracker
// ---------------------------------------------------------------------------

export class YoloCostTracker {
  readonly runId: string;
  private readonly budgetLimitUsd: number;
  private readonly startTimeMs: number;
  private readonly records: PhaseCompletionRecord[] = [];
  private checkpointTimeMs: number = 0;
  private warningFired: boolean = false;
  private exceededFired: boolean = false;

  constructor(runId: string, budgetLimitUsd: number = 50) {
    this.runId = runId;
    this.budgetLimitUsd = budgetLimitUsd;
    this.startTimeMs = Date.now();
  }

  /**
   * Record a completed phase with its cost data.
   * Returns { warning, exceeded } for budget gate decisions.
   * Token counts are clamped to >= 0 to prevent negative costs.
   */
  recordPhaseComplete(
    phaseNumber: number,
    phaseName: string,
    waveIndex: number,
    model: string,
    inputTokens: number,
    outputTokens: number,
    wallTimeMs: number,
  ): { warning: boolean; exceeded: boolean } {
    const safeInput = Math.max(0, inputTokens);
    const safeOutput = Math.max(0, outputTokens);
    const cost = estimateCost(model, safeInput, safeOutput);

    this.records.push({
      phaseNumber,
      phaseName,
      waveIndex,
      model,
      inputTokens: safeInput,
      outputTokens: safeOutput,
      estimatedCostUsd: cost,
      wallTimeMs,
      completedAt: Date.now(),
    });

    const totalCost = this.getTotalCost();
    const ratio = this.budgetLimitUsd > 0 ? totalCost / this.budgetLimitUsd : 0;

    let warning = false;
    let exceeded = false;

    if (!this.warningFired && ratio >= 0.8) {
      this.warningFired = true;
      warning = true;
    }
    if (!this.exceededFired && ratio >= 1.0) {
      this.exceededFired = true;
      exceeded = true;
    }

    return { warning, exceeded };
  }

  /** Record human checkpoint pause duration (excluded from speedup calculation). */
  addCheckpointTime(durationMs: number): void {
    this.checkpointTimeMs += durationMs;
  }

  /** Get total accumulated cost across all phases. */
  getTotalCost(): number {
    return this.records.reduce((sum, r) => sum + r.estimatedCostUsd, 0);
  }

  /** Get remaining budget. May be negative if exceeded. */
  getRemainingBudget(): number {
    return this.budgetLimitUsd - this.getTotalCost();
  }

  /** Get budget usage as a percentage (0-100+). Returns 0 when budget limit is 0 (disabled). */
  getBudgetUsagePercent(): number {
    return this.budgetLimitUsd > 0
      ? (this.getTotalCost() / this.budgetLimitUsd) * 100
      : 0;
  }

  /** Get summary for a specific wave. Wall time is max of parallel phases (not sum). */
  getWaveSummary(waveIndex: number): WaveSummary {
    const waveRecords = this.records.filter(r => r.waveIndex === waveIndex);
    return {
      waveIndex,
      phaseCount: waveRecords.length,
      totalInputTokens: waveRecords.reduce((s, r) => s + r.inputTokens, 0),
      totalOutputTokens: waveRecords.reduce((s, r) => s + r.outputTokens, 0),
      totalCostUsd: waveRecords.reduce((s, r) => s + r.estimatedCostUsd, 0),
      wallTimeMs: waveRecords.length > 0
        ? Math.max(...waveRecords.map(r => r.wallTimeMs))
        : 0,
      phases: waveRecords,
    };
  }

  /** Get per-model cost breakdown sorted by cost descending. */
  getModelBreakdown(): ModelBreakdownEntry[] {
    const byModel = new Map<string, { inputTokens: number; outputTokens: number; costUsd: number }>();

    for (const r of this.records) {
      const existing = byModel.get(r.model) ?? { inputTokens: 0, outputTokens: 0, costUsd: 0 };
      existing.inputTokens += r.inputTokens;
      existing.outputTokens += r.outputTokens;
      existing.costUsd += r.estimatedCostUsd;
      byModel.set(r.model, existing);
    }

    const totalCost = this.getTotalCost();
    const entries: ModelBreakdownEntry[] = [];

    for (const [model, data] of byModel) {
      entries.push({
        model,
        inputTokens: data.inputTokens,
        outputTokens: data.outputTokens,
        costUsd: data.costUsd,
        percentage: totalCost > 0 ? (data.costUsd / totalCost) * 100 : 0,
      });
    }

    return entries.sort((a, b) => b.costUsd - a.costUsd);
  }

  /**
   * Compute speedup factor: sequential estimate / actual wall time.
   * Sequential estimate = sum of all phase wall times.
   * Actual wall time = total elapsed minus checkpoint pauses.
   * Returns 1.0 if no phases recorded or actual time <= 0.
   */
  getSpeedupFactor(): number {
    if (this.records.length === 0) return 1.0;

    const sequentialEstimate = this.records.reduce((s, r) => s + r.wallTimeMs, 0);
    const actualWallTime = (Date.now() - this.startTimeMs) - this.checkpointTimeMs;

    if (actualWallTime <= 0) return 1.0;
    return sequentialEstimate / actualWallTime;
  }

  /** Get full milestone summary with all metrics. */
  getMilestoneSummary(): MilestoneSummary {
    const waveIndices = [...new Set(this.records.map(r => r.waveIndex))].sort((a, b) => a - b);
    const waveSummaries = waveIndices.map(i => this.getWaveSummary(i));
    const totalWallTime = Date.now() - this.startTimeMs;

    return {
      runId: this.runId,
      totalPhases: this.records.length,
      totalWaves: waveIndices.length,
      totalInputTokens: this.records.reduce((s, r) => s + r.inputTokens, 0),
      totalOutputTokens: this.records.reduce((s, r) => s + r.outputTokens, 0),
      totalCostUsd: this.getTotalCost(),
      totalWallTimeMs: totalWallTime,
      checkpointTimeMs: this.checkpointTimeMs,
      speedupFactor: this.getSpeedupFactor(),
      modelBreakdown: this.getModelBreakdown(),
      waveSummaries,
      budgetLimitUsd: this.budgetLimitUsd,
      budgetUsagePercent: this.getBudgetUsagePercent(),
    };
  }

  /** Render milestone cost summary as a cli-table3 terminal table. */
  renderCostTable(): string {
    const summary = this.getMilestoneSummary();
    const lines: string[] = [];

    // --- Phase Cost Table ---
    const phaseTable = new Table({
      head: ['Phase', 'Wave', 'Model', 'Input Tok', 'Output Tok', 'Cost', 'Duration'],
      colWidths: [10, 6, 28, 12, 12, 10, 10],
      style: { head: ['cyan'] },
    });

    for (const r of this.records) {
      phaseTable.push([
        String(r.phaseNumber),
        String(r.waveIndex),
        r.model,
        r.inputTokens.toLocaleString(),
        r.outputTokens.toLocaleString(),
        `$${r.estimatedCostUsd.toFixed(4)}`,
        this.formatDuration(r.wallTimeMs),
      ]);
    }

    // Totals row
    phaseTable.push([{ colSpan: 7, content: '\u2500'.repeat(84), hAlign: 'center' as const }]);
    phaseTable.push([
      'TOTAL',
      String(summary.totalWaves),
      '',
      summary.totalInputTokens.toLocaleString(),
      summary.totalOutputTokens.toLocaleString(),
      `$${summary.totalCostUsd.toFixed(4)}`,
      this.formatDuration(summary.totalWallTimeMs),
    ]);

    lines.push('');
    lines.push('=== YOLO Cost Summary ===');
    lines.push(`Run ID: ${summary.runId}`);
    lines.push(`Budget: $${summary.totalCostUsd.toFixed(2)} / $${summary.budgetLimitUsd.toFixed(2)} (${summary.budgetUsagePercent.toFixed(1)}%)`);
    lines.push('');
    lines.push(phaseTable.toString());

    // --- Model Breakdown Table ---
    if (summary.modelBreakdown.length > 0) {
      const modelTable = new Table({
        head: ['Model', 'Input Tokens', 'Output Tokens', 'Cost', '% of Total'],
        colWidths: [28, 14, 14, 10, 12],
        style: { head: ['cyan'] },
      });

      for (const m of summary.modelBreakdown) {
        modelTable.push([
          m.model,
          m.inputTokens.toLocaleString(),
          m.outputTokens.toLocaleString(),
          `$${m.costUsd.toFixed(4)}`,
          `${m.percentage.toFixed(1)}%`,
        ]);
      }

      lines.push('');
      lines.push('=== Model Cost Breakdown ===');
      lines.push(modelTable.toString());
    }

    // --- Speedup Factor ---
    const sequentialMs = this.records.reduce((s, r) => s + r.wallTimeMs, 0);
    const actualMs = summary.totalWallTimeMs - summary.checkpointTimeMs;
    lines.push('');
    lines.push(`Speedup: ${summary.speedupFactor.toFixed(1)}x (sequential: ${this.formatDuration(sequentialMs)}, actual: ${this.formatDuration(actualMs)}, waves: ${summary.totalWaves})`);

    return lines.join('\n');
  }

  /** Get all records for StateManager persistence. */
  getRecords(): readonly PhaseCompletionRecord[] {
    return this.records;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /** Format duration — matches TelemetryCollector pattern. */
  private formatDuration(ms: number): string {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
    const mins = Math.floor(ms / 60_000);
    const secs = Math.floor((ms % 60_000) / 1000);
    return `${mins}m${secs}s`;
  }
}
