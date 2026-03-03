/**
 * sn phase execute — Execute the locked DAG plan with live Ink dashboard, interactive
 * safety gates, and a post-run telemetry summary table.
 *
 * Command flow:
 *   1. Load locked DAG from StateManager (dag_nodes + node_dependencies).
 *   2. Read execution config from specnode.config.json.
 *   3. Compose all execution services (CommandRunner, NodeExecutor, GuardrailService, etc.).
 *   4. Wire WaveOrchestrator events to Ink Dashboard for live UI feedback.
 *   5. Handle HITL gate (strict two-choice: Rollback or Open in Editor) when a node
 *      fails after retry exhaustion — fires during execution, not post-run.
 *   6. Handle RollbackGate and BudgetGate events interactively.
 *   7. After execution, unmount Ink and render TelemetryCollector summary table.
 *
 * HITL Gate design:
 *   - Triggered when a node result has requiresHITL: true (after debugger retries exhausted).
 *   - Presents exactly TWO choices: Rollback (Default) and Open in Editor.
 *   - "Ignore & Continue" / "Skip" options are NEVER offered — doing so would corrupt
 *     the DAG and violate StrictValidator guarantees.
 *   - On Rollback: GuardrailService.rollbackWave() reverts all changes for the wave.
 *   - On Open in Editor: opens failing file in $EDITOR, waits for editor to close,
 *     then re-runs ValidationPipeline to verify the fix.
 *
 * Options:
 *   --dry-run     Print the execution plan without running it.
 *   --phase <id>  Specify which phase to execute (defaults to first pending phase).
 *   --no-ui       Disable Ink dashboard, use simple log output (for CI/non-TTY).
 */

import { Command } from 'commander';
import { LifecycleManager } from '../../../core/lifecycle/LifecycleManager.js';
import chalk from 'chalk';
import React from 'react';
import { render } from 'ink';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { spawnSync } from 'child_process';
import { execSync } from 'child_process';
import { StateManager } from '../../../core/StateManager.js';
import { LLMRouter } from '../../../core/connectivity/LLMRouter.js';
import { ConfigManager } from '../../../core/connectivity/ConfigManager.js';
import { MCPClientManager } from '../../../core/connectivity/mcp/MCPClientManager.js';
import { CommandRunner } from '../../../core/execution/CommandRunner.js';
import { SnapshotService } from '../../../core/execution/SnapshotService.js';
import { BudgetTracker } from '../../../core/execution/BudgetTracker.js';
import { GuardrailService } from '../../../core/execution/GuardrailService.js';
import { RetryManager } from '../../../core/execution/RetryManager.js';
import { Debugger } from '../../../core/execution/Debugger.js';
import { NodeExecutor } from '../../../core/execution/NodeExecutor.js';
import { WaveOrchestrator } from '../../../core/execution/WaveOrchestrator.js';
import { ContextCompressor } from '../../../core/execution/ContextCompressor.js';
import { AssessmentEngine } from '../../../core/execution/AssessmentEngine.js';
import { VectorStore } from '../../../core/memory/VectorStore.js';
import { TelemetryCollector } from '../../../core/execution/TelemetryCollector.js';
import { ValidationPipeline } from '../../../core/execution/ValidationPipeline.js';
import { Dashboard } from '../../../core/execution/ui/Dashboard.js';
import { RollbackGate } from '../../../core/execution/ui/RollbackGate.js';
import { BudgetGate } from '../../../core/execution/ui/BudgetGate.js';
import type { DashboardProps, DashboardTask, DashboardFailure } from '../../../core/execution/ui/Dashboard.js';
import type { DagNode } from '../../../core/StateManager.js';
import type { NodeResult } from '../../../core/execution/NodeExecutor.js';

// ---------------------------------------------------------------------------
// Config loading
// ---------------------------------------------------------------------------

interface ExecutionConfig {
  timeoutSeconds: number;
  maxBudgetUsd: number;
  maxRetries: number;
}

interface SpecnodeConfig {
  budget_usd?: number;
  execution?: Partial<ExecutionConfig>;
}

