/**
 * StrictValidator — Enforces abstract field quality rules on plan nodes.
 *
 * Three rules:
 *   1. Substance Floor  — abstract must be 60-300 characters.
 *   2. Noise Filter     — abstract must not start with filler phrases.
 *   3. Fuzzy Barrier    — abstract must not be >70% similar to the node title.
 *
 * A missing or empty abstract is rejected immediately with "Missing abstract".
 */

import type { PlanNodeSchema } from './schema.js';
import { similarity } from '../../utils/string.js';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ValidationResult {
  nodeId: string;
  passed: boolean;
  errors: string[];
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const NOISE_PREFIXES = /^(This task involves|The purpose of this node is|In this step, we will|I will now)/i;

const SUBSTANCE_MIN = 60;
const SUBSTANCE_MAX = 300;
const FUZZY_MAX_SIMILARITY = 0.70;

// ---------------------------------------------------------------------------
// StrictValidator
// ---------------------------------------------------------------------------

export class StrictValidator {
  /**
   * Validate all nodes and return one ValidationResult per node.
   */
  validate(nodes: PlanNodeSchema[]): ValidationResult[] {
    return nodes.map((node) => this._validateOne(node));
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private _validateOne(node: PlanNodeSchema): ValidationResult {
    const errors: string[] = [];
    const abs = node.abstract;

    // Guard: missing or empty abstract
    if (!abs) {
      return { nodeId: node.id, passed: false, errors: ['Missing abstract'] };
    }

    const len = abs.length;

    // Rule 1 — Substance Floor / Ceiling
    if (len < SUBSTANCE_MIN) {
      errors.push(`Substance floor not met (${len}/${SUBSTANCE_MIN} chars)`);
    } else if (len > SUBSTANCE_MAX) {
      errors.push(`Substance ceiling exceeded (${len}/${SUBSTANCE_MAX} chars)`);
    }

    // Rule 2 — Noise Filter
    if (NOISE_PREFIXES.test(abs)) {
      errors.push('Noise filter failed (abstract starts with a forbidden filler phrase)');
    }

    // Rule 3 — Fuzzy Barrier
    const sim = similarity(abs.toLowerCase(), node.title.toLowerCase());
    if (sim > FUZZY_MAX_SIMILARITY) {
      const pct = Math.round(sim * 100);
      errors.push(`Fuzzy barrier failed (${pct}% similar to title, max 70%)`);
    }

    return {
      nodeId: node.id,
      passed: errors.length === 0,
      errors,
    };
  }
}
