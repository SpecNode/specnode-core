/**
 * NodeExecutor — Single-node executor with isolated context, validation, and retry.
 *
 * Implements the execute -> validate -> retry -> HITL flow per EXEC-03/EXEC-04:
 *   1. Context isolation: fresh execution environment per node.
 *   2. Code generation via LLMRouter (Tier 3 for implementation, budget-gated).
 *   3. Pre-validation hooks: AutoPurger cleans untracked files; TestGenerator
 *      creates missing test skeletons.
 *   4. Validation via ValidationPipeline (ESLint → tsc → vitest serial pipeline).
 *   5. On failure: auto-fix via Debugger (capped at 1 attempt by RetryManager).
 *   6. After retry exhaustion: HITL escalation via NodeResult.requiresHITL.
 *
 * Events emitted (for real-time Dashboard UI updates):
 *   node:start       — { nodeId }
 *   node:validation  — { nodeId, command }
 *   node:retry       — { nodeId, attempt, reason }
 *   node:complete    — { nodeId, result }
 *   node:failed      — { nodeId, error, requiresHITL }
 */

import { EventEmitter } from 'events';
import { promises as fs } from 'fs';
import path from 'path';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { CommandRunner } from './CommandRunner.js';
import type { Debugger } from './Debugger.js';
import type { RetryManager } from './RetryManager.js';
import type { BudgetTracker } from './BudgetTracker.js';
import type { DagNode, StateManager } from '../StateManager.js';
import { AutoPurger } from './AutoPurger.js';
import { TestGenerator } from './TestGenerator.js';
import { ValidationPipeline } from './ValidationPipeline.js';
import type { PipelineResult } from './ValidationPipeline.js';
import { MCPClientManager } from '../connectivity/mcp/MCPClientManager.js';
import { AssessmentEngine, DEFAULT_SCORE_THRESHOLD, type TaskDefinition } from './AssessmentEngine.js';

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

/**
 * The result of executing a single DAG node.
 */
export interface NodeResult {
  /** Node ID this result corresponds to. */
  nodeId: string;
  /** Final execution status. */
  status: 'SUCCESS' | 'FAILED' | 'BUDGET_EXCEEDED';
  /**
   * If true, the node failed after exhausting auto-fix retries and requires
   * human-in-the-loop intervention before execution can continue.
   */
  requiresHITL?: boolean;
  /** Wall-clock time from execution start to final status. */
  durationMs: number;
  /** Token usage for all LLM calls made during this node's execution. */
  tokensUsed?: { input: number; output: number };
  /** Error message if status is FAILED or BUDGET_EXCEEDED. */
  error?: string;
  /**
   * The full pipeline result from the last validation run.
   * Persisted so DebuggerAgent has access to structured stage logs during retry.
   */
  pipelineResult?: PipelineResult;
}

/**
 * Isolated execution context for a single node.
 * Created fresh at the start of each node execution — no state carryover.
 */
interface NodeExecutionContext {
  nodeId: string;
  startTime: number;
  accumulatedTokens: { input: number; output: number };
  /** The most recent pipeline result — updated after each validation run. */
  lastPipelineResult?: PipelineResult;
}

interface NodeExecutorOptions {
  commandRunner: CommandRunner;
  debugger: Debugger;
  retryManager: RetryManager;
  budgetTracker: BudgetTracker;
  llmRouter: LLMRouter;
  /** Working directory for running validation commands. Default: process.cwd() */
  cwd?: string;
  /** Unique run ID for correlating token_usage rows in the DB. */
  runId: string;
  /** AutoPurger instance (injected for testability). Default: new AutoPurger(). */
  autoPurger?: AutoPurger;
  /** TestGenerator instance (injected for testability). Default: new TestGenerator(). */
  testGenerator?: TestGenerator;
  /** ValidationPipeline instance (injected for testability). Default: new ValidationPipeline(). */
  validationPipeline?: ValidationPipeline;
  /**
   * StateManager for recording mcp_usage telemetry rows.
   * Required when executing mcp_tool nodes. Optional for non-MCP usage.
   */
  stateManager?: StateManager;
  /**
   * Optional quality gate dependency. When not provided, NodeExecutor behavior
   * remains unchanged and no pre-execution assessment is performed.
   */
  assessmentEngine?: AssessmentEngine;
}