function loadExecutionConfig(): ExecutionConfig {
  const configPath = join(process.cwd(), 'specnode.config.json');
  if (!existsSync(configPath)) {
    return { timeoutSeconds: 120, maxBudgetUsd: 10.0, maxRetries: 1 };
  }

  try {
    const raw = readFileSync(configPath, 'utf-8');
    const config = JSON.parse(raw) as SpecnodeConfig;
    const exec = config.execution ?? {};
    return {
      timeoutSeconds: exec.timeoutSeconds ?? 120,
      maxBudgetUsd: exec.maxBudgetUsd ?? config.budget_usd ?? 10.0,
      maxRetries: exec.maxRetries ?? 1,
    };
  } catch {
    return { timeoutSeconds: 120, maxBudgetUsd: 10.0, maxRetries: 1 };
  }
}

// ---------------------------------------------------------------------------
// DB / project helpers
// ---------------------------------------------------------------------------

function findDbPath(): string | null {
  const dbPath = join(process.cwd(), '.specnode', 'state.db');
  return existsSync(dbPath) ? dbPath : null;
}

// ---------------------------------------------------------------------------
// Dry-run display
// ---------------------------------------------------------------------------

function renderDryRun(dagNodes: DagNode[], waves: string[][]): void {
  console.log('\n' + chalk.bold('=== Dry Run: Execution Plan ==='));
  console.log('');

  const waveHeader = waves
    .map((wave, i) => `Wave ${i + 1}: [${wave.join(', ')}]`)
    .join('  ');
  console.log(chalk.bold(waveHeader));
  console.log('');

  const nodeMap = new Map<string, DagNode>(dagNodes.map(n => [n.id, n]));
  const allInOrder = waves.flat();

  for (let i = 0; i < allInOrder.length; i++) {
    const id = allInOrder[i];
    const node = nodeMap.get(id);
    if (!node) continue;

    const isLast = i === allInOrder.length - 1;
    const prefix = isLast ? '└─' : '├─';
    const typeColor = node.node_type === 'test'
      ? chalk.green('[test]')
      : node.node_type === 'manual_confirmation'
        ? chalk.yellow('[manual]')
        : chalk.blue('[impl]');

    const cmd = node.command ? chalk.dim(`  (${node.command})`) : chalk.red('  ⚠ no command');
    console.log(`${prefix} ${typeColor} ${node.id}: ${node.name}${cmd}`);
  }

  console.log('');
  console.log(chalk.dim(`${dagNodes.length} nodes across ${waves.length} waves.`));
  console.log(chalk.dim('(--dry-run: no execution performed)'));
}

// ---------------------------------------------------------------------------
// Simple log mode (--no-ui / CI)
// ---------------------------------------------------------------------------

function logInfo(message: string): void {
  console.log(chalk.dim(`[sn phase execute] ${message}`));
}

// ---------------------------------------------------------------------------
// Ink UI management
// ---------------------------------------------------------------------------

interface InkApp {
  rerender: (element: React.ReactElement) => void;
  unmount: () => void;
}

// ---------------------------------------------------------------------------
// Waves reconstruction
// ---------------------------------------------------------------------------

/**
 * Reconstruct wave groupings from the StateManager.
 * Uses node_dependencies to re-run a simplified topological sort (Kahn's algorithm)
 * to derive the wave structure.
 *
 * If no dependency data is available, treat all nodes as a single wave.
 */
