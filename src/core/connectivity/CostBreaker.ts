/**
 * CostBreaker — Pre-wave budget estimation and circuit breaker.
 *
 * Tracks estimated and actual spend per session to prevent runaway costs.
 * Reads the `budget_usd` cap from ConfigManager (default: $10.00).
 *
 * Usage flow:
 *   1. Before executing a request: `estimateCost()` + `checkBudget()`.
 *      If checkBudget returns `{ allowed: false }`, abort the request.
 *   2. After a successful response: `recordUsage()` to accumulate actual spend.
 *
 * Token pricing table (per 1,000 tokens):
 *   Based on publicly listed prices as of February 2026.
 *   Used for pre-execution estimation only — not billing.
 *
 *   Provider / Model              Input $/1K    Output $/1K
 *   ─────────────────────────────────────────────────────
 *   gpt-4o-mini                    $0.000150     $0.000600
 *   gpt-4o                         $0.002500     $0.010000
 *   claude-3-5-sonnet-latest       $0.003000     $0.015000
 *   claude-3-haiku-20240307        $0.000250     $0.001250
 *   gemini-1.5-pro                 $0.001250     $0.005000
 *   gemini-1.5-flash               $0.000075     $0.000300
 *   ollama / local models          $0.000000     $0.000000
 */

import type { ConfigManager } from './ConfigManager.js';

// ---------------------------------------------------------------------------
// Pricing table
// ---------------------------------------------------------------------------

interface ModelPricing {
  /** Cost per 1,000 input tokens in USD. */
  inputPer1k: number;
  /** Cost per 1,000 output tokens in USD. */
  outputPer1k: number;
}

/**
 * Per-model pricing in USD per 1,000 tokens.
 * Keys are exact model IDs as used in TierModelEntry.modelId.
 */
const MODEL_PRICING: Record<string, ModelPricing> = {
  // OpenAI
  'gpt-4o-mini': { inputPer1k: 0.00015, outputPer1k: 0.0006 },
  'gpt-4o': { inputPer1k: 0.0025, outputPer1k: 0.01 },
  'gpt-5.2': { inputPer1k: 0.002, outputPer1k: 0.008 },
  'gpt-5.3-codex': { inputPer1k: 0.0025, outputPer1k: 0.01 },
  'gpt-4-turbo': { inputPer1k: 0.01, outputPer1k: 0.03 },
  'gpt-4': { inputPer1k: 0.03, outputPer1k: 0.06 },

  // Anthropic
  'claude-3-5-sonnet-latest': { inputPer1k: 0.003, outputPer1k: 0.015 },
  'claude-3-5-sonnet-20241022': { inputPer1k: 0.003, outputPer1k: 0.015 },
  'claude-sonnet-4-6': { inputPer1k: 0.003, outputPer1k: 0.015 },
  'claude-opus-4-6': { inputPer1k: 0.015, outputPer1k: 0.075 },
  'claude-3-opus-20240229': { inputPer1k: 0.015, outputPer1k: 0.075 },
  'claude-3-haiku-20240307': { inputPer1k: 0.00025, outputPer1k: 0.00125 },

  // Google Gemini
  'gemini-1.5-pro': { inputPer1k: 0.00125, outputPer1k: 0.005 },
  'gemini-1.5-flash': { inputPer1k: 0.000075, outputPer1k: 0.0003 },
  'gemini-1.0-pro': { inputPer1k: 0.0005, outputPer1k: 0.0015 },

  // Ollama (local — free)
  llama3: { inputPer1k: 0, outputPer1k: 0 },
  llama2: { inputPer1k: 0, outputPer1k: 0 },
  mistral: { inputPer1k: 0, outputPer1k: 0 },
  mixtral: { inputPer1k: 0, outputPer1k: 0 },
  phi3: { inputPer1k: 0, outputPer1k: 0 },
  gemma: { inputPer1k: 0, outputPer1k: 0 },

  // Embedding models
  'text-embedding-3-small': { inputPer1k: 0.00002, outputPer1k: 0 },
  'nomic-embed-text': { inputPer1k: 0, outputPer1k: 0 },
  'text-embedding-004': { inputPer1k: 0.000025, outputPer1k: 0 },
};

