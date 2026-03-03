/**
 * ADREngine — Decision Detection & Lifecycle
 *
 * Proactively detects architectural decisions during planning and manages
 * the full ADR lifecycle (propose, supersede, archive).
 *
 * Pipeline:
 *   1. Rule-based pre-filter: tag architecturally significant nodes.
 *   2. LLM (Tier 2): generate ADR drafts for significant nodes.
 *   3. Return proposals for CLI confirmation before locking.
 *
 * Supersession flow:
 *   - supersede(oldId, newAdr): creates a new ADR, marks the old one
 *     as 'superseded'. Superseded ADRs remain on disk/DB for history.
 */

import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { MemoryManager } from './MemoryManager.js';
import type { PlanNodeSchema } from '../planner/schema.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ADRConflict {
  adrId: string;
  adrTitle: string;
  reason: string;
}

export interface ADRProposal {
  /** Title for the proposed ADR. */
  title: string;
  /** Full ADR content in Context/Decision/Consequences format. */
  content: string;
  /** The node that triggered this proposal. */
  sourceNodeId: string;
  /** If the node conflicts with an existing ADR, details are here. */
  conflict?: ADRConflict;
}

// ---------------------------------------------------------------------------
// Heuristics
// ---------------------------------------------------------------------------

/** Keywords indicating a new dependency introduction. */
const DEP_KEYWORDS = ['npm install', 'yarn add', 'pnpm add', 'require(', 'import '];

/** Keywords indicating schema/migration changes. */
const SCHEMA_KEYWORDS = ['schema', 'migration', 'migrate', 'table', 'column', 'database', 'db'];

/** Keywords indicating state management pattern changes. */
const STATE_KEYWORDS = ['store', 'state', 'context', 'reducer', 'cache', 'redis', 'memcache', 'session'];

/** Keywords indicating API contract changes. */
const API_KEYWORDS = ['endpoint', 'route', 'api', 'protocol', 'interface', 'webhook', 'graphql', 'rest'];

function matchesKeywords(text: string, keywords: string[]): boolean {
  const lower = text.toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
}

/**
 * Returns true if the node is architecturally significant according to
 * rule-based heuristics (new deps, schema changes, state patterns, API contracts).
 */
function isArchitecturallySignificant(node: PlanNodeSchema): boolean {
  const searchText = `${node.title} ${node.description ?? ''} ${node.command}`;
  return (
    matchesKeywords(searchText, DEP_KEYWORDS) ||
    matchesKeywords(searchText, SCHEMA_KEYWORDS) ||
    matchesKeywords(searchText, STATE_KEYWORDS) ||
    matchesKeywords(searchText, API_KEYWORDS)
  );
}

// ---------------------------------------------------------------------------
// LLM prompt helpers
// ---------------------------------------------------------------------------

const ADR_SYSTEM_PROMPT = `You are SpecNode's architectural decision recorder.
Given a development node and the project's existing ADRs, you must:
1. If the node introduces a new architectural decision, propose an ADR in standard format.
2. If the node CONTRADICTS an existing ADR, flag it with the conflicting ADR's id.

OUTPUT FORMAT (JSON only, no explanation):
{
  "propose": true | false,
  "title": "ADR title (if propose=true)",
  "content": "## Context\\n...\\n\\n## Decision\\n...\\n\\n## Consequences\\n...",
  "conflict": {
    "adrId": "existing-adr-id",
    "adrTitle": "existing adr title",
    "reason": "why this contradicts the existing decision"
  } | null
}`;

function buildAdrPrompt(node: PlanNodeSchema, existingAdrs: Array<{ id: string; title: string; content: string }>): string {
  const nodeDetails =
    `Node ID: ${node.id}\n` +
    `Title: ${node.title}\n` +
    `Type: ${node.node_type}\n` +
    `Command: ${node.command}\n` +
    (node.description ? `Description: ${node.description}\n` : '');

  const adrContext =
    existingAdrs.length > 0
      ? existingAdrs.map((a) => `[${a.id}] ${a.title}\n${a.content}`).join('\n\n---\n\n')
      : 'No existing ADRs.';

  return (
    `NODE TO EVALUATE:\n${nodeDetails}\n\n` +
    `EXISTING ARCHITECTURAL DECISIONS:\n${adrContext}\n\n` +
    `Evaluate the node and respond with a JSON object as specified.`
  );
}

