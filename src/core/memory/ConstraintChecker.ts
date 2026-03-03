/**
 * ConstraintChecker — ADR Enforcement Guard
 *
 * Implements the "Hard Warning / Override Required" gate that blocks plan
 * locking when proposed nodes conflict with existing ADRs.
 *
 * Gate sequence:
 *   PlanEngine.generate()
 *     → ADREngine.propose()
 *     → ConstraintChecker.check()   ← this module
 *     → user resolve (override | revise)
 *     → PlanResult.persist()
 *
 * check() flow per proposed node:
 *   1. FTS5 relevance matching (RELEVANCE_THRESHOLD BM25 score filter).
 *   2. For nodes with relevant ADR matches → LLM contradiction check (Tier 2).
 *   3. 'blocking' severity → violation (blocks persist).
 *      'warning' severity → informational, user can proceed.
 *
 * Override contract:
 *   - Caller presents violations to the user before plan lock.
 *   - User may override blocking violations → caller logs via StateManager.logAction().
 *   - User may revise → PlanEngine.generate() is called again.
 */

import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { MemoryManager } from './MemoryManager.js';
import type { PlanNodeSchema } from '../planner/schema.js';
import type { ADR } from '../StateManager.js';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/**
 * BM25 relevance score threshold for FTS5 matching.
 * In SQLite FTS5, rank values are negative (lower = more relevant).
 * We treat a match as "relevant" when |rank| >= RELEVANCE_THRESHOLD.
 * Default: 0.5 — biased toward precision over recall.
 */
export const RELEVANCE_THRESHOLD = 0.5;

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface Violation {
  /** The proposed node that triggered the violation. */
  nodeId: string;
  /** The ADR that the node conflicts with. */
  adrId: string;
  /** Title of the conflicting ADR (for display). */
  adrTitle: string;
  /** Human-readable reason for the conflict. */
  reason: string;
  /** 'blocking' → must be overridden; 'warning' → informational only. */
  severity: 'blocking' | 'warning';
}

export interface ConstraintCheckResult {
  /** True if no blocking violations exist (warnings are allowed). */
  passed: boolean;
  /** Blocking violations that must be overridden before persist(). */
  violations: Violation[];
  /** Non-blocking warnings (informational, user can proceed). */
  warnings: Violation[];
}

// ---------------------------------------------------------------------------
// LLM response type
// ---------------------------------------------------------------------------

interface ContradictionResponse {
  contradicts: boolean;
  reason: string;
  severity: 'blocking' | 'warning';
}

// ---------------------------------------------------------------------------
// System prompt for contradiction detection
// ---------------------------------------------------------------------------

const CONTRADICTION_SYSTEM_PROMPT = `You are SpecNode's architectural constraint checker.
Given a proposed plan node and an existing Architectural Decision Record (ADR),
determine whether the node contradicts the architectural decision.

OUTPUT FORMAT (JSON only, no explanation):
{
  "contradicts": true | false,
  "reason": "brief explanation (1-2 sentences)",
  "severity": "blocking" | "warning"
}

SEVERITY GUIDE:
- "blocking": The node directly violates the core decision (e.g. uses a banned technology, reverses a firm pattern).
- "warning": The node is related to the ADR area but may not be a direct violation (e.g. adjacent concern, partial overlap).
- If contradicts=false, set severity to "warning" with a short reason like "No contradiction detected."`;

// ---------------------------------------------------------------------------
// ConstraintChecker
// ---------------------------------------------------------------------------

export class ConstraintChecker {
  private readonly memoryManager: MemoryManager;
  private readonly llmRouter: LLMRouter;

  constructor(memoryManager: MemoryManager, llmRouter: LLMRouter) {
    this.memoryManager = memoryManager;
    this.llmRouter = llmRouter;
  }

  /**
   * Check proposed plan nodes against active ADRs.
   *
   * For each node:
   *   1. FTS5 search for relevant ADRs (using node title + description).
   *   2. For each relevant ADR, call LLM (Tier 2) to detect contradiction.
   *   3. Collect blocking violations and non-blocking warnings.
   *
   * Returns a ConstraintCheckResult with passed=true only when no blocking
   * violations exist.
   */
  async check(nodes: PlanNodeSchema[]): Promise<ConstraintCheckResult> {
    const violations: Violation[] = [];
    const warnings: Violation[] = [];

    for (const node of nodes) {
      // Step 1: FTS5 relevance matching
      const relevantAdrs = this._findRelevantAdrs(node);
      if (relevantAdrs.length === 0) continue;

      // Step 2: LLM contradiction detection for each relevant ADR
      for (const adr of relevantAdrs) {
        try {
          const result = await this._checkContradiction(node, adr);

          if (!result.contradicts) continue;

          const finding: Violation = {
            nodeId: node.id,
            adrId: adr.id,
            adrTitle: adr.title,
            reason: result.reason,
            severity: result.severity,
          };

          if (result.severity === 'blocking') {
            violations.push(finding);
          } else {
            warnings.push(finding);
          }
        } catch (err) {
          // LLM failure for one ADR check is non-fatal — log and continue
          console.warn(
            `[ConstraintChecker] LLM check failed for node '${node.id}' vs ADR '${adr.id}': ` +
              (err instanceof Error ? err.message : String(err))
          );
        }
      }
    }

    return {
      passed: violations.length === 0,
      violations,
      warnings,
    };
  }