function reconstructWaves(
  sm: StateManager,
  phaseId: string,
): { dagNodes: DagNode[]; waves: string[][] } {
  const dagNodes = sm.getDagNodes().filter(n => n.phase_id === phaseId);

  if (dagNodes.length === 0) {
    return { dagNodes: [], waves: [] };
  }

  // Try to get dependency edges from DB
  let depMap: Map<string, string[]>;
  try {
    depMap = sm.getNodeDependencies(phaseId);
  } catch {
    // If getDagNodeDependencies is not available, fall back to single wave
    depMap = new Map();
  }

  // Kahn's algorithm to compute waves
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>(); // node -> nodes that depend on it

  for (const node of dagNodes) {
    inDegree.set(node.id, 0);
    dependents.set(node.id, []);
  }

  for (const [nodeId, deps] of depMap.entries()) {
    for (const depId of deps) {
      if (inDegree.has(nodeId)) {
        inDegree.set(nodeId, (inDegree.get(nodeId) ?? 0) + 1);
      }
      if (dependents.has(depId)) {
        dependents.get(depId)!.push(nodeId);
      }
    }
  }

  const waves: string[][] = [];
  let currentWave = Array.from(inDegree.entries())
    .filter(([, deg]) => deg === 0)
    .map(([id]) => id);

  const processed = new Set<string>();

  while (currentWave.length > 0) {
    waves.push(currentWave);
    const nextWave: string[] = [];

    for (const nodeId of currentWave) {
      processed.add(nodeId);
      for (const dependent of (dependents.get(nodeId) ?? [])) {
        if (processed.has(dependent)) continue;
        const newDeg = (inDegree.get(dependent) ?? 0) - 1;
        inDegree.set(dependent, newDeg);
        if (newDeg === 0) {
          nextWave.push(dependent);
        }
      }
    }

    currentWave = nextWave;
  }

  // If no dependency info resulted in waves, put all nodes in one wave
  if (waves.length === 0 && dagNodes.length > 0) {
    waves.push(dagNodes.map(n => n.id));
  }

  return { dagNodes, waves };
}

// ---------------------------------------------------------------------------
// HITL Gate
// ---------------------------------------------------------------------------

/**
 * Presents the interactive HITL escalation gate when a node has failed after
 * retry exhaustion.
 *
 * Shows a unified `git diff` of all changes made during the failed node's
 * execution, then presents exactly TWO choices:
 *   1. Rollback (Default) — revert the wave via GuardrailService.
 *   2. Open in Editor — open the failing file in $EDITOR, wait for it to close,
 *      then re-run ValidationPipeline.
 *
 * "Ignore & Continue" is intentionally absent — allowing bypass would corrupt
 * the DAG and violate StrictValidator guarantees.
 *
 * @returns true if the user's action resolved the validation failure (editor path passed),
 *          false if the wave was rolled back or the editor path still failed.
 */
