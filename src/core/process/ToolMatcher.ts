/**
 * ToolMatcher — Validates intent steps against real MCP tool inventory.
 *
 * Deterministic validation (no LLM calls):
 * 1. Exact match on suggested server + tool name
 * 2. Fuzzy match on same server [H:C4-3]
 * 3. Cross-server lookup when tool not found on suggested server
 * 4. Mark unmatched if tool not found anywhere
 *
 * Fuzzy matching [H:C4-3]: normalize both names (lowercase, remove hyphens
 * and underscores), then check if either normalized string contains the other
 * as a substring. No Levenshtein distance, no stemming.
 */

import type { AdaptedTool } from '../connectivity/mcp/ToolAdapter.js';
import type { IntentStep, ToolMatch } from './types.js';

export class ToolMatcher {
  /**
   * Match intent steps against real MCP tools.
   */
  matchTools(steps: IntentStep[], serverToolMap: Map<string, AdaptedTool[]>): ToolMatch[] {
    return steps.map((step) => this._matchSingle(step, serverToolMap));
  }

  /**
   * Compute match statistics.
   */
  static summarize(matches: ToolMatch[]): { total: number; matched: number; unmatched: number; matchRate: number } {
    const total = matches.length;
    const matched = matches.filter((m) => m.matched).length;
    return {
      total,
      matched,
      unmatched: total - matched,
      matchRate: total === 0 ? 0 : matched / total,
    };
  }

  private _matchSingle(step: IntentStep, serverToolMap: Map<string, AdaptedTool[]>): ToolMatch {
    // 1. Exact match on suggested server
    const serverTools = serverToolMap.get(step.suggested_server);
    if (serverTools) {
      const exactMatch = serverTools.find((t) => t.name === step.suggested_tool);
      if (exactMatch) {
        return { intent_step: step, matched: true, tool_name: exactMatch.name, server_name: step.suggested_server, errors: [] };
      }

      // 2. Fuzzy match on same server
      const fuzzyMatch = serverTools.find((t) => this._fuzzyEqual(t.name, step.suggested_tool));
      if (fuzzyMatch) {
        return { intent_step: step, matched: true, tool_name: fuzzyMatch.name, server_name: step.suggested_server, errors: [] };
      }
    }

    // 3. Cross-server lookup
    for (const [serverName, tools] of serverToolMap) {
      if (serverName === step.suggested_server) continue;

      const exactMatch = tools.find((t) => t.name === step.suggested_tool);
      if (exactMatch) {
        return { intent_step: step, matched: true, tool_name: exactMatch.name, server_name: serverName, errors: [] };
      }

      const fuzzyMatch = tools.find((t) => this._fuzzyEqual(t.name, step.suggested_tool));
      if (fuzzyMatch) {
        return { intent_step: step, matched: true, tool_name: fuzzyMatch.name, server_name: serverName, errors: [] };
      }
    }

    // 4. Unmatched
    return {
      intent_step: step,
      matched: false,
      tool_name: null,
      server_name: null,
      errors: [`No MCP tool found matching "${step.suggested_tool}" on any connected server.`],
    };
  }

  /**
   * Fuzzy name matching [H:C4-3]:
   * Normalize both (lowercase, remove hyphens/underscores), check substring containment.
   */
  private _fuzzyEqual(actual: string, suggested: string): boolean {
    const normalize = (s: string) => s.toLowerCase().replace(/[-_]/g, '');
    const a = normalize(actual);
    const b = normalize(suggested);
    return a.includes(b) || b.includes(a);
  }
}
