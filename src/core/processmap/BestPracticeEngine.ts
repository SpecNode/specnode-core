/**
 * BestPracticeEngine — Three-pass analysis for process maps.
 *
 * Pass 1: Catalog rules (deterministic) — 25+ built-in rules
 * Pass 2: Pattern analysis (deterministic) — Structural anti-patterns
 * Pass 3: LLM inference (Tier 2) — Domain-specific suggestions
 *
 * Pass 3 is optional and controlled by the `useLLM` flag.
 */

import type { ProcessMap, ProcessSuggestion, SuggestionCategory, SuggestionPriority } from './types.js';
import { BEST_PRACTICE_CATALOG, resetSuggestionCounter } from './best-practice-catalog.js';

// ---------------------------------------------------------------------------
// BestPracticeEngine
// ---------------------------------------------------------------------------

export class BestPracticeEngine {
  /**
   * Run all three passes and return combined suggestions.
   *
   * @param map - The ProcessMap to analyze
   * @param useLLM - Whether to run the LLM inference pass (default: false)
   * @param llmCallback - Optional callback for LLM pass (inject dependency)
   */
  async analyze(
    map: ProcessMap,
    useLLM = false,
    llmCallback?: (map: ProcessMap) => Promise<ProcessSuggestion[]>
  ): Promise<ProcessSuggestion[]> {
    resetSuggestionCounter();
    const suggestions: ProcessSuggestion[] = [];

    // Pass 1: Catalog rules
    const catalogSuggestions = this.runCatalogPass(map);
    suggestions.push(...catalogSuggestions);

    // Pass 2: Pattern analysis
    const patternSuggestions = this.runPatternPass(map);
    suggestions.push(...patternSuggestions);

    // Pass 3: LLM inference (optional)
    if (useLLM && llmCallback) {
      try {
        const llmSuggestions = await llmCallback(map);
        suggestions.push(...llmSuggestions);
      } catch {
        // LLM pass is best-effort — don't fail the analysis
      }
    }

    // Deduplicate by rule_id
    return this._dedup(suggestions);
  }

  /**
   * Pass 1: Run all catalog rules.
   */
  runCatalogPass(map: ProcessMap): ProcessSuggestion[] {
    const suggestions: ProcessSuggestion[] = [];
    for (const rule of BEST_PRACTICE_CATALOG) {
      // Catalog rules include both "catalog" rules and "pattern" rules
      // Pattern rules have ids starting with PAT-
      if (rule.id.startsWith('PAT-')) continue;
      try {
        const results = rule.predicate(map);
        suggestions.push(...results);
      } catch {
        // Individual rule failure doesn't block others
      }
    }
    return suggestions;
  }

  /**
   * Pass 2: Run structural anti-pattern rules.
   */
  runPatternPass(map: ProcessMap): ProcessSuggestion[] {
    const suggestions: ProcessSuggestion[] = [];
    for (const rule of BEST_PRACTICE_CATALOG) {
      if (!rule.id.startsWith('PAT-')) continue;
      try {
        const results = rule.predicate(map);
        suggestions.push(...results);
      } catch {
        // Individual rule failure doesn't block others
      }
    }
    return suggestions;
  }

  /**
   * Get catalog rule count for reporting.
   */
  getCatalogRuleCount(): number {
    return BEST_PRACTICE_CATALOG.length;
  }

  /**
   * Filter suggestions by category and/or minimum priority.
   */
  filterSuggestions(
    suggestions: ProcessSuggestion[],
    opts?: { category?: SuggestionCategory; minPriority?: SuggestionPriority }
  ): ProcessSuggestion[] {
    let filtered = [...suggestions];

    if (opts?.category) {
      filtered = filtered.filter(s => s.category === opts.category);
    }

    if (opts?.minPriority) {
      const priorityOrder: Record<SuggestionPriority, number> = {
        critical: 0,
        high: 1,
        medium: 2,
        low: 3,
      };
      const threshold = priorityOrder[opts.minPriority];
      filtered = filtered.filter(s => priorityOrder[s.priority] <= threshold);
    }

    return filtered;
  }

  /**
   * Accept or dismiss a suggestion by ID.
   */
  updateSuggestionStatus(
    map: ProcessMap,
    suggestionId: string,
    status: 'accepted' | 'dismissed'
  ): boolean {
    const suggestion = map.suggestions.find(s => s.id === suggestionId);
    if (!suggestion) return false;
    suggestion.status = status;
    return true;
  }

  // -----------------------------------------------------------------------
  // Private
  // -----------------------------------------------------------------------

  private _dedup(suggestions: ProcessSuggestion[]): ProcessSuggestion[] {
    const seen = new Set<string>();
    return suggestions.filter(s => {
      const key = s.rule_id ?? s.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
}
