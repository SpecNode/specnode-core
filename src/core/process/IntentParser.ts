/**
 * IntentParser — Converts natural language to structured WorkflowIntent via LLM.
 *
 * Uses LLMRouter.executeObject() with Tier 2 (BEST_BALANCED) and a Zod schema
 * to parse user descriptions into ordered MCP tool call steps.
 *
 * Budget enforcement is inherited from LLMRouter's CostBreaker integration —
 * no separate budget tracking needed. [H:C5-2]
 */

import { z } from 'zod';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { AdaptedTool } from '../connectivity/mcp/ToolAdapter.js';
import type { WorkflowIntent, IntentStep } from './types.js';

/** Maximum number of tools to include in the LLM prompt. */
const MAX_TOOLS_IN_PROMPT = 50;

/** Stop words to exclude from keyword matching. [H:C1-3] */
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this',
  'then', 'when', 'will', 'are', 'was', 'has', 'have', 'been',
  'not', 'but', 'all', 'can',
]);

/** Zod schema for LLM structured output. */
const WorkflowIntentSchema = z.object({
  description: z.string(),
  steps: z.array(z.object({
    name: z.string(),
    suggested_tool: z.string(),
    suggested_server: z.string(),
    suggested_parameters: z.record(z.unknown()),
    confidence: z.enum(['high', 'medium', 'low', 'unresolved']),
    alternatives: z.array(z.string()),
  })),
});

const SYSTEM_PROMPT = `You are a workflow composition engine. Given a user's natural language description of a task and a list of available MCP tools, decompose the task into sequential steps. Each step should map to exactly one MCP tool call.

For each step, provide:
- name: A human-readable step name
- suggested_tool: The MCP tool name to use
- suggested_server: The MCP server that provides the tool
- suggested_parameters: The parameters to pass (use "<REQUIRED: description>" for values the user must provide)
- confidence: How confident you are in the tool match (high/medium/low/unresolved)
- alternatives: Alternative tool names if confidence is not high

Return a JSON object with "description" (refined description) and "steps" (ordered array).`;

export class IntentParser {
  private readonly llmRouter: LLMRouter;

  constructor(llmRouter: LLMRouter) {
    this.llmRouter = llmRouter;
  }

  /**
   * Parse a natural language description into a structured WorkflowIntent.
   * [H:C1-4] No availableTools parameter — builds inventory from serverToolMap only.
   * [H:C5-2] Budget enforcement inherited from LLMRouter's CostBreaker.
   *
   * @param description - Natural language description of the workflow.
   * @param serverToolMap - Map of server names to their available tools.
   * @returns Structured WorkflowIntent with ordered steps.
   * @throws Error with enriched message on LLM failure [H:C5-1].
   */
  async parseIntent(
    description: string,
    serverToolMap: Map<string, AdaptedTool[]>,
  ): Promise<WorkflowIntent> {
    const allTools: Array<{ server: string; tool: AdaptedTool }> = [];
    for (const [server, tools] of serverToolMap) {
      for (const tool of tools) {
        allTools.push({ server, tool });
      }
    }

    const selectedTools = allTools.length > MAX_TOOLS_IN_PROMPT
      ? this._filterByRelevance(description, allTools)
      : allTools;

    const toolInventory = selectedTools
      .map((t) => `- server: "${t.server}", tool: "${t.tool.name}", description: "${t.tool.description}"`)
      .join('\n');

    const prompt = `User request: "${description}"\n\nAvailable MCP tools:\n${toolInventory}\n\nDecompose this request into sequential MCP tool call steps.`;

    try {
      const result = await this.llmRouter.executeObject(
        2,
        prompt,
        WorkflowIntentSchema,
        { systemPrompt: SYSTEM_PROMPT },
      );
      return result.object as WorkflowIntent;
    } catch (err) {
      throw new Error(
        `IntentParser: LLM call failed — check network connectivity and budget limits. Original error: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Filter tools by keyword relevance to the user description.
   * [H:C1-3] Uses stop-word filtering to prevent common English words from polluting matches.
   */
  _filterByRelevance(
    description: string,
    tools: Array<{ server: string; tool: AdaptedTool }>,
  ): Array<{ server: string; tool: AdaptedTool }> {
    const keywords = description
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w));

    const scored = tools.map((entry) => {
      const text = `${entry.tool.name} ${entry.tool.description}`.toLowerCase();
      const score = keywords.reduce((sum, kw) => sum + (text.includes(kw) ? 1 : 0), 0);
      return { entry, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, MAX_TOOLS_IN_PROMPT).map((s) => s.entry);
  }
}