// ---------------------------------------------------------------------------
// ADREngine
// ---------------------------------------------------------------------------

export class ADREngine {
  private readonly memoryManager: MemoryManager;
  private readonly llmRouter: LLMRouter;

  constructor(memoryManager: MemoryManager, llmRouter: LLMRouter) {
    this.memoryManager = memoryManager;
    this.llmRouter = llmRouter;
  }

  /**
   * Propose ADRs for architecturally significant nodes.
   *
   * 1. Pre-filter: apply heuristics to identify candidate nodes.
   * 2. For each candidate: call LLM (Tier 2) to generate a proposal.
   * 3. Return all proposals (including conflict flags).
   */
  async propose(nodes: PlanNodeSchema[]): Promise<ADRProposal[]> {
    const candidates = nodes.filter(isArchitecturallySignificant);
    if (candidates.length === 0) return [];

    const activeAdrs = this.memoryManager.getActiveADRs();
    const proposals: ADRProposal[] = [];

    for (const node of candidates) {
      try {
        const proposal = await this._evaluateNode(node, activeAdrs);
        if (proposal) {
          proposals.push(proposal);
        }
      } catch (err) {
        // LLM failure for one node should not abort the whole batch
        console.warn(
          `[ADREngine] Failed to evaluate node '${node.id}': ` +
            (err instanceof Error ? err.message : String(err))
        );
      }
    }

    return proposals;
  }

  /**
   * Supersede an existing ADR with a new one.
   *
   * Creates the new ADR, marks the old one as 'superseded'.
   * Returns the new ADR's id.
   */
  async supersede(
    oldAdrId: string,
    newAdr: { title: string; content: string }
  ): Promise<string> {
    // Create new ADR first
    const newId = await this.memoryManager.createADR(newAdr.title, newAdr.content);

    // Mark old ADR as superseded via MemoryManager's public API
    this.memoryManager.supersedeADR(oldAdrId, newId);

    return newId;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async _evaluateNode(
    node: PlanNodeSchema,
    activeAdrs: Array<{ id: string; title: string; content: string }>
  ): Promise<ADRProposal | null> {
    const prompt = buildAdrPrompt(node, activeAdrs);

    const response = await this.llmRouter.execute(2, prompt, {
      systemPrompt: ADR_SYSTEM_PROMPT,
      maxOutputTokens: 1024,
      estimatedInputTokens: Math.ceil(prompt.length / 4),
    });

    return this._parseAdrResponse(response.text, node);
  }

  private _parseAdrResponse(
    raw: string,
    node: PlanNodeSchema
  ): ADRProposal | null {
    // Strip markdown fences
    const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidate = fenceMatch ? fenceMatch[1].trim() : raw.trim();

    let parsed: {
      propose?: boolean;
      title?: string;
      content?: string;
      conflict?: { adrId: string; adrTitle: string; reason: string } | null;
    };

    try {
      // Find first JSON object in the text
      const objMatch = candidate.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(objMatch ? objMatch[0] : candidate);
    } catch {
      // LLM produced non-JSON — treat as "no proposal"
      return null;
    }

    if (!parsed.propose && !parsed.conflict) return null;

    return {
      title: parsed.title ?? `ADR for node: ${node.title}`,
      content:
        parsed.content ??
        `## Context\n\nNode '${node.id}' introduces an architectural decision.\n\n` +
          `## Decision\n\n(Please document the decision here.)\n\n` +
          `## Consequences\n\n(Please document the consequences here.)`,
      sourceNodeId: node.id,
      conflict: parsed.conflict
        ? {
            adrId: parsed.conflict.adrId,
            adrTitle: parsed.conflict.adrTitle,
            reason: parsed.conflict.reason,
          }
        : undefined,
    };
  }
}
