/**
 * RetryManager — Retry counter and history tracker for node execution.
 *
 * Enforces the 1-retry limit (maxRetries=1 by default) per CONTEXT.md decision.
 * Any validation chain failure consumes a retry attempt — including secondary
 * failures such as linting errors after a logic fix.
 *
 * History is tracked per node for injection into the Debugger prompt to
 * prevent repeated hallucination loops.
 */

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

/**
 * A single failed execution attempt for a node.
 * Stored by RetryManager and injected into Debugger prompts to prevent
 * the LLM from repeating the same mistake.
 */
export interface PreviousAttempt {
  /** The file content that was attempted (full source, not a diff). */
  code: string;
  /** The stderr output from the failed validation command. */
  error: string;
  /** The fix/patch that was applied (diff or description). */
  fixApplied: string;
  /** Unix timestamp (ms) when this attempt was recorded. */
  timestamp: number;
}

interface NodeRetryState {
  attemptCount: number;
  history: PreviousAttempt[];
}

// ---------------------------------------------------------------------------
// RetryManager
// ---------------------------------------------------------------------------

/**
 * RetryManager tracks retry attempts per node and enforces the configured
 * maximum retry limit.
 *
 * Design: RetryManager counts ANY validation failure as a consumed attempt,
 * including secondary errors (e.g. linting failure after a logic fix). The
 * entire validation chain must pass for an attempt to be considered successful.
 *
 * Usage:
 *   const rm = new RetryManager();
 *   if (rm.canRetry(nodeId)) {
 *     rm.recordAttempt(nodeId, { code, error, fixApplied, timestamp: Date.now() });
 *     // attempt the fix...
 *   } else {
 *     // escalate to HITL
 *   }
 */
export class RetryManager {
  private readonly maxRetries: number;
  private readonly state: Map<string, NodeRetryState> = new Map();

  /**
   * @param maxRetries Maximum number of auto-fix attempts per node. Default: 1.
   *                   After this many failures the node must be escalated to HITL.
   */
  constructor(maxRetries: number = 1) {
    this.maxRetries = maxRetries;
  }

  /**
   * Returns true if the node has remaining retry attempts (attemptCount < maxRetries).
   * Returns true for nodes that have never been seen (first attempt is always allowed).
   *
   * Note: "canRetry" represents the ability to make an auto-fix attempt after
   * an initial failure — not the initial execution attempt itself.
   */
  canRetry(nodeId: string): boolean {
    const nodeState = this.state.get(nodeId);
    if (!nodeState) {
      // No failed attempts yet — retry is available
      return true;
    }
    return nodeState.attemptCount < this.maxRetries;
  }

  /**
   * Records a failed attempt for the given node.
   * - Increments the attempt counter.
   * - Appends the attempt to the history array for debugger context injection.
   *
   * This should be called whenever a validation chain fails, regardless of
   * whether it was the initial attempt or an auto-fix attempt.
   */
  recordAttempt(nodeId: string, attempt: PreviousAttempt): void {
    const existing = this.state.get(nodeId);
    if (existing) {
      existing.attemptCount++;
      existing.history.push(attempt);
    } else {
      this.state.set(nodeId, {
        attemptCount: 1,
        history: [attempt],
      });
    }
  }

  /**
   * Returns all recorded failed attempts for a node.
   * Used by Debugger to inject failure history into the repair prompt,
   * preventing the LLM from repeating previously failed approaches.
   *
   * Returns an empty array if no attempts have been recorded.
   */
  getHistory(nodeId: string): PreviousAttempt[] {
    return this.state.get(nodeId)?.history ?? [];
  }

  /**
   * Returns the number of failed attempts recorded for a node.
   * Returns 0 for nodes that have never been seen.
   */
  getAttemptCount(nodeId: string): number {
    return this.state.get(nodeId)?.attemptCount ?? 0;
  }

  /**
   * Clears retry state for a node.
   * Used when a node is manually resolved via HITL so it can be retried
   * fresh if re-executed.
   */
  reset(nodeId: string): void {
    this.state.delete(nodeId);
  }

  /**
   * Clears all retry state. Useful for resetting between run sessions.
   */
  resetAll(): void {
    this.state.clear();
  }
}