export class QualityGateError extends Error {
  constructor(
    public readonly nodeId: string,
    public readonly score: number,
    public readonly threshold: number,
    public readonly status: string,
  ) {
    super(
      `Quality gate failed for node ${nodeId}: ` +
      `score ${score.toFixed(2)} < threshold ${threshold} (status: ${status})`
    );
    this.name = 'QualityGateError';
  }
}

// ---------------------------------------------------------------------------
// Code generation prompt
// ---------------------------------------------------------------------------

const CODE_GEN_SYSTEM_PROMPT = `You are SpecNode's code generation agent. Generate or modify TypeScript/JavaScript source code.

RULES:
1. Return ONLY the file content — no markdown, no code fences, no explanation outside the file.
2. The code must be correct and complete — it will be validated immediately.
3. Follow the existing codebase conventions (TypeScript strict mode, ESM imports with .js extension).`;

// ---------------------------------------------------------------------------
// NodeExecutor
// ---------------------------------------------------------------------------

export class NodeExecutor extends EventEmitter {
  private readonly commandRunner: CommandRunner;
  private readonly debugger: Debugger;
  private readonly retryManager: RetryManager;
  private readonly budgetTracker: BudgetTracker;
  private readonly llmRouter: LLMRouter;
  private readonly cwd: string;
  private readonly runId: string;
  private readonly autoPurger: AutoPurger;
  private readonly testGenerator: TestGenerator;
  private readonly validationPipeline: ValidationPipeline;
  private readonly stateManager: StateManager | undefined;
  private readonly assessmentEngine: AssessmentEngine | undefined;

  constructor(options: NodeExecutorOptions) {
    super();
    this.commandRunner = options.commandRunner;
    this.debugger = options.debugger;
    this.retryManager = options.retryManager;
    this.budgetTracker = options.budgetTracker;
    this.llmRouter = options.llmRouter;
    this.cwd = options.cwd ?? process.cwd();
    this.runId = options.runId;
    this.autoPurger = options.autoPurger ?? new AutoPurger();
    this.testGenerator = options.testGenerator ?? new TestGenerator();
    this.validationPipeline = options.validationPipeline ?? new ValidationPipeline();
    this.stateManager = options.stateManager;
    this.assessmentEngine = options.assessmentEngine;
  }