/** Fallback pricing for unknown models (conservative cloud estimate). */
const UNKNOWN_MODEL_PRICING: ModelPricing = { inputPer1k: 0.003, outputPer1k: 0.015 };

// ---------------------------------------------------------------------------
// CostBreaker
// ---------------------------------------------------------------------------

export class CostBreaker {
  /** Accumulated actual spend this session in USD. */
  private spentUsd: number = 0;

  /** Budget cap in USD, loaded from ConfigManager. */
  private budgetUsd: number;

  /**
   * @param configManager - Source of the `budget_usd` cap. Required.
   */
  constructor(configManager: ConfigManager) {
    this.budgetUsd = configManager.getBudgetUsd();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Estimates the cost of a request before execution.
   *
   * @param modelId       - The model ID (e.g., "gpt-4o-mini").
   * @param inputTokens   - Estimated number of input/prompt tokens.
   * @param outputTokens  - Estimated number of output/completion tokens.
   * @returns             Estimated cost in USD.
   */
  estimateCost(modelId: string, inputTokens: number, outputTokens: number): number {
    const pricing = this._getPricing(modelId);
    return (inputTokens / 1000) * pricing.inputPer1k + (outputTokens / 1000) * pricing.outputPer1k;
  }

  /**
   * Records actual token usage after a successful response.
   * Accumulates spend against the session budget.
   *
   * @param modelId       - The model that was used.
   * @param inputTokens   - Actual input tokens consumed.
   * @param outputTokens  - Actual output tokens consumed.
   */
  recordUsage(modelId: string, inputTokens: number, outputTokens: number): void {
    const cost = this.estimateCost(modelId, inputTokens, outputTokens);
    this.spentUsd += cost;
  }

  /**
   * Checks whether the estimated cost of an upcoming request fits within
   * the remaining budget.
   *
   * @param estimatedCost - Cost returned by `estimateCost()`.
   * @returns `{ allowed: true, remaining }` if within budget,
   *          `{ allowed: false, remaining }` if budget would be exceeded.
   */
  checkBudget(estimatedCost: number): { allowed: boolean; remaining: number } {
    const remaining = this.budgetUsd - this.spentUsd;
    const allowed = estimatedCost <= remaining;
    return { allowed, remaining };
  }

  /**
   * Returns the total amount spent this session in USD.
   */
  getSpentUsd(): number {
    return this.spentUsd;
  }

  /**
   * Returns the configured budget cap in USD.
   */
  getBudgetUsd(): number {
    return this.budgetUsd;
  }

  /**
   * Returns the remaining budget in USD.
   */
  getRemainingUsd(): number {
    return this.budgetUsd - this.spentUsd;
  }

  /**
   * Resets the session spend counter. Useful for testing or new session starts.
   */
  resetSpend(): void {
    this.spentUsd = 0;
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  private _getPricing(modelId: string): ModelPricing {
    // Exact match first
    if (MODEL_PRICING[modelId]) return MODEL_PRICING[modelId];

    // Prefix match for variant model IDs (e.g., "claude-3-5-sonnet-20241022" vs "claude-3-5-sonnet-latest")
    for (const [key, pricing] of Object.entries(MODEL_PRICING)) {
      if (modelId.startsWith(key) || key.startsWith(modelId)) {
        return pricing;
      }
    }

    // Unknown model — use conservative fallback and warn
    process.stderr.write(
      `[CostBreaker] Unknown model "${modelId}" — using conservative fallback pricing ($0.003/$0.015 per 1K tokens).\n`
    );
    return UNKNOWN_MODEL_PRICING;
  }
}