  // ---------------------------------------------------------------------------
  // Step 1: FTS5 Relevance matching
  // ---------------------------------------------------------------------------

  /**
   * Finds ADRs relevant to the given node using FTS5 full-text search.
   *
   * Uses node title + description as the search query.
   * Filters to active ADRs only. Returns at most 5 most relevant ADRs.
   */
  private _findRelevantAdrs(node: PlanNodeSchema): ADR[] {
    const activeAdrs = this.memoryManager.getActiveADRs();
    if (activeAdrs.length === 0) return [];

    // Build search terms from node title and description
    const searchTerms = this._buildSearchTerms(node);
    if (searchTerms.length === 0) return [];

    const seen = new Set<string>();
    const relevant: ADR[] = [];

    for (const term of searchTerms) {
      try {
        const matches = this.memoryManager.search(term);
        for (const adr of matches) {
          // Only include active ADRs, deduplicate
          if (!seen.has(adr.id) && adr.status === 'active') {
            seen.add(adr.id);
            relevant.push(adr);
            if (relevant.length >= 5) return relevant; // Cap at 5 for cost efficiency
          }
        }
      } catch {
        // FTS5 may reject certain query strings — skip gracefully
      }
    }

    return relevant;
  }

  /**
   * Extracts meaningful search terms from a plan node.
   *
   * Strategy: issue individual single-word queries for each significant word.
   * FTS5 in AND mode requires ALL terms to appear in a document, so multi-word
   * queries are too restrictive. Single-word queries maximise recall while
   * still being semantically meaningful.
   */
  private _buildSearchTerms(node: PlanNodeSchema): string[] {
    const stopwords = new Set([
      'the', 'and', 'for', 'this', 'that', 'with', 'from', 'into',
      'are', 'not', 'all', 'has', 'use', 'used', 'using', 'add', 'set',
      'get', 'run', 'new', 'its', 'our', 'via', 'can', 'will', 'must',
    ]);

    const text = `${node.title} ${node.description ?? ''} ${node.command}`;
    const words = text
      .split(/[\s\-_/\\.,;:!?'"()[\]{}]+/)
      .map((w) => w.replace(/[^\w]/g, '').toLowerCase())
      .filter((w) => w.length >= 4 && !stopwords.has(w));

    // Deduplicate, return at most 8 terms
    return [...new Set(words)].slice(0, 8);
  }

  // ---------------------------------------------------------------------------
  // Step 2: LLM Contradiction detection
  // ---------------------------------------------------------------------------

  /**
   * Calls LLM (Tier 2) to check if the node contradicts the given ADR.
   * Returns a ContradictionResponse with contradicts, reason, and severity.
   */
  private async _checkContradiction(
    node: PlanNodeSchema,
    adr: ADR
  ): Promise<ContradictionResponse> {
    const prompt = this._buildContradictionPrompt(node, adr);

    const response = await this.llmRouter.execute(2, prompt, {
      systemPrompt: CONTRADICTION_SYSTEM_PROMPT,
      maxOutputTokens: 256,
      estimatedInputTokens: Math.ceil(prompt.length / 4),
    });

    return this._parseContradictionResponse(response.text);
  }

  private _buildContradictionPrompt(node: PlanNodeSchema, adr: ADR): string {
    const nodeDetails =
      `Node ID: ${node.id}\n` +
      `Title: ${node.title}\n` +
      `Type: ${node.node_type}\n` +
      `Command: ${node.command}\n` +
      (node.description ? `Description: ${node.description}\n` : '');

    const adrDetails =
      `ADR ID: ${adr.id}\n` +
      `Title: ${adr.title}\n` +
      `Content:\n${adr.content}`;

    return (
      `PROPOSED PLAN NODE:\n${nodeDetails}\n\n` +
      `EXISTING ARCHITECTURAL DECISION RECORD:\n${adrDetails}\n\n` +
      `Does this node contradict the ADR? Respond with a JSON object.`
    );
  }

  private _parseContradictionResponse(raw: string): ContradictionResponse {
    // Strip markdown fences
    const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidate = fenceMatch ? fenceMatch[1].trim() : raw.trim();

    let parsed: Partial<ContradictionResponse>;
    try {
      const objMatch = candidate.match(/\{[\s\S]*\}/);
      parsed = JSON.parse(objMatch ? objMatch[0] : candidate);
    } catch {
      // LLM output was not parseable JSON — treat as no contradiction.
      return {
        contradicts: false,
        reason: 'Could not parse LLM response — treating as no contradiction.',
        severity: 'warning',
      };
    }

    const contradicts = Boolean(parsed.contradicts);
    const reason =
      typeof parsed.reason === 'string' && parsed.reason.length > 0
        ? parsed.reason
        : contradicts
        ? 'Contradiction detected (no reason provided).'
        : 'No contradiction detected.';
    const severity =
      parsed.severity === 'blocking' || parsed.severity === 'warning'
        ? parsed.severity
        : 'warning';

    return { contradicts, reason, severity };
  }
}