  /**
   * Executes a single DAG node through the full lifecycle:
   * generate -> purge -> generate-test-skeleton -> validate -> [retry with fix] -> [HITL escalation]
   *
   * Context is isolated per node — no environment or file state carries over
   * from sibling or predecessor nodes.
   */
  async execute(node: DagNode): Promise<NodeResult> {
    // Fresh isolated context per node (EXEC-03)
    const ctx: NodeExecutionContext = {
      nodeId: node.id,
      startTime: Date.now(),
      accumulatedTokens: { input: 0, output: 0 },
    };

    this.emit('node:start', { nodeId: node.id });

    // --- Quality gate (optional) ---
    if (this.assessmentEngine && node.abstract) {
      const taskDef: TaskDefinition = {
        abstract: node.abstract,
        command: node.command ?? '',
        expectedOutput: node.expected_output ?? '',
        files: node.command ? [node.command] : [],
      };

      const assessment = await this.assessmentEngine.assessTask(taskDef);
      if (assessment.status === 'blocked' || assessment.status === 'audit_required') {
        const cachedAssessment = this.stateManager?.getTaskAssessment?.(assessment.hash);
        if (cachedAssessment?.status !== 'overridden') {
          const qualityErr = new QualityGateError(
            node.id,
            assessment.score,
            DEFAULT_SCORE_THRESHOLD,
            assessment.status,
          );
          return this._failed(ctx, qualityErr.message, true);
        }

        this.stateManager?.logAction(
          'info',
          `Quality gate bypassed for node ${node.id} (overridden)`,
          node.id,
          { assessmentHash: assessment.hash, score: assessment.score },
        );
      }
    }

    // --- Budget check before code generation ---
    const estimatedCost = 0.05; // ~$0.05 conservative estimate per LLM call
    if (!this.budgetTracker.canAfford(estimatedCost)) {
      return this._budgetExceeded(ctx, `Budget exhausted before executing node ${node.id}`);
    }

    // --- MCP tool execution (bypasses LLM generation and validation pipeline) ---
    if (node.node_type === 'mcp_tool') {
      return this._executeMcpTool(ctx, node);
    }

    // --- Code generation (manual_confirmation nodes skip LLM generation) ---
    if (node.node_type !== 'manual_confirmation') {
      const genResult = await this._generateCode(ctx, node);
      if (genResult !== null) {
        return genResult; // Early exit: budget exceeded during generation
      }
    }

    // --- Validation ---
    const hasValidationCmd = !!(node.validation_cmd ?? node.command);
    if (!hasValidationCmd) {
      // Nyquist Rule: validation command is mandatory for non-manual nodes
      if (node.node_type !== 'manual_confirmation') {
        return this._failed(ctx, `Node ${node.id} has no validation command (Nyquist Rule violation).`);
      }
      // manual_confirmation with no command is a UI gate — treat as SUCCESS
      return this._success(ctx);
    }

    // --- Pre-validation hooks ---
    // 1. AutoPurger: remove untracked files that are not expected outputs
    const expectedOutputs = node.expected_output ? [node.expected_output] : [];
    if (node.command) {
      expectedOutputs.push(node.command);
    }
    await this.autoPurger.purge(expectedOutputs, this.cwd);

    // 2. TestGenerator: create missing test skeleton for the target file
    if (node.command && node.command.endsWith('.ts')) {
      const absoluteTarget = path.resolve(this.cwd, node.command);
      try {
        this.testGenerator.generateTestSkeleton(absoluteTarget);
      } catch {
        // Non-fatal — test skeleton generation failure does not block validation
      }
    }

    this.emit('node:validation', { nodeId: node.id, command: 'ValidationPipeline' });

    // 3. Run ValidationPipeline (ESLint → tsc → vitest)
    const pipelineResult = await this.validationPipeline.run(this.cwd);
    ctx.lastPipelineResult = pipelineResult;

    if (pipelineResult.passed) {
      // Validation passed on first attempt
      return this._success(ctx);
    }

    // --- Validation failed — attempt auto-fix via Debugger ---
    const validationError = this._pipelineErrorSummary(pipelineResult);
    const canRetry = this.retryManager.canRetry(node.id);

    if (!canRetry) {
      // Retry limit exhausted — escalate to HITL
      this.retryManager.recordAttempt(node.id, {
        code: await this._readNodeFiles(node),
        error: validationError,
        fixApplied: 'none (retry limit already exhausted)',
        timestamp: Date.now(),
      });
      return this._failed(
        ctx,
        `Validation failed for node ${node.id} and retry limit exhausted. Requires HITL.\n${validationError}`,
        true,
      );
    }

    // Check budget before fix attempt
    if (!this.budgetTracker.canAfford(estimatedCost)) {
      return this._budgetExceeded(ctx, `Budget exhausted before retry for node ${node.id}`);
    }

    this.emit('node:retry', {
      nodeId: node.id,
      attempt: this.retryManager.getAttemptCount(node.id) + 1,
      reason: validationError.slice(0, 200),
    });

    // Gather previous attempts for debugger context
    const previousAttempts = this.retryManager.getHistory(node.id);
    const currentCode = await this._readNodeFiles(node);
    const validationCmd = node.validation_cmd ?? node.command ?? 'npx vitest run';

    // Generate fix via Debugger (Tier 2 LLM)
    let fixResult;
    try {
      fixResult = await this.debugger.generateFix({
        nodeId: node.id,
        taskDescription: node.name,
        abstract: node.abstract,
        filePath: node.command ?? '',
        sourceCode: currentCode,
        validationCommand: validationCmd,
        stderr: validationError,
        stdout: pipelineResult.failure?.output ?? '',
        previousAttempts,
      });
    } catch (debugErr) {
      const errMsg = debugErr instanceof Error ? debugErr.message : String(debugErr);
      // Record the failed attempt before escalating
      this.retryManager.recordAttempt(node.id, {
        code: currentCode,
        error: validationError,
        fixApplied: `Debugger failed: ${errMsg}`,
        timestamp: Date.now(),
      });
      return this._failed(ctx, `Debugger failed for node ${node.id}: ${errMsg}`, true);
    }

    // Apply the fix to the target files
    await this._applyFix(node, fixResult.fixedCode);

    // Record this attempt (consumes the retry slot)
    this.retryManager.recordAttempt(node.id, {
      code: currentCode,
      error: validationError,
      fixApplied: fixResult.explanation,
      timestamp: Date.now(),
    });

    // Re-run validation after fix
    this.emit('node:validation', { nodeId: node.id, command: 'ValidationPipeline (retry)' });
    const retryPipelineResult = await this.validationPipeline.run(this.cwd);
    ctx.lastPipelineResult = retryPipelineResult;

    if (retryPipelineResult.passed) {
      return this._success(ctx);
    }

    // Fix attempt failed — escalate to HITL (retry slot is consumed)
    const retryError = this._pipelineErrorSummary(retryPipelineResult);
    return this._failed(
      ctx,
      `Auto-fix did not resolve validation failure for node ${node.id}. Requires HITL.\n` +
        `Confidence: ${fixResult.confidence}\n${retryError}`,
      true,
    );
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Summarises a failed PipelineResult into a single string for error messages
   * and debugger context.
   */
  private _pipelineErrorSummary(result: PipelineResult): string {
    if (!result.failure) {
      return 'Pipeline failed (no failure details available).';
    }
    return [
      `Stage: ${result.failure.stage}`,
      `Label: ${result.failure.label ?? 'FAILED: ERROR'}`,
      result.failure.output ?? '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  /**
   * Generates code for the node by calling the LLM (Tier 3).
   * Returns null on success, or a NodeResult on budget exceeded.
   */
  private async _generateCode(
    ctx: NodeExecutionContext,
    node: DagNode,
  ): Promise<NodeResult | null> {
    const prompt = this._buildGenerationPrompt(node);

    try {
      const response = await this.llmRouter.execute(3, prompt, {
        systemPrompt: CODE_GEN_SYSTEM_PROMPT,
        maxOutputTokens: 4096,
        temperature: 0.2,
        estimatedInputTokens: Math.ceil(prompt.length / 4),
      });

      // Track token usage
      if (response.usage) {
        ctx.accumulatedTokens.input += response.usage.promptTokens;
        ctx.accumulatedTokens.output += response.usage.completionTokens;
        this.budgetTracker.addUsage(
          response.provider,
          response.model,
          response.usage.promptTokens,
          response.usage.completionTokens,
          this.runId,
          ctx.nodeId,
        );
      }

      // Write generated code to target files
      if (node.command) {
        await this._writeGeneratedCode(node.command, response.text);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (errMsg.includes('Budget exceeded') || errMsg.includes('[CostBreaker]')) {
        return this._budgetExceeded(ctx, errMsg);
      }
      return this._failed(ctx, `Code generation failed for node ${node.id}: ${errMsg}`);
    }

    return null;
  }

  /**
   * Builds a code generation prompt for the given node.
   */
  private _buildGenerationPrompt(node: DagNode): string {
    return [
      `## Task`,
      node.name,
      '',
      node.abstract
        ? `## Intent (Rationale)\n${node.abstract}`
        : '',
      '',
      node.command
        ? `## Target File\n${node.command}`
        : '',
      '',
      `## Validation Command`,
      node.validation_cmd ?? 'npx tsc --noEmit',
    ]
      .filter(line => line !== null && line !== undefined)
      .join('\n');
  }

  /**
   * Writes generated code to the target file, creating directories as needed.
   */
  private async _writeGeneratedCode(filePath: string, code: string): Promise<void> {
    const dir = path.dirname(filePath);
    await fs.mkdir(dir, { recursive: true });

    // Strip markdown code fences if the LLM wrapped the output
    const cleaned = code.replace(/^```(?:\w+)?\s*\n/, '').replace(/\n```\s*$/, '');
    await fs.writeFile(filePath, cleaned, 'utf-8');
  }

  /**
   * Reads the current content of the node's target file(s).
   * Returns empty string if the file doesn't exist.
   */
  private async _readNodeFiles(node: DagNode): Promise<string> {
    if (!node.command) return '';
    try {
      return await fs.readFile(node.command, 'utf-8');
    } catch {
      return '';
    }
  }

  /**
   * Applies the Debugger's fixed code to the node's target file.
   */
  private async _applyFix(node: DagNode, fixedCode: string): Promise<void> {
    if (!node.command) return;
    const dir = path.dirname(node.command);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(node.command, fixedCode, 'utf-8');
  }

  /**
   * Creates a SUCCESS NodeResult.
   */
  private _success(ctx: NodeExecutionContext): NodeResult {
    const result: NodeResult = {
      nodeId: ctx.nodeId,
      status: 'SUCCESS',
      durationMs: Date.now() - ctx.startTime,
      tokensUsed: { ...ctx.accumulatedTokens },
      pipelineResult: ctx.lastPipelineResult,
    };
    this.emit('node:complete', { nodeId: ctx.nodeId, result });
    return result;
  }

  /**
   * Creates a FAILED NodeResult, optionally flagging for HITL.
   */
  private _failed(
    ctx: NodeExecutionContext,
    error: string,
    requiresHITL: boolean = false,
  ): NodeResult {
    const result: NodeResult = {
      nodeId: ctx.nodeId,
      status: 'FAILED',
      requiresHITL,
      durationMs: Date.now() - ctx.startTime,
      tokensUsed: { ...ctx.accumulatedTokens },
      error,
      pipelineResult: ctx.lastPipelineResult,
    };
    this.emit('node:failed', { nodeId: ctx.nodeId, error, requiresHITL });
    return result;
  }

  /**
   * Creates a BUDGET_EXCEEDED NodeResult.
   */
  private _budgetExceeded(ctx: NodeExecutionContext, error: string): NodeResult {
    const result: NodeResult = {
      nodeId: ctx.nodeId,
      status: 'BUDGET_EXCEEDED',
      durationMs: Date.now() - ctx.startTime,
      tokensUsed: { ...ctx.accumulatedTokens },
      error,
    };
    this.emit('node:failed', { nodeId: ctx.nodeId, error, requiresHITL: false });
    return result;
  }

  // ---------------------------------------------------------------------------
  // MCP tool execution
  // ---------------------------------------------------------------------------

  /**
   * Executes an mcp_tool node by routing to MCPClientManager.
   *
   * node.command must be a JSON string of the form:
   *   { "serverName": "<server>", "toolName": "<tool>", "args": { ... } }
   *
   * Records latency, success, and error_message into the mcp_usage table.
   * Throws immediately on tool failure — no retry (per CONTEXT.md error handling).
   */
  private async _executeMcpTool(
    ctx: NodeExecutionContext,
    node: DagNode,
  ): Promise<NodeResult> {
    // Parse the command as MCP call descriptor
    if (!node.command) {
      return this._failed(ctx, `mcp_tool node '${node.id}' has no command. Expected JSON: {"serverName":"...","toolName":"...","args":{...}}`);
    }

    let serverName: string;
    let toolName: string;
    let args: Record<string, unknown>;

    try {
      const parsed = JSON.parse(node.command) as {
        serverName?: unknown;
        toolName?: unknown;
        args?: unknown;
      };

      if (typeof parsed.serverName !== 'string' || !parsed.serverName) {
        throw new Error('Missing or invalid "serverName" field.');
      }
      if (typeof parsed.toolName !== 'string' || !parsed.toolName) {
        throw new Error('Missing or invalid "toolName" field.');
      }

      serverName = parsed.serverName;
      toolName = parsed.toolName;
      args = (parsed.args !== null && typeof parsed.args === 'object' && !Array.isArray(parsed.args))
        ? (parsed.args as Record<string, unknown>)
        : {};
    } catch (parseErr) {
      const errMsg = parseErr instanceof Error ? parseErr.message : String(parseErr);
      return this._failed(
        ctx,
        `mcp_tool node '${node.id}': failed to parse command as MCP descriptor. ${errMsg}`,
      );
    }

    const callStart = Date.now();
    let success = false;
    let errorMessage: string | undefined;

    try {
      await MCPClientManager.getInstance().callTool(serverName, toolName, args);
      success = true;
    } catch (toolErr) {
      errorMessage = toolErr instanceof Error ? toolErr.message : String(toolErr);
    }

    const latencyMs = Date.now() - callStart;

    // Record telemetry row in mcp_usage
    if (this.stateManager) {
      try {
        const db = this.stateManager.getDb();
        db.prepare(
          `INSERT INTO mcp_usage (run_id, node_id, server_name, tool_name, latency_ms, success, error_message)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          this.runId,
          node.id,
          serverName,
          toolName,
          latencyMs,
          success ? 1 : 0,
          errorMessage ?? null,
        );
      } catch {
        // Non-fatal — telemetry failure should not block execution
      }
    }

    if (!success) {
      // Fail immediately — no retry for MCP tool failures (per CONTEXT.md)
      return this._failed(
        ctx,
        `mcp_tool node '${node.id}': tool '${toolName}' on server '${serverName}' failed: ${errorMessage ?? 'unknown error'}`,
        false,
      );
    }

    return this._success(ctx);
  }
}
