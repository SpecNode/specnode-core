/**
 * ContextRetriever — Semantic search with token budget enforcement.
 *
 * Wraps EmbeddingManager.searchAll() with greedy token budget accumulation
 * and at-least-one result guarantee.
 */

import type { EmbeddingManager } from './EmbeddingManager.js';
import type { StateManager } from '../StateManager.js';
import type { RetrievalResult, RetrievalOptions, RetrievalResponse } from './types.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_TOP_K = 10;
const DEFAULT_TOKEN_BUDGET = 4000;
const MAX_TOKEN_BUDGET = 8000;

// ---------------------------------------------------------------------------
// ContextRetriever
// ---------------------------------------------------------------------------

export class ContextRetriever {
  private readonly embeddingManager: EmbeddingManager;

  constructor(opts: { embeddingManager: EmbeddingManager }) {
    this.embeddingManager = opts.embeddingManager;
  }

  async retrieve(query: string, options?: RetrievalOptions): Promise<RetrievalResponse> {
    if (!this.embeddingManager.isAvailable()) {
      return { results: [], totalAvailable: 0, totalTokens: 0, budgetUsed: 0 };
    }

    const queryVector = await this.embeddingManager.embed(query);
    const topK = options?.topK ?? DEFAULT_TOP_K;
    const tokenBudget = Math.min(options?.tokenBudget ?? DEFAULT_TOKEN_BUDGET, MAX_TOKEN_BUDGET);

    const allResults = await this.embeddingManager.searchAll(queryVector, { ...options, topK });

    // Greedy token budget accumulation
    let cumulativeTokens = 0;
    const budgetedResults: RetrievalResult[] = [];

    for (const result of allResults) {
      if (cumulativeTokens + result.token_count <= tokenBudget) {
        budgetedResults.push(result);
        cumulativeTokens += result.token_count;
      }
      // Skip but keep iterating — a smaller subsequent result might fit
    }

    // At-least-one guarantee (deliberate usability exception)
    if (budgetedResults.length === 0 && allResults.length > 0) {
      budgetedResults.push(allResults[0]);
      cumulativeTokens = allResults[0].token_count;
      process.stderr.write(
        `Warning: First result (${allResults[0].token_count} tokens) exceeds budget (${tokenBudget}). Returning anyway for usability.\n`
      );
    }

    return {
      results: budgetedResults,
      totalAvailable: allResults.length,
      totalTokens: cumulativeTokens,
      budgetUsed: tokenBudget,
    };
  }

  async retrieveForPhase(phaseNumber: number, options?: Omit<RetrievalOptions, 'phaseRange'>): Promise<RetrievalResponse> {
    const syntheticQuery = `phase ${phaseNumber} context decisions lessons`;
    return this.retrieve(syntheticQuery, {
      ...options,
      phaseRange: { min: phaseNumber, max: phaseNumber },
    });
  }

  isAvailable(): boolean {
    return this.embeddingManager.isAvailable();
  }

  formatResults(response: RetrievalResponse): string {
    const lines: string[] = [];
    lines.push(`Found ${response.results.length} relevant chunks (${response.totalTokens} tokens, budget: ${response.budgetUsed})\n`);

    for (const result of response.results) {
      lines.push(`--- [${result.score.toFixed(2)}] ${result.heading_path} ---`);
      lines.push(`Source: ${result.source_file} @ ${result.heading_path}`);
      const preview = result.content.length > 300 ? result.content.slice(0, 300) + '...' : result.content;
      lines.push(`> ${preview}\n`);
    }

    if (response.totalAvailable > response.results.length) {
      lines.push(`(${response.totalAvailable - response.results.length} more results below budget -- use --all to see all)`);
    }

    return lines.join('\n');
  }

  computeTotalTokens(results: RetrievalResult[]): number {
    return results.reduce((sum, r) => sum + r.token_count, 0);
  }

  static getStalenessInfo(stateManager: StateManager): { lastIndexAt: string | null; ageMs: number } {
    const lastIndexAt = stateManager.getVectorMetadata('last_index_at');
    if (lastIndexAt === null) {
      return { lastIndexAt: null, ageMs: Infinity };
    }
    const ageMs = Date.now() - new Date(lastIndexAt).getTime();
    return { lastIndexAt, ageMs };
  }
}