async function runHITLGate(
  nodeId: string,
  waveId: string,
  failingFilePath: string | undefined,
  guardrailService: GuardrailService,
  cwd: string,
): Promise<boolean> {
  // --- Compute and display unified diff ---
  console.log('');
  console.log(chalk.bold.red('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log(chalk.bold.red('  HITL GATE — Validation failed after all retries exhausted'));
  console.log(chalk.bold.red('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  console.log('');
  console.log(chalk.yellow(`  Node: ${nodeId}`));
  console.log(chalk.yellow(`  Wave: ${waveId}`));
  if (failingFilePath) {
    console.log(chalk.yellow(`  File: ${failingFilePath}`));
  }
  console.log('');

  // Show git diff
  try {
    const diffOutput = execSync('git diff', { cwd, encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] });
    if (diffOutput.trim()) {
      console.log(chalk.bold('Changes made during this node\'s execution:'));
      console.log(chalk.dim('─'.repeat(62)));
      // Colorize the diff output
      const lines = diffOutput.split('\n');
      for (const line of lines) {
        if (line.startsWith('+') && !line.startsWith('+++')) {
          console.log(chalk.green(line));
        } else if (line.startsWith('-') && !line.startsWith('---')) {
          console.log(chalk.red(line));
        } else if (line.startsWith('@@')) {
          console.log(chalk.cyan(line));
        } else {
          console.log(line);
        }
      }
      console.log(chalk.dim('─'.repeat(62)));
    } else {
      console.log(chalk.dim('  (no tracked file changes — failure may be in untracked files)'));
    }
  } catch {
    console.log(chalk.dim('  (could not compute diff)'));
  }

  console.log('');
  console.log(chalk.bold('What would you like to do?'));
  console.log(chalk.dim('  "Ignore & Continue" is not available — bypassing validation'));
  console.log(chalk.dim('  would corrupt the DAG and violate StrictValidator guarantees.'));
  console.log('');

  // --- Enquirer select prompt (exactly two choices) ---
  // Dynamic import to avoid ESM/CJS interop issues at module load time
  const { default: Enquirer } = await import('enquirer') as { default: { prompt: (opts: unknown) => Promise<{ action: string }> } };

  let answer: { action: string };
  try {
    answer = await Enquirer.prompt({
      type: 'select',
      name: 'action',
      message: 'Select action:',
      initial: 0,
      choices: [
        { name: 'rollback', message: chalk.red('Rollback (Default)') + chalk.dim('  — revert all changes from this wave') },
        { name: 'editor', message: chalk.yellow('Open in Editor') + chalk.dim('  — edit the failing file and re-validate') },
      ],
    });
  } catch {
    // User pressed Ctrl+C — treat as rollback (default safe action)
    console.log(chalk.yellow('\n  Interrupted — defaulting to Rollback.'));
    answer = { action: 'rollback' };
  }

  if (answer.action === 'rollback') {
    console.log('');
    console.log(chalk.yellow('  Rolling back wave changes...'));
    try {
      await guardrailService.rollbackWave(waveId);
      console.log(chalk.green('  Rollback complete — repository restored to pre-wave state.'));
    } catch (err) {
      console.error(chalk.red(`  Rollback failed: ${err instanceof Error ? err.message : String(err)}`));
    }
    return false;
  }

  // --- Open in Editor path ---
  if (!failingFilePath) {
    console.log(chalk.red('  Cannot open editor: no target file identified for this node.'));
    console.log(chalk.yellow('  Falling back to Rollback.'));
    try {
      await guardrailService.rollbackWave(waveId);
    } catch { /* non-fatal */ }
    return false;
  }

  const editor = process.env['EDITOR'] ?? process.env['VISUAL'] ?? 'vi';
  console.log('');
  console.log(chalk.cyan(`  Opening ${failingFilePath} in ${editor}...`));
  console.log(chalk.dim('  Save and close the editor when done. Validation will re-run automatically.'));
  console.log('');

  // Launch editor synchronously — blocks until editor exits
  try {
    spawnSync(editor, [failingFilePath], {
      stdio: 'inherit',
      cwd,
      shell: process.platform === 'win32',
    });
  } catch (err) {
    console.error(chalk.red(`  Failed to open editor: ${err instanceof Error ? err.message : String(err)}`));
    console.log(chalk.yellow('  Falling back to Rollback.'));
    try {
      await guardrailService.rollbackWave(waveId);
    } catch { /* non-fatal */ }
    return false;
  }

  // Re-run ValidationPipeline after editor closes
  console.log(chalk.cyan('  Editor closed. Re-running validation pipeline...'));
  const pipeline = new ValidationPipeline();

  try {
    const result = await pipeline.run(cwd);
    if (result.passed) {
      console.log(chalk.green('  Validation passed after manual fix.'));
      return true;
    }

    const failureStage = result.failure?.stage ?? 'unknown';
    const failureOutput = result.failure?.output ?? '';
    console.log(chalk.red(`  Validation still failing after editor fix (stage: ${failureStage}).`));
    if (failureOutput) {
      console.log(chalk.dim(failureOutput.split('\n').slice(0, 10).join('\n')));
    }
    console.log(chalk.yellow('  Rolling back wave to preserve repository integrity...'));
    try {
      await guardrailService.rollbackWave(waveId);
      console.log(chalk.green('  Rollback complete.'));
    } catch (rbErr) {
      console.error(chalk.red(`  Rollback failed: ${rbErr instanceof Error ? rbErr.message : String(rbErr)}`));
    }
    return false;
  } catch (err) {
    console.error(chalk.red(`  Pipeline error: ${err instanceof Error ? err.message : String(err)}`));
    try {
      await guardrailService.rollbackWave(waveId);
    } catch { /* non-fatal */ }
    return false;
  }
}

// ---------------------------------------------------------------------------
// Command registration
// ---------------------------------------------------------------------------

export function registerExecute(phaseCmd: Command): void {
  phaseCmd
    .command('execute')
    .description('Execute the locked DAG plan with live UI feedback and safety gates')
    .option('--dry-run', 'Print the execution plan without running it')
    .option('--phase <id>', 'Specify which phase to execute (defaults to first pending phase)')
    .option('--no-ui', 'Disable Ink dashboard, use simple log output (for CI/non-TTY)')
    .option('--force', 'Force bypass lifecycle gate check')
    .option('--reason <reason>', 'Reason for force bypass (required with --force)')
    .action(async (options: { dryRun?: boolean; phase?: string; ui?: boolean; force?: boolean; reason?: string }) => {
      // --- Find project DB ---
      const dbPath = findDbPath();
      if (!dbPath) {
        console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
        process.exit(1);
      }

      const sm = new StateManager(dbPath);
      sm.initialize();

      // --- Determine phase ---
      let phaseId = options.phase ?? 'default';
      if (!options.phase) {
        // Try to find the first pending phase by checking node statuses
        const allNodes = sm.getDagNodes();
        const pendingNode = allNodes.find(n => n.status === 'pending');
        if (pendingNode) {
          phaseId = pendingNode.phase_id;
        }
      }

      // --- Lifecycle gate check (Phase 24) ---
      try {
        const phaseNumberForGate = parseInt(phaseId, 10);
        if (!isNaN(phaseNumberForGate)) {
          const lifecycleManager = new LifecycleManager(sm);
          const gateResult = lifecycleManager.checkGate(phaseNumberForGate, 'phase-execute', {
            force: options.force,
            reason: options.reason,
          });
          if (!gateResult.allowed) {
            console.error(chalk.red(gateResult.message));
            sm.close();
            process.exit(1);
          }
          if (gateResult.message.includes('Force bypass')) {
            console.log(chalk.yellow(gateResult.message));
          }
        }
      } catch (err) {
        // Lifecycle check is advisory during rollout — warn but don't block
        console.log(chalk.yellow(`Lifecycle gate check skipped: ${err instanceof Error ? err.message : String(err)}`));
      }

      // --- Load locked DAG ---
      const { dagNodes, waves } = reconstructWaves(sm, phaseId);

      if (dagNodes.length === 0) {
        console.error(chalk.red(`No locked plan found for phase "${phaseId}". Run \`sn phase plan\` first.`));
        sm.close();
        process.exit(1);
      }

      // --- Dry run: show plan and exit ---
      if (options.dryRun) {
        renderDryRun(dagNodes, waves);
        sm.close();
        return;
      }

      // --- Load execution config ---
      const config = loadExecutionConfig();

      // --- Compose services ---
      const llmRouter = new LLMRouter();
      const commandRunner = new CommandRunner({ timeoutMs: config.timeoutSeconds * 1000 });
      const snapshotService = new SnapshotService(process.cwd());

      // Reset BudgetTracker singleton for this session
      BudgetTracker.resetInstance();
      const budgetTracker = BudgetTracker.getInstance(config.maxBudgetUsd, sm.getDb());

      const guardrailService = new GuardrailService({ snapshotService, budgetTracker });
      const retryManager = new RetryManager(config.maxRetries);

      // Generate unique run ID — must be before Debugger and NodeExecutor construction
      const runId = `run-${randomUUID().slice(0, 8)}`;

      // --- MCP bootstrap ---
      // Initialize MCP clients before execution waves so mcp_tool nodes can call tools.
      // Servers are defined in specnode.config.json under "mcp_servers".
      const configManager = new ConfigManager(process.cwd());
      const mcpServers = configManager.getMcpServers();
      const mcpManager = MCPClientManager.getInstance();

      if (Object.keys(mcpServers).length > 0) {
        try {
          await mcpManager.connectAll(mcpServers);
        } catch (mcpErr) {
          // Non-fatal at startup — warn but continue. Nodes that require MCP will fail individually.
          console.error(chalk.yellow(`[MCP] Warning: failed to connect to one or more MCP servers: ${mcpErr instanceof Error ? mcpErr.message : String(mcpErr)}`));
        }
      }

      // --- Context Compression (Phase 11) ---
      const vectorDir = join(process.cwd(), '.specnode', 'vector');
      const vectorStore = new VectorStore({ vectorDir, stateManager: sm, llmRouter });
      await vectorStore.initialize();
      const contextCompressor = new ContextCompressor({ llmRouter, stateManager: sm, vectorStore });

      const debuggerService = new Debugger(llmRouter, budgetTracker, runId);
      const assessmentEngine = new AssessmentEngine(sm, llmRouter, process.cwd());
      const nodeExecutor = new NodeExecutor({
        commandRunner,
        debugger: debuggerService,
        retryManager,
        budgetTracker,
        llmRouter,
        cwd: process.cwd(),
        runId,
        stateManager: sm,
        assessmentEngine,
      });
      const orchestrator = new WaveOrchestrator({
        nodeExecutor,
        guardrailService,
        stateManager: sm,
        contextCompressor,
        assessmentEngine,
      });
      const telemetry = new TelemetryCollector(runId);

      // --- Determine UI mode ---
      // --no-ui flag, non-TTY (CI), or the 'ui' option is false
      const useInk = options.ui !== false && process.stdout.isTTY;

      if (useInk) {
        await runWithInkUI(orchestrator, telemetry, dagNodes, waves, sm, guardrailService);
      } else {
        await runWithSimpleLogs(orchestrator, telemetry, dagNodes, waves, sm, guardrailService);
      }

      // --- MCP teardown ---
      await mcpManager.disconnectAll();

      sm.close();
    });
}

// ---------------------------------------------------------------------------
// Ink UI run mode
// ---------------------------------------------------------------------------

async function runWithInkUI(
  orchestrator: WaveOrchestrator,
  telemetry: TelemetryCollector,
  dagNodes: DagNode[],
  waves: string[][],
  sm: StateManager,
  guardrailService: GuardrailService,
): Promise<void> {
  // Initial dashboard state
  const tasks: DashboardTask[] = dagNodes.map(n => ({
    id: n.id,
    name: n.name,
    status: 'pending',
  }));
  const failures: DashboardFailure[] = [];

  const dashboardState: DashboardProps = {
    tasks,
    waveId: '0',
    budget: undefined,
    failures: [],
  };

  // Render initial dashboard
  const inkApp: InkApp = render(
    React.createElement(Dashboard, dashboardState)
  );

  // Helper to update and rerender the dashboard
  function updateDashboard(patch: Partial<DashboardProps>): void {
    Object.assign(dashboardState, patch);
    inkApp.rerender(React.createElement(Dashboard, { ...dashboardState }));
  }

  // Track HITL-flagged nodes and their associated file paths (from task:failed events)
  const hitlNodes = new Map<string, string | undefined>(); // nodeId -> command (file path)

  // Wire orchestrator events to dashboard
  orchestrator.on('wave:start', (data: { waveId: string; nodeCount: number }) => {
    updateDashboard({ waveId: data.waveId });
  });

  orchestrator.on('task:start', (data: { nodeId: string }) => {
    const idx = dashboardState.tasks.findIndex(t => t.id === data.nodeId);
    if (idx !== -1) {
      dashboardState.tasks[idx].status = 'running';
      updateDashboard({ tasks: [...dashboardState.tasks] });
    }
    telemetry.recordNodeStart(data.nodeId);
  });

  orchestrator.on('task:complete', (data: { nodeId: string; result: NodeResult }) => {
    const idx = dashboardState.tasks.findIndex(t => t.id === data.nodeId);
    if (idx !== -1) {
      dashboardState.tasks[idx].status = 'success';
      dashboardState.tasks[idx].duration = data.result.durationMs;
      updateDashboard({ tasks: [...dashboardState.tasks] });
    }
    telemetry.recordNodeComplete(data.nodeId, data.result);
  });

  orchestrator.on('task:failed', (data: { nodeId: string; error: string; requiresHITL?: boolean }) => {
    const idx = dashboardState.tasks.findIndex(t => t.id === data.nodeId);
    const taskResult: NodeResult = {
      nodeId: data.nodeId,
      status: 'FAILED',
      durationMs: 0,
      error: data.error,
    };

    if (idx !== -1) {
      dashboardState.tasks[idx].status = 'failed';
      updateDashboard({ tasks: [...dashboardState.tasks] });
    }
    failures.push({
      taskName: data.nodeId,
      stderr: data.error ?? '',
      stdout: '',
      exitCode: 1,
    });
    updateDashboard({ failures: [...failures] });
    telemetry.recordNodeComplete(data.nodeId, taskResult);

    // Track HITL-required nodes during execution for the gate
    if (data.requiresHITL) {
      // Find the command (file path) for this node from the dag
      const nodeCmd = dagNodes.find(n => n.id === data.nodeId)?.command;
      hitlNodes.set(data.nodeId, nodeCmd);
    }
  });

  // Compression event handler
  orchestrator.on('compress:wave', (data: { waveIndex: number; inputTokens: number; outputTokens: number; durationMs: number }) => {
    // Log compression info (visible in post-run summary)
    console.log(chalk.dim(`[compress] Wave ${data.waveIndex} (${data.inputTokens} -> ${data.outputTokens} tokens, ${data.durationMs}ms)`));
  });

  // Budget update handler
  orchestrator.on('budget:exceeded', (data: { currentSpend: number; limit: number }) => {
    updateDashboard({
      budget: { current: data.currentSpend, limit: data.limit },
    });
  });

  // Track current waveId for HITL gate
  let currentWaveId = '0';
  orchestrator.on('wave:start', (data: { waveId: string }) => {
    currentWaveId = data.waveId;
  });

  // Handle rollback:requested — check if it's HITL-triggered or a normal failure
  const rollbackDecisionPromise = new Promise<void>((resolve) => {
    orchestrator.once('rollback:requested', async (data: { waveId: string; failedTask: string }) => {
      inkApp.unmount();

      // Check if this rollback was triggered by a HITL node failure
      const isHITL = hitlNodes.has(data.failedTask);

      if (isHITL) {
        // Show the strict HITL gate (only Rollback or Open in Editor — no skip)
        const failingFile = hitlNodes.get(data.failedTask);
        await runHITLGate(
          data.failedTask,
          data.waveId,
          failingFile,
          guardrailService,
          process.cwd(),
        );
      } else {
        // Standard rollback gate (non-HITL failure)
        let resolved = false;
        const gateApp = render(
          React.createElement(RollbackGate, {
            waveId: data.waveId,
            failedTask: data.failedTask,
            onDecision: async (rollback: boolean) => {
              if (resolved) return;
              resolved = true;

              if (rollback) {
                try {
                  await guardrailService.rollbackWave(data.waveId);
                  console.log(chalk.green('Rollback complete.'));
                } catch (err) {
                  console.error(chalk.red(`Rollback failed: ${err instanceof Error ? err.message : String(err)}`));
                }
              } else {
                console.log(chalk.yellow('Keeping current state. Wave marked FAILED.'));
              }

              gateApp.unmount();
            },
          })
        );

        await new Promise<void>((r) => {
          const check = setInterval(() => {
            if (resolved) {
              clearInterval(check);
              r();
            }
          }, 100);
        });
      }

      resolve();
    });
  });

  // Handle budget:exceeded — render BudgetGate
  const budgetDecisionPromise = new Promise<void>((resolve) => {
    orchestrator.once('budget:exceeded', async (data: { currentSpend: number; limit: number }) => {
      inkApp.unmount();

      let resolved = false;
      const gateApp = render(
        React.createElement(BudgetGate, {
          currentSpend: data.currentSpend,
          limit: data.limit,
          onDecision: (newLimit: number | null) => {
            if (resolved) return;
            resolved = true;

            if (newLimit !== null) {
              console.log(chalk.green(`Budget extended to $${newLimit.toFixed(2)}.`));
            } else {
              console.log(chalk.red('Execution aborted by user.'));
            }

            gateApp.unmount();
            resolve();
          },
        })
      );

      await new Promise<void>((r) => {
        const check = setInterval(() => {
          if (resolved) {
            clearInterval(check);
            r();
          }
        }, 100);
      });
    });
  });

  // Suppress unused variable warning — currentWaveId is read inside the closure
  void currentWaveId;

  // Execute the DAG
  const result = await orchestrator.execute(dagNodes, waves);

  // Wait for any gate interactions to complete
  await Promise.race([
    Promise.all([rollbackDecisionPromise, budgetDecisionPromise]),
    new Promise<void>(resolve => setTimeout(resolve, 100)),
  ]);

  // Unmount Ink UI
  try {
    inkApp.unmount();
  } catch {
    // May already be unmounted if gate was shown
  }

  // --- Post-run summary ---
  console.log('');
  console.log(chalk.bold(`Execution ${result.status}`));
  console.log(telemetry.renderTable());

  if (result.hitlRequired.length > 0) {
    console.log(chalk.yellow(`\nNodes resolved by HITL: ${result.hitlRequired.join(', ')}`));
  }
}

// ---------------------------------------------------------------------------
// Simple log run mode (--no-ui / CI)
// ---------------------------------------------------------------------------

async function runWithSimpleLogs(
  orchestrator: WaveOrchestrator,
  telemetry: TelemetryCollector,
  dagNodes: DagNode[],
  waves: string[][],
  _sm: StateManager,
  guardrailService: GuardrailService,
): Promise<void> {
  // Track HITL nodes for the gate
  const hitlNodes = new Map<string, string | undefined>(); // nodeId -> command (file path)
  let currentWaveId = '0';

  orchestrator.on('wave:start', (data: { waveId: string; nodeCount: number }) => {
    currentWaveId = data.waveId;
    logInfo(`Wave ${data.waveId} starting (${data.nodeCount} nodes)`);
  });

  orchestrator.on('compress:wave', (data: { waveIndex: number; inputTokens: number; outputTokens: number; durationMs: number }) => {
    logInfo(`Compressed Wave ${data.waveIndex} (${data.inputTokens} -> ${data.outputTokens} tokens, ${data.durationMs}ms)`);
  });

  orchestrator.on('task:start', (data: { nodeId: string }) => {
    logInfo(`Task starting: ${data.nodeId}`);
    telemetry.recordNodeStart(data.nodeId);
  });

  orchestrator.on('task:complete', (data: { nodeId: string; result: NodeResult }) => {
    logInfo(`Task complete: ${data.nodeId} (${data.result.durationMs}ms)`);
    telemetry.recordNodeComplete(data.nodeId, data.result);
  });

  orchestrator.on('task:failed', (data: { nodeId: string; error: string; requiresHITL?: boolean }) => {
    logInfo(`Task failed: ${data.nodeId} — ${data.error}`);
    const taskResult: NodeResult = {
      nodeId: data.nodeId,
      status: 'FAILED',
      durationMs: 0,
      error: data.error,
    };
    telemetry.recordNodeComplete(data.nodeId, taskResult);

    if (data.requiresHITL) {
      const nodeCmd = dagNodes.find(n => n.id === data.nodeId)?.command;
      hitlNodes.set(data.nodeId, nodeCmd);
    }
  });

  orchestrator.on('rollback:requested', async (data: { waveId: string; failedTask: string }) => {
    const isHITL = hitlNodes.has(data.failedTask);

    if (isHITL && process.stdin.isTTY) {
      // Show HITL gate even in simple log mode if stdin is a TTY
      console.log(chalk.red(`\nHITL gate triggered for node ${data.failedTask} (wave ${data.waveId})`));
      const failingFile = hitlNodes.get(data.failedTask);
      await runHITLGate(
        data.failedTask,
        data.waveId,
        failingFile,
        guardrailService,
        process.cwd(),
      );
    } else if (isHITL) {
      console.log(chalk.red(`\nHITL required for ${data.failedTask} but stdin is not a TTY.`));
      console.log(chalk.yellow('Non-interactive mode: rolling back automatically to preserve integrity.'));
      try {
        await guardrailService.rollbackWave(data.waveId);
        console.log(chalk.green('Rollback complete.'));
      } catch {
        // Non-fatal
      }
    } else {
      console.log(chalk.red(`\nRollback requested for wave ${data.waveId} (failed task: ${data.failedTask})`));
      console.log(chalk.yellow('Non-interactive mode: skipping rollback. Use `sn run` with a TTY for interactive gates.'));
      // In CI mode, discard snapshot automatically (no rollback)
      try {
        await guardrailService.discardSnapshot(data.waveId);
      } catch {
        // Non-fatal
      }
    }
  });

  orchestrator.on('budget:exceeded', (data: { currentSpend: number; limit: number }) => {
    console.log(chalk.red(`\nBudget exceeded: $${data.currentSpend.toFixed(4)} / $${data.limit.toFixed(4)}`));
    console.log(chalk.yellow('Non-interactive mode: aborting execution.'));
  });

  // Suppress unused variable warning
  void currentWaveId;

  const result = await orchestrator.execute(dagNodes, waves);

  console.log('');
  console.log(chalk.bold(`Execution ${result.status}`));
  console.log(telemetry.renderTable());

  if (result.hitlRequired.length > 0) {
    console.log(chalk.yellow(`\nNodes resolved by HITL: ${result.hitlRequired.join(', ')}`));
  }
}
