import { EventEmitter } from 'events';
import type { Database } from 'better-sqlite3';

// ---------------------------------------------------------------------------
// Pricing map: cost per 1,000 input tokens and per 1,000 output tokens (USD)
// These are approximate values for cost estimation purposes.
// ---------------------------------------------------------------------------
const PRICING: Record<string, { inputPer1k: number; outputPer1k: number }> = {
  // Anthropic
  'claude-3-5-sonnet-latest':  { inputPer1k: 0.003,  outputPer1k: 0.015 },
  'claude-3-5-sonnet-20241022':{ inputPer1k: 0.003,  outputPer1k: 0.015 },
  'claude-3-5-haiku-latest':   { inputPer1k: 0.0008, outputPer1k: 0.004 },
  'claude-3-opus-latest':       { inputPer1k: 0.015,  outputPer1k: 0.075 },
  // Anthropic — new model IDs (from SUITABILITY_MODEL_MAP, Phase 32)
  'claude-opus-4-6':            { inputPer1k: 0.015,  outputPer1k: 0.075 },
  'claude-sonnet-4-20250514':   { inputPer1k: 0.003,  outputPer1k: 0.015 },
  'claude-haiku-3-20250414':    { inputPer1k: 0.0008, outputPer1k: 0.004 },
  // OpenAI
  'gpt-4o':                    { inputPer1k: 0.005,  outputPer1k: 0.015 },
  'gpt-4o-mini':               { inputPer1k: 0.00015,outputPer1k: 0.0006 },
  'o1':                        { inputPer1k: 0.015,  outputPer1k: 0.060 },
  'o3-mini':                   { inputPer1k: 0.0011, outputPer1k: 0.0044 },
  // Google
  'gemini-1.5-pro':            { inputPer1k: 0.00125,outputPer1k: 0.005 },
  'gemini-1.5-flash':          { inputPer1k: 0.000075,outputPer1k: 0.0003 },
  'gemini-2.0-flash':          { inputPer1k: 0.0001, outputPer1k: 0.0004 },
  // Ollama (local — zero cost)
  'llama3':                    { inputPer1k: 0, outputPer1k: 0 },
  'llama3.1':                  { inputPer1k: 0, outputPer1k: 0 },
  'mistral':                   { inputPer1k: 0, outputPer1k: 0 },
  // Embedding models
  'text-embedding-3-small':    { inputPer1k: 0.00002, outputPer1k: 0 },
  'nomic-embed-text':          { inputPer1k: 0, outputPer1k: 0 },
  'text-embedding-004':        { inputPer1k: 0.000025, outputPer1k: 0 },
};

/** Fallback pricing for unknown models — conservative estimate */
const FALLBACK_PRICING = { inputPer1k: 0.005, outputPer1k: 0.015 };

function estimateCost(model: string, inputTokens: number, outputTokens: number): number {
  const prices = PRICING[model] ?? FALLBACK_PRICING;
  return (inputTokens / 1000) * prices.inputPer1k + (outputTokens / 1000) * prices.outputPer1k;
}

// ---------------------------------------------------------------------------
// BudgetTracker
// ---------------------------------------------------------------------------

export type BudgetTrackerEvents = {
  warning: [];
  exceeded: [];
};

let instance: BudgetTracker | null = null;

/**
 * BudgetTracker accumulates LLM usage costs across a run session.
 *
 * - Singleton pattern: use BudgetTracker.getInstance() for shared state across modules.
 * - Emits 'warning' once when spend reaches 80% of the configured limit.
 * - Emits 'exceeded' when spend reaches or exceeds 100% of the limit.
 * - Logs every addUsage() call to the token_usage SQLite table.
 */
export class BudgetTracker extends EventEmitter {
  private readonly limit: number;
  private readonly db: Database;
  private currentSpend: number = 0;
  private warningEmitted: boolean = false;
  private exceededEmitted: boolean = false;

  private insertStmt: ReturnType<Database['prepare']>;

  private constructor(limit: number, db: Database) {
    super();
    this.limit = limit;
    this.db = db;
    this.insertStmt = this.db.prepare(`
      INSERT INTO token_usage (run_id, node_id, provider, model, input_tokens, output_tokens, estimated_cost_usd)
      VALUES (@run_id, @node_id, @provider, @model, @input_tokens, @output_tokens, @estimated_cost_usd)
    `);
  }

  /**
   * Returns the shared singleton instance.
   * Creates a new instance if none exists or if reset is requested.
   */
  static getInstance(limit?: number, db?: Database): BudgetTracker {
    if (!instance) {
      if (limit === undefined || db === undefined) {
        throw new Error('[BudgetTracker] First call must supply limit and db to initialize the singleton.');
      }
      instance = new BudgetTracker(limit, db);
    }
    return instance;
  }

  /**
   * Resets the singleton (useful for testing or new run sessions).
   */
  static resetInstance(): void {
    instance = null;
  }

  /**
   * Records token usage for a single LLM call.
   * - Calculates cost from the pricing map.
   * - Inserts a row into the token_usage table.
   * - Emits 'warning' at 80% and 'exceeded' at 100% of the budget limit.
   */
  addUsage(
    provider: string,
    model: string,
    inputTokens: number,
    outputTokens: number,
    runId: string,
    nodeId?: string,
  ): void {
    const cost = estimateCost(model, inputTokens, outputTokens);
    this.currentSpend += cost;

    // Persist to SQLite
    this.insertStmt.run({
      run_id: runId,
      node_id: nodeId ?? null,
      provider,
      model,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      estimated_cost_usd: cost,
    });

    // Check thresholds
    this.checkThresholds();
  }

  /** Returns the total accumulated spend so far (USD). */
  getCurrentSpend(): number {
    return this.currentSpend;
  }

  /** Returns how much budget remains (USD). May be negative if exceeded. */
  getRemainingBudget(): number {
    return this.limit - this.currentSpend;
  }

  /** Returns true if the given estimated cost can be afforded within the remaining budget. */
  canAfford(estimatedCost: number): boolean {
    return this.getRemainingBudget() >= estimatedCost;
  }

  /** Returns the configured budget limit (USD). */
  getLimit(): number {
    return this.limit;
  }

  private checkThresholds(): void {
    const ratio = this.limit > 0 ? this.currentSpend / this.limit : 0;

    if (!this.warningEmitted && ratio >= 0.8) {
      this.warningEmitted = true;
      this.emit('warning');
    }

    if (!this.exceededEmitted && ratio >= 1.0) {
      this.exceededEmitted = true;
      this.emit('exceeded');
    }
  }
}
