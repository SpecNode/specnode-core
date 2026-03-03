/**
 * WaveOrchestrator — Parallel DAG wave executor with guardrail hooks.
 *
 * Traverses the pre-computed topological waves array and executes all nodes
 * within each wave in parallel via Promise.all. Per-wave guardrail hooks:
 *   - preWaveCheck(): git snapshot + budget check (via GuardrailService)
 *   - postWaveCleanup(): drop snapshot on success; retain on failure for user decision
 *
 * Failure handling (per CONTEXT.md "No Auto-Rollback" decision):
 *   - Wave failure emits 'rollback:requested' — does NOT auto-rollback.
 *   - RollbackGate UI presents the decision to the user.
 *   - Budget exceeded emits 'budget:exceeded' — BudgetGate UI handles continuation.
 *
 * Manual nodes (type: 'manual_confirmation') create a pending Promise that
 * the ManualNodeResolver resolves with user input. Sibling automated nodes
 * within the wave continue executing unblocked.
 *
 * Events emitted (for real-time Dashboard UI updates via 05-01):
 *   wave:start        — { waveId, nodeCount }
 *   wave:complete     — { waveId, results }
 *   wave:failed       — { waveId, failures }
 *   task:start        — forwarded from NodeExecutor
 *   task:complete     — forwarded from NodeExecutor
 *   task:failed       — forwarded from NodeExecutor
 *   rollback:requested — { waveId, failedTask }
 *   budget:exceeded   — { currentSpend, limit }
 */

import { EventEmitter } from 'events';
import type { NodeExecutor, NodeResult } from './NodeExecutor.js';
import type { GuardrailService } from './GuardrailService.js';
import { BudgetExceededError } from './GuardrailService.js';
import type { StateManager, DagNode } from '../StateManager.js';
import type { ContextCompressor } from './ContextCompressor.js';
import type { AssessmentEngine } from './AssessmentEngine.js';

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

/**
 * The overall result of a complete DAG execution run.
 */
export interface ExecutionResult {
  /** Overall status of the run. */
  status: 'COMPLETED' | 'FAILED' | 'BUDGET_EXCEEDED' | 'PARTIAL';
  /** All node results collected across all waves. */
  nodeResults: NodeResult[];
  /** IDs of nodes that require HITL intervention. */
  hitlRequired: string[];
  /** Total wall-clock time for the run. */
  durationMs: number;
  /** Wave index at which execution stopped (if not all waves completed). */
  stoppedAtWave?: number;
}

interface WaveOrchestratorOptions {
  nodeExecutor: NodeExecutor;
  guardrailService: GuardrailService;
  stateManager: StateManager;
  contextCompressor?: ContextCompressor;
  assessmentEngine?: AssessmentEngine;
}

// ---------------------------------------------------------------------------
// WaveOrchestrator
// ---------------------------------------------------------------------------

export class WaveOrchestrator extends EventEmitter {
  private readonly nodeExecutor: NodeExecutor;
  private readonly guardrailService: GuardrailService;
  private readonly stateManager: StateManager;
  private readonly contextCompressor?: ContextCompressor;
  private readonly assessmentEngine?: AssessmentEngine;

  constructor(options: WaveOrchestratorOptions) {
    super();
    this.nodeExecutor = options.nodeExecutor;
    this.guardrailService = options.guardrailService;
    this.stateManager = options.stateManager;
    this.contextCompressor = options.contextCompressor;
    this.assessmentEngine = options.assessmentEngine;

    // Forward node-level events from NodeExecutor to WaveOrchestrator listeners
    this._forwardNodeEvents();
  }

