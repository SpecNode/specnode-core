import { SnapshotService } from './SnapshotService.js';
import { BudgetTracker } from './BudgetTracker.js';

/**
 * Thrown when a budget check fails during preWaveCheck().
 * WaveOrchestrator should catch this to trigger the BudgetGate UI.
 */
export class BudgetExceededError extends Error {
  constructor(
    public readonly spent: number,
    public readonly limit: number,
    public readonly estimatedWaveCost: number,
  ) {
    super(
      `Budget exceeded: spent $${spent.toFixed(4)} of $${limit.toFixed(4)} limit. ` +
      `Estimated wave cost: $${estimatedWaveCost.toFixed(4)}.`,
    );
    this.name = 'BudgetExceededError';
  }
}

interface GuardrailServiceOptions {
  snapshotService: SnapshotService;
  budgetTracker: BudgetTracker;
  /** Estimated cost per wave in USD. Used for pre-flight budget check. Default: 0.01 */
  estimatedWaveCost?: number;
}

interface SessionSummary {
  totalSpend: number;
  snapshotsCreated: number;
  rollbacksPerformed: number;
}

/**
 * GuardrailService is the single facade that WaveOrchestrator uses for all
 * safety operations. It composes SnapshotService and BudgetTracker without
 * duplicating their logic.
 *
 * Design principle: GuardrailService does NOT make rollback decisions.
 * It provides the tools and data for the orchestrator + UI gates (BudgetGate,
 * RollbackGate) to make those decisions interactively with the user.
 */
export class GuardrailService {
  private readonly snapshotService: SnapshotService;
  private readonly budgetTracker: BudgetTracker;
  private readonly estimatedWaveCost: number;

  private snapshotsCreated: number = 0;
  private rollbacksPerformed: number = 0;

  constructor(options: GuardrailServiceOptions) {
    this.snapshotService = options.snapshotService;
    this.budgetTracker = options.budgetTracker;
    this.estimatedWaveCost = options.estimatedWaveCost ?? 0.01;
  }

  /**
   * Called before each wave begins execution:
   * 1. Creates a git stash snapshot for the wave (rollback point).
   * 2. Checks if the budget can accommodate the estimated wave cost.
   *
   * Throws BudgetExceededError if the budget check fails.
   * The WaveOrchestrator should catch this and show BudgetGate to the user.
   */
  async preWaveCheck(waveId: string): Promise<void> {
    // Budget check before creating snapshot (fail fast if already over budget)
    if (!this.budgetTracker.canAfford(this.estimatedWaveCost)) {
      throw new BudgetExceededError(
        this.budgetTracker.getCurrentSpend(),
        this.budgetTracker.getLimit(),
        this.estimatedWaveCost,
      );
    }

    // Create snapshot for rollback capability
    await this.snapshotService.createSnapshot(waveId);
    this.snapshotsCreated++;
  }

  /**
   * Called after each wave completes:
   * - On success: drops the stash (no longer needed).
   * - On failure: does NOT auto-rollback. Returns control to WaveOrchestrator
   *   so the RollbackGate UI can present the decision to the user.
   *
   * The caller must invoke rollbackWave() explicitly if rollback is confirmed.
   */
  async postWaveCleanup(waveId: string, success: boolean): Promise<void> {
    if (success) {
      await this.snapshotService.dropSnapshot(waveId);
    }
    // On failure: snapshot is intentionally retained until user decision.
    // WaveOrchestrator will call rollbackWave() or discardSnapshot() based on
    // the RollbackGate decision.
  }

  /**
   * Restores the wave snapshot and then drops it.
   * Called by WaveOrchestrator after user confirms rollback via RollbackGate.
   */
  async rollbackWave(waveId: string): Promise<void> {
    await this.snapshotService.restoreSnapshot(waveId);
    await this.snapshotService.dropSnapshot(waveId);
    this.rollbacksPerformed++;
  }

  /**
   * Discards the wave snapshot without restoring (user chose to keep current state).
   */
  async discardSnapshot(waveId: string): Promise<void> {
    await this.snapshotService.dropSnapshot(waveId);
  }

  /**
   * Registers a callback for when budget reaches 80% threshold.
   */
  onBudgetWarning(callback: () => void): void {
    this.budgetTracker.on('warning', callback);
  }

  /**
   * Registers a callback for when budget is fully exceeded (100%).
   */
  onBudgetExceeded(callback: () => void): void {
    this.budgetTracker.on('exceeded', callback);
  }

  /**
   * Returns session-level metrics for the post-run report.
   */
  getSessionSummary(): SessionSummary {
    return {
      totalSpend: this.budgetTracker.getCurrentSpend(),
      snapshotsCreated: this.snapshotsCreated,
      rollbacksPerformed: this.rollbacksPerformed,
    };
  }
}
