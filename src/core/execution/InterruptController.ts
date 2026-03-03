import { EventEmitter } from 'events';

export type InterruptReason = 'user' | 'timeout' | 'budget' | 'policy' | 'redirect';

export interface InterruptEvent {
  reason: InterruptReason;
  message: string;
  timestamp: string;
  /** If reason is 'redirect', the target to redirect execution to. */
  redirectTarget?: RedirectTarget;
}

export interface RedirectTarget {
  /** Type of redirect: switch to a different node, phase, or abort entirely. */
  type: 'node' | 'phase' | 'abort';
  /** The ID of the target node or phase (not used for 'abort'). */
  targetId?: string;
  /** Optional context to pass to the redirect target. */
  context?: Record<string, unknown>;
}

export interface InterruptControllerOptions {
  /** Maximum number of interrupt events to retain in history. Default: 100. */
  maxHistory?: number;
}

/**
 * InterruptController manages cancellation and redirection of running operations.
 *
 * Built on AbortController for native integration with fetch, streams, and
 * any API accepting AbortSignal. Extends with:
 * - Typed interrupt reasons (user, timeout, budget, policy, redirect)
 * - Redirect targeting (re-route execution to a different node/phase)
 * - Event emission for observers (logging, telemetry)
 * - Interrupt history for audit trails
 * - Nested controller hierarchy (child inherits parent abort)
 */
export class InterruptController extends EventEmitter {
  private abortController: AbortController;
  private history: InterruptEvent[] = [];
  private readonly maxHistory: number;
  private children: Set<InterruptController> = new Set();
  private parentCleanup?: () => void;

  constructor(options: InterruptControllerOptions = {}) {
    super();
    this.maxHistory = options.maxHistory ?? 100;
    this.abortController = new AbortController();
  }

  /** The AbortSignal — pass this to fetch(), streams, or any signal-aware API. */
  get signal(): AbortSignal {
    return this.abortController.signal;
  }

  /** Whether this controller has been interrupted. */
  get interrupted(): boolean {
    return this.abortController.signal.aborted;
  }

  /** The most recent interrupt event, or undefined if not interrupted. */
  get lastInterrupt(): InterruptEvent | undefined {
    return this.history.length > 0 ? this.history[this.history.length - 1] : undefined;
  }

  /** Full interrupt history for audit. */
  getHistory(): ReadonlyArray<InterruptEvent> {
    return this.history;
  }

  /**
   * Interrupts the current operation with a typed reason.
   * Aborts the underlying AbortController and emits an 'interrupt' event.
   * No-op if already interrupted (AbortController is single-use).
   */
  interrupt(reason: InterruptReason, message: string, redirectTarget?: RedirectTarget): void {
    if (this.interrupted) return;

    const event: InterruptEvent = {
      reason,
      message,
      timestamp: new Date().toISOString(),
      redirectTarget,
    };

    this.history.push(event);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }

    this.emit('interrupt', event);
    this.abortController.abort(message);

    // Cascade to children
    for (const child of this.children) {
      if (!child.interrupted) {
        child.interrupt(reason, `[cascaded] ${message}`, redirectTarget);
      }
    }
  }

  /**
   * Convenience: interrupt with a redirect target.
   */
  redirect(target: RedirectTarget, message: string): void {
    this.interrupt('redirect', message, target);
  }

  /**
   * Creates a child controller that is automatically interrupted
   * when the parent is interrupted. Useful for scoped operations.
   */
  createChild(options?: InterruptControllerOptions): InterruptController {
    const child = new InterruptController(options);
    this.children.add(child);

    // If parent is already interrupted, immediately interrupt child
    if (this.interrupted && this.lastInterrupt) {
      child.interrupt(
        this.lastInterrupt.reason,
        `[cascaded] ${this.lastInterrupt.message}`,
        this.lastInterrupt.redirectTarget
      );
    }

    // Track cleanup so child can detach
    child.parentCleanup = () => this.children.delete(child);

    return child;
  }

  /**
   * Detaches this controller from its parent.
   * After detach, parent interrupts will no longer cascade to this controller.
   */
  detach(): void {
    if (this.parentCleanup) {
      this.parentCleanup();
      this.parentCleanup = undefined;
    }
  }

  /**
   * Resets the controller for reuse. Creates a new underlying AbortController.
   * Does NOT clear history. Children are detached.
   */
  reset(): void {
    this.abortController = new AbortController();
    for (const child of this.children) {
      child.parentCleanup = undefined;
    }
    this.children.clear();
  }

  /**
   * Returns a promise that rejects when the controller is interrupted.
   * Useful for racing against long-running operations:
   *
   *   await Promise.race([longTask(), controller.onInterrupt()])
   */
  onInterrupt(): Promise<never> {
    if (this.interrupted) {
      return Promise.reject(new DOMException(this.lastInterrupt?.message ?? 'Interrupted', 'AbortError'));
    }
    return new Promise<never>((_, reject) => {
      this.once('interrupt', (event: InterruptEvent) => {
        reject(new DOMException(event.message, 'AbortError'));
      });
    });
  }

  /**
   * Wraps an async function with interrupt awareness.
   * If interrupted before or during execution, rejects with AbortError.
   */
  async wrap<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.interrupted) {
      throw new DOMException(this.lastInterrupt?.message ?? 'Interrupted', 'AbortError');
    }
    return Promise.race([
      fn(this.signal),
      this.onInterrupt(),
    ]);
  }
}