  /**
   * Executes a DAG in topological order, wave by wave.
   *
   * @param dagNodes - All DAG nodes (keyed by ID for fast lookup).
   * @param waves    - Pre-computed topological waves (from PlanEngine's toposort).
   *                   Each wave is an array of node IDs that can execute in parallel.
   */
  async execute(dagNodes: DagNode[], waves: string[][]): Promise<ExecutionResult> {
    const startTime = Date.now();
    const nodeMap = new Map<string, DagNode>(dagNodes.map(n => [n.id, n]));
    const allResults: NodeResult[] = [];
    const hitlRequired: string[] = [];

    for (let waveIndex = 0; waveIndex < waves.length; waveIndex++) {
      const waveId = String(waveIndex);
      const nodeIds = waves[waveIndex];
      const waveNodes = nodeIds
        .map(id => nodeMap.get(id))
        .filter((n): n is DagNode => n !== undefined);

      if (waveNodes.length === 0) {
        continue;
      }

      // --- Pre-wave guardrail: snapshot + budget check ---
      try {
        await this.guardrailService.preWaveCheck(waveId);
      } catch (err) {
        if (err instanceof BudgetExceededError) {
          this.emit('budget:exceeded', {
            currentSpend: err.spent,
            limit: err.limit,
          });
          return {
            status: 'BUDGET_EXCEEDED',
            nodeResults: allResults,
            hitlRequired,
            durationMs: Date.now() - startTime,
            stoppedAtWave: waveIndex,
          };
        }
        throw err;
      }

      this.emit('wave:start', { waveId, nodeCount: waveNodes.length });

      // Mark all nodes in this wave as 'running' in StateManager
      for (const node of waveNodes) {
        this.stateManager.setNodeStatus(node.id, 'running');
      }

      // --- Parallel execution of all nodes in this wave ---
      const waveResults = await Promise.all(
        waveNodes.map(node => this._executeNode(node)),
      );

      allResults.push(...waveResults);

      // Categorise results
      const failures = waveResults.filter(r => r.status === 'FAILED');
      const budgetExceeded = waveResults.filter(r => r.status === 'BUDGET_EXCEEDED');
      const hitl = waveResults.filter(r => r.requiresHITL);

      // Collect HITL requirements
      for (const r of hitl) {
        hitlRequired.push(r.nodeId);
      }

      // --- Post-wave state updates ---
      for (const result of waveResults) {
        const dbStatus = result.status === 'SUCCESS' ? 'success' : 'failed';
        this.stateManager.setNodeStatus(result.nodeId, dbStatus);
      }

      // --- Handle budget exceeded during wave ---
      if (budgetExceeded.length > 0) {
        const session = this.guardrailService.getSessionSummary();
        this.emit('budget:exceeded', {
          currentSpend: session.totalSpend,
          limit: session.totalSpend, // exact limit not exposed directly; signal exceeded
        });
        // Keep snapshot for potential rollback; do not drop it
        return {
          status: 'BUDGET_EXCEEDED',
          nodeResults: allResults,
          hitlRequired,
          durationMs: Date.now() - startTime,
          stoppedAtWave: waveIndex,
        };
      }

      // --- Handle wave failures ---
      if (failures.length > 0) {
        // Snapshot is retained for RollbackGate decision
        const firstFailure = failures[0];
        this.emit('wave:failed', { waveId, failures: failures.map(r => r.nodeId) });
        this.emit('rollback:requested', {
          waveId,
          failedTask: firstFailure.nodeId,
        });

        return {
          status: 'FAILED',
          nodeResults: allResults,
          hitlRequired,
          durationMs: Date.now() - startTime,
          stoppedAtWave: waveIndex,
        };
      }

      // --- All nodes succeeded — clean up snapshot ---
      await this.guardrailService.postWaveCleanup(waveId, true);

      this.emit('wave:complete', { waveId, results: waveResults });

      // Post-wave compression (blocking — awaited before next wave)
      if (this.contextCompressor) {
        try {
          const waveNodeInfo = new Map(waveNodes.map(n => [n.id, { name: n.name, command: n.command, abstract: n.abstract }]));
          const cr = await this.contextCompressor.summarize(
            waveNodes[0].phase_id, waveIndex, waveResults, waveNodeInfo
          );
          this.emit('compress:wave', {
            waveIndex,
            inputTokens: cr.inputTokens,
            outputTokens: cr.outputTokens,
            durationMs: cr.durationMs,
          });
        } catch (err) {
          // Non-fatal — log and continue to next wave
          process.stderr.write(`[WaveOrchestrator] Compression failed: ${err}\n`);
        }
      }
    }

    // All waves completed successfully
    return {
      status: hitlRequired.length > 0 ? 'PARTIAL' : 'COMPLETED',
      nodeResults: allResults,
      hitlRequired,
      durationMs: Date.now() - startTime,
    };
  }

  /**
   * Handles manual_confirmation nodes by suspending execution until the
   * ManualNodeResolver signals completion. Other sibling nodes in the wave
   * continue executing concurrently.
   *
   * Automated nodes call NodeExecutor.execute() directly.
   */
  private async _executeNode(node: DagNode): Promise<NodeResult> {
    if (node.node_type === 'manual_confirmation') {
      return this._awaitManualNode(node);
    }
    return this.nodeExecutor.execute(node);
  }

  /**
   * Creates a pending Promise for a manual_confirmation node.
   * The Promise resolves when the 'manual:resolved' event is emitted with
   * the node's ID (from ManualNodeResolver in the CLI layer).
   *
   * This ensures automated siblings execute concurrently while the manual gate
   * is pending (per CONTEXT.md "Task-level Pause" decision).
   */
  private _awaitManualNode(node: DagNode): Promise<NodeResult> {
    const startTime = Date.now();
    return new Promise((resolve) => {
      const handler = (data: { nodeId: string; success: boolean; error?: string }) => {
        if (data.nodeId !== node.id) return;
        this.removeListener('manual:resolved', handler);

        if (data.success) {
          this.stateManager.setNodeStatus(node.id, 'success');
          resolve({
            nodeId: node.id,
            status: 'SUCCESS',
            durationMs: Date.now() - startTime,
          });
        } else {
          this.stateManager.setNodeStatus(node.id, 'failed');
          resolve({
            nodeId: node.id,
            status: 'FAILED',
            requiresHITL: true,
            durationMs: Date.now() - startTime,
            error: data.error ?? 'Manual confirmation rejected.',
          });
        }
      };

      this.on('manual:resolved', handler);

      // Emit event so the UI layer knows to show a manual gate for this node
      this.emit('manual:pending', { nodeId: node.id, title: node.name });
    });
  }

  /**
   * Forwards node-level events from NodeExecutor as task-level events on this
   * emitter so Dashboard UI subscribers don't need to subscribe to NodeExecutor directly.
   */
  private _forwardNodeEvents(): void {
    this.nodeExecutor.on('node:start', (data: unknown) => {
      this.emit('task:start', data);
    });
    this.nodeExecutor.on('node:complete', (data: unknown) => {
      this.emit('task:complete', data);
    });
    this.nodeExecutor.on('node:failed', (data: unknown) => {
      this.emit('task:failed', data);
    });
  }
}
