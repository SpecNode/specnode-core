/**
 * NodeExecutor integration tests.
 *
 * Verifies the full execution lifecycle:
 *   generate -> purge -> generate-test-skeleton -> validate (pipeline) -> retry -> HITL
 *
 * All external services are injected via constructor DI so no real processes spawn.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NodeExecutor } from './NodeExecutor.js';
import { AutoPurger } from './AutoPurger.js';
import { TestGenerator } from './TestGenerator.js';
import { ValidationPipeline } from './ValidationPipeline.js';
import type { PipelineResult } from './ValidationPipeline.js';
import type { DagNode } from '../StateManager.js';

// ---------------------------------------------------------------------------
// Minimal stub builders
// ---------------------------------------------------------------------------

function makeNode(overrides: Partial<DagNode> = {}): DagNode {
  return {
    id: 'node-1',
    phase_id: 'phase-1',
    name: 'Test node',
    status: 'pending',
    retry_count: 0,
    node_type: 'implementation',
    command: 'src/output.ts',
    validation_cmd: 'npx tsc --noEmit',
    ...overrides,
  };
}

function makePassingPipelineResult(): PipelineResult {
  return {
    passed: true,
    stages: [
      { stage: 'eslint', passed: true },
      { stage: 'tsc', passed: true },
      { stage: 'vitest', passed: true },
    ],
  };
}

function makeFailingPipelineResult(stage: 'eslint' | 'tsc' | 'vitest' = 'tsc'): PipelineResult {
  return {
    passed: false,
    stages: [{ stage, passed: false, label: 'FAILED: ERROR', output: 'error: TS2345' }],
    failure: { stage, passed: false, label: 'FAILED: ERROR', output: 'error: TS2345' },
  };
}

// Minimal LLMRouter stub
function makeLLMRouter() {
  return {
    execute: vi.fn().mockResolvedValue({
      text: '// generated code',
      provider: 'openai',
      model: 'gpt-4',
      usage: { promptTokens: 100, completionTokens: 50 },
    }),
  };
}

// Minimal CommandRunner stub (not used by NodeExecutor now, but required by constructor)
function makeCommandRunner() {
  return {
    run: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 1 }),
  };
}

// Minimal RetryManager stub
function makeRetryManager(canRetry = true) {
  return {
    canRetry: vi.fn().mockReturnValue(canRetry),
    recordAttempt: vi.fn(),
    getAttemptCount: vi.fn().mockReturnValue(0),
    getHistory: vi.fn().mockReturnValue([]),
  };
}

// Minimal BudgetTracker stub
function makeBudgetTracker(canAfford = true) {
  return {
    canAfford: vi.fn().mockReturnValue(canAfford),
    addUsage: vi.fn(),
  };
}

// Minimal Debugger stub
function makeDebugger(fixedCode = '// fixed code') {
  return {
    generateFix: vi.fn().mockResolvedValue({
      fixedCode,
      explanation: 'fixed the type error',
      confidence: 0.9,
    }),
  };
}

// AutoPurger stub
function makeAutoPurger(deleted: string[] = []) {
  return {
    purge: vi.fn().mockResolvedValue(deleted),
  };
}

// TestGenerator stub
function makeTestGenerator(generatedPath: string | null = null) {
  return {
    generateTestSkeleton: vi.fn().mockReturnValue(generatedPath),
  };
}

// ValidationPipeline stub
function makeValidationPipeline(result: PipelineResult) {
  return {
    run: vi.fn().mockResolvedValue(result),
  };
}

// ---------------------------------------------------------------------------
// Factory for NodeExecutor with all dependencies injected
// ---------------------------------------------------------------------------

function makeExecutor(overrides: {
  canAfford?: boolean;
  canRetry?: boolean;
  pipelineResult?: PipelineResult;
  retryPipelineResult?: PipelineResult;
  autoPurgerDeleted?: string[];
  testGenPath?: string | null;
  assessmentEngine?: { assessTask: ReturnType<typeof vi.fn> };
  stateManager?: {
    getTaskAssessment?: ReturnType<typeof vi.fn>;
    logAction?: ReturnType<typeof vi.fn>;
  };
} = {}) {
  const llmRouter = makeLLMRouter();
  const commandRunner = makeCommandRunner();
  const retryManager = makeRetryManager(overrides.canRetry ?? true);
  const budgetTracker = makeBudgetTracker(overrides.canAfford ?? true);
  const debuggerService = makeDebugger();
  const autoPurger = makeAutoPurger(overrides.autoPurgerDeleted ?? []);
  const testGenerator = makeTestGenerator(overrides.testGenPath ?? null);

  // Support two-call pipeline: first returns pipelineResult, second returns retryPipelineResult
  const firstResult = overrides.pipelineResult ?? makePassingPipelineResult();
  const secondResult = overrides.retryPipelineResult ?? makePassingPipelineResult();
  const validationPipeline = {
    run: vi.fn()
      .mockResolvedValueOnce(firstResult)
      .mockResolvedValueOnce(secondResult),
  };

  const executor = new NodeExecutor({
    commandRunner: commandRunner as never,
    debugger: debuggerService as never,
    retryManager: retryManager as never,
    budgetTracker: budgetTracker as never,
    llmRouter: llmRouter as never,
    cwd: '/fake/cwd',
    runId: 'test-run-1',
    autoPurger: autoPurger as never,
    testGenerator: testGenerator as never,
      validationPipeline: validationPipeline as never,
      assessmentEngine: overrides.assessmentEngine as never,
      stateManager: overrides.stateManager as never,
    });

  return {
    executor,
    llmRouter,
    commandRunner,
    retryManager,
    budgetTracker,
    debuggerService,
    autoPurger,
    testGenerator,
    validationPipeline,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('NodeExecutor', () => {
  describe('Happy path — full lifecycle', () => {
    it('runs AutoPurger before validation', async () => {
      const { executor, autoPurger } = makeExecutor();
      const node = makeNode();

      // Mock fs.writeFile so code generation doesn't fail on disk
      vi.mock('fs', () => ({
        promises: {
          mkdir: vi.fn().mockResolvedValue(undefined),
          writeFile: vi.fn().mockResolvedValue(undefined),
          readFile: vi.fn().mockResolvedValue('// existing code'),
        },
      }));

      await executor.execute(node);

      expect(autoPurger.purge).toHaveBeenCalledOnce();
      // expectedOutputs should include the node's command
      expect(autoPurger.purge).toHaveBeenCalledWith(
        expect.arrayContaining(['src/output.ts']),
        '/fake/cwd',
      );
    });

    it('calls TestGenerator with absolute path of target file', async () => {
      const { executor, testGenerator } = makeExecutor();
      const node = makeNode({ command: 'src/output.ts' });

      await executor.execute(node);

      expect(testGenerator.generateTestSkeleton).toHaveBeenCalledOnce();
      // path.resolve normalizes separators — match the base name only
      const [calledPath] = (testGenerator.generateTestSkeleton as ReturnType<typeof vi.fn>).mock.calls[0] as [string];
      expect(calledPath).toMatch(/output\.ts$/);
      expect(calledPath).toMatch(/src/);
    });

    it('runs ValidationPipeline instead of raw CommandRunner', async () => {
      const { executor, validationPipeline, commandRunner } = makeExecutor();
      const node = makeNode();

      await executor.execute(node);

      expect(validationPipeline.run).toHaveBeenCalledWith('/fake/cwd');
      // CommandRunner.run should NOT be called for validation
      expect(commandRunner.run).not.toHaveBeenCalled();
    });

    it('returns SUCCESS when pipeline passes on first attempt', async () => {
      const { executor } = makeExecutor({
        pipelineResult: makePassingPipelineResult(),
      });
      const node = makeNode();

      const result = await executor.execute(node);

      expect(result.status).toBe('SUCCESS');
      expect(result.requiresHITL).toBeUndefined();
    });

    it('persists pipelineResult on the NodeResult', async () => {
      const passingResult = makePassingPipelineResult();
      const { executor } = makeExecutor({ pipelineResult: passingResult });
      const node = makeNode();

      const result = await executor.execute(node);

      expect(result.pipelineResult).toBeDefined();
      expect(result.pipelineResult?.passed).toBe(true);
    });
  });

  describe('Validation failure and retry', () => {
    it('attempts auto-fix via Debugger when pipeline fails on first run', async () => {
      const { executor, debuggerService } = makeExecutor({
        pipelineResult: makeFailingPipelineResult(),
        retryPipelineResult: makePassingPipelineResult(),
      });
      const node = makeNode();

      const result = await executor.execute(node);

      expect(debuggerService.generateFix).toHaveBeenCalledOnce();
      expect(result.status).toBe('SUCCESS');
    });

    it('escalates to HITL when retry is not available', async () => {
      const { executor } = makeExecutor({
        canRetry: false,
        pipelineResult: makeFailingPipelineResult(),
      });
      const node = makeNode();

      const result = await executor.execute(node);

      expect(result.status).toBe('FAILED');
      expect(result.requiresHITL).toBe(true);
    });

    it('escalates to HITL when fix does not resolve failure', async () => {
      const { executor } = makeExecutor({
        pipelineResult: makeFailingPipelineResult(),
        retryPipelineResult: makeFailingPipelineResult(),
      });
      const node = makeNode();

      const result = await executor.execute(node);

      expect(result.status).toBe('FAILED');
      expect(result.requiresHITL).toBe(true);
      expect(result.error).toContain('Auto-fix did not resolve');
    });

    it('persists pipelineResult on FAILED NodeResult for DebuggerAgent context', async () => {
      const failingResult = makeFailingPipelineResult();
      const { executor } = makeExecutor({
        canRetry: false,
        pipelineResult: failingResult,
      });
      const node = makeNode();

      const result = await executor.execute(node);

      expect(result.pipelineResult).toBeDefined();
      expect(result.pipelineResult?.passed).toBe(false);
      expect(result.pipelineResult?.failure?.stage).toBe('tsc');
    });
  });

  describe('Budget gate', () => {
    it('returns BUDGET_EXCEEDED without running pipeline when budget is exhausted', async () => {
      const { executor, validationPipeline } = makeExecutor({ canAfford: false });
      const node = makeNode();

      const result = await executor.execute(node);

      expect(result.status).toBe('BUDGET_EXCEEDED');
      expect(validationPipeline.run).not.toHaveBeenCalled();
    });
  });

  describe('Quality gate', () => {
    it('blocks execution when assessment is blocked and no override exists', async () => {
      const assessmentEngine = {
        assessTask: vi.fn().mockResolvedValue({
          hash: 'h1',
          score: 0.42,
          investScores: {
            independent: 4,
            negotiable: 4,
            valuable: 4,
            estimable: 4,
            small: 4,
            testable: 4,
            confidence: 0.9,
            divergence_detected: false,
            suggestions: [],
          },
          debtMetrics: { complexityScore: null, churnCount: null, debtRatio: 0.2, testCoverage: 0 },
          status: 'blocked',
          staticCheckFailures: [],
          cached: false,
        }),
      };
      const { executor } = makeExecutor({ assessmentEngine });
      const node = makeNode({ abstract: 'Intent for this task' });

      const result = await executor.execute(node);

      expect(assessmentEngine.assessTask).toHaveBeenCalledOnce();
      expect(result.status).toBe('FAILED');
      expect(result.requiresHITL).toBe(true);
      expect(result.error).toContain('Quality gate failed');
    });

    it('allows execution when blocked assessment is overridden in DB', async () => {
      const assessmentEngine = {
        assessTask: vi.fn().mockResolvedValue({
          hash: 'h1',
          score: 0.42,
          investScores: {
            independent: 4,
            negotiable: 4,
            valuable: 4,
            estimable: 4,
            small: 4,
            testable: 4,
            confidence: 0.9,
            divergence_detected: false,
            suggestions: [],
          },
          debtMetrics: { complexityScore: null, churnCount: null, debtRatio: 0.2, testCoverage: 0 },
          status: 'blocked',
          staticCheckFailures: [],
          cached: false,
        }),
      };
      const stateManager = {
        getTaskAssessment: vi.fn().mockReturnValue({ status: 'overridden' }),
        logAction: vi.fn(),
      };
      const { executor } = makeExecutor({ assessmentEngine, stateManager });
      const node = makeNode({ abstract: 'Intent for this task' });

      const result = await executor.execute(node);

      expect(result.status).toBe('SUCCESS');
      expect(stateManager.logAction).toHaveBeenCalled();
    });

    it('skips quality gate when node has no abstract', async () => {
      const assessmentEngine = {
        assessTask: vi.fn(),
      };
      const { executor } = makeExecutor({ assessmentEngine });
      const node = makeNode({ abstract: undefined });

      const result = await executor.execute(node);

      expect(result.status).toBe('SUCCESS');
      expect(assessmentEngine.assessTask).not.toHaveBeenCalled();
    });
  });

  describe('manual_confirmation nodes', () => {
    it('returns SUCCESS without LLM generation or pipeline when no command', async () => {
      const { executor, testGenerator, validationPipeline } = makeExecutor();
      // manual_confirmation with no command AND no validation_cmd returns SUCCESS early
      const node = makeNode({
        node_type: 'manual_confirmation',
        command: undefined,
        validation_cmd: undefined,
      });

      const result = await executor.execute(node);

      expect(result.status).toBe('SUCCESS');
      // TestGenerator only runs for .ts files — not called with no command
      expect(testGenerator.generateTestSkeleton).not.toHaveBeenCalled();
      // Pipeline not called when there's no validation command
      expect(validationPipeline.run).not.toHaveBeenCalled();
    });
  });

  describe('Events', () => {
    it('emits node:start, node:validation, and node:complete on success', async () => {
      const { executor } = makeExecutor();
      const node = makeNode();

      const events: string[] = [];
      executor.on('node:start', () => events.push('node:start'));
      executor.on('node:validation', () => events.push('node:validation'));
      executor.on('node:complete', () => events.push('node:complete'));

      await executor.execute(node);

      expect(events).toContain('node:start');
      expect(events).toContain('node:validation');
      expect(events).toContain('node:complete');
    });

    it('emits node:failed with requiresHITL=true when escalating', async () => {
      const { executor } = makeExecutor({
        canRetry: false,
        pipelineResult: makeFailingPipelineResult(),
      });
      const node = makeNode();

      let hitlEmitted = false;
      executor.on('node:failed', (data: { requiresHITL?: boolean }) => {
        if (data.requiresHITL) hitlEmitted = true;
      });

      await executor.execute(node);

      expect(hitlEmitted).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// mcp_tool routing tests
// ---------------------------------------------------------------------------

// Mock MCPClientManager singleton to avoid real process spawning
vi.mock('../connectivity/mcp/MCPClientManager.js', () => {
  const mockCallTool = vi.fn();
  const mockInstance = { callTool: mockCallTool };
  return {
    MCPClientManager: {
      getInstance: vi.fn().mockReturnValue(mockInstance),
    },
    __mockCallTool: mockCallTool,
    __mockInstance: mockInstance,
  };
});

// ---------------------------------------------------------------------------
// Helpers for mcp_tool tests
// ---------------------------------------------------------------------------

function makeMcpNode(commandOverride?: string): DagNode {
  return {
    id: 'mcp-node-1',
    phase_id: 'phase-1',
    name: 'Call GitHub MCP tool',
    status: 'pending',
    retry_count: 0,
    node_type: 'mcp_tool',
    command: commandOverride ?? JSON.stringify({
      serverName: 'github',
      toolName: 'create_issue',
      args: { title: 'Test issue', body: 'Created by SpecNode' },
    }),
  };
}

/** Minimal in-memory StateManager stub that records mcp_usage rows. */
function makeMcpStateManager() {
  const rows: Array<{
    run_id: string;
    node_id: string;
    server_name: string;
    tool_name: string;
    latency_ms: number;
    success: number;
    error_message: string | null;
  }> = [];

  const prepareStub = {
    run: vi.fn((...args: unknown[]) => {
      rows.push({
        run_id: args[0] as string,
        node_id: args[1] as string,
        server_name: args[2] as string,
        tool_name: args[3] as string,
        latency_ms: args[4] as number,
        success: args[5] as number,
        error_message: args[6] as string | null,
      });
      return { changes: 1 };
    }),
  };

  return {
    getDb: vi.fn().mockReturnValue({
      prepare: vi.fn().mockReturnValue(prepareStub),
    }),
    _rows: rows,
  };
}

/** Build a NodeExecutor configured for mcp_tool testing. */
function makeMcpExecutor(stateManager?: ReturnType<typeof makeMcpStateManager>) {
  const llmRouter = {
    execute: vi.fn().mockResolvedValue({
      text: '// generated code',
      provider: 'openai',
      model: 'gpt-4',
      usage: { promptTokens: 100, completionTokens: 50 },
    }),
  };
  const commandRunner = {
    run: vi.fn().mockResolvedValue({ exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 1 }),
  };
  const retryManager = {
    canRetry: vi.fn().mockReturnValue(true),
    recordAttempt: vi.fn(),
    getAttemptCount: vi.fn().mockReturnValue(0),
    getHistory: vi.fn().mockReturnValue([]),
  };
  const budgetTracker = {
    canAfford: vi.fn().mockReturnValue(true),
    addUsage: vi.fn(),
  };
  const debuggerService = {
    generateFix: vi.fn().mockResolvedValue({
      fixedCode: '// fixed',
      explanation: 'fixed',
      confidence: 0.9,
    }),
  };
  const autoPurger = { purge: vi.fn().mockResolvedValue([]) };
  const testGenerator = { generateTestSkeleton: vi.fn().mockReturnValue(null) };
  const validationPipeline = { run: vi.fn().mockResolvedValue({ passed: true, stages: [] }) };

  const executor = new NodeExecutor({
    commandRunner: commandRunner as never,
    debugger: debuggerService as never,
    retryManager: retryManager as never,
    budgetTracker: budgetTracker as never,
    llmRouter: llmRouter as never,
    cwd: '/fake/cwd',
    runId: 'mcp-test-run',
    autoPurger: autoPurger as never,
    testGenerator: testGenerator as never,
    validationPipeline: validationPipeline as never,
    stateManager: stateManager as never,
  });

  return { executor, llmRouter, validationPipeline, retryManager };
}

describe('NodeExecutor — mcp_tool routing', () => {
  let mockCallTool: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    // Get the mock callTool function from the module (cast via unknown to satisfy TS strict checks)
    const mod = (await import('../connectivity/mcp/MCPClientManager.js')) as unknown as {
      MCPClientManager: { getInstance: () => { callTool: ReturnType<typeof vi.fn> } };
    };
    mockCallTool = mod.MCPClientManager.getInstance().callTool;
    mockCallTool.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Routing', () => {
    it('routes mcp_tool node to MCPClientManager.callTool() instead of LLM generate+validate', async () => {
      mockCallTool.mockResolvedValue([{ type: 'text', text: 'Issue created' }]);

      const { executor, llmRouter, validationPipeline } = makeMcpExecutor();
      const node = makeMcpNode();

      const result = await executor.execute(node);

      expect(result.status).toBe('SUCCESS');
      expect(mockCallTool).toHaveBeenCalledOnce();
      expect(mockCallTool).toHaveBeenCalledWith(
        'github',
        'create_issue',
        { title: 'Test issue', body: 'Created by SpecNode' },
      );
      // LLM generation and ValidationPipeline must NOT be called for mcp_tool nodes
      expect(llmRouter.execute).not.toHaveBeenCalled();
      expect(validationPipeline.run).not.toHaveBeenCalled();
    });

    it('parses serverName, toolName, and args from node.command JSON', async () => {
      mockCallTool.mockResolvedValue([]);

      const { executor } = makeMcpExecutor();
      const node = makeMcpNode(
        JSON.stringify({ serverName: 'filesystem', toolName: 'read_file', args: { path: '/tmp/test.txt' } })
      );

      await executor.execute(node);

      expect(mockCallTool).toHaveBeenCalledWith('filesystem', 'read_file', { path: '/tmp/test.txt' });
    });

    it('returns FAILED immediately when node.command is not valid JSON', async () => {
      const { executor } = makeMcpExecutor();
      const node = makeMcpNode('not-valid-json');

      const result = await executor.execute(node);

      expect(result.status).toBe('FAILED');
      expect(mockCallTool).not.toHaveBeenCalled();
    });

    it('returns FAILED when node has no command', async () => {
      const { executor } = makeMcpExecutor();
      const node = makeMcpNode(undefined);
      node.command = undefined;

      const result = await executor.execute(node);

      expect(result.status).toBe('FAILED');
      expect(result.error).toContain('no command');
    });
  });

  describe('Telemetry — success', () => {
    it('records a mcp_usage row with success=1, correct server/tool names, and latency_ms', async () => {
      mockCallTool.mockResolvedValue([{ type: 'text', text: 'OK' }]);

      const sm = makeMcpStateManager();
      const { executor } = makeMcpExecutor(sm);
      const node = makeMcpNode();

      const result = await executor.execute(node);

      expect(result.status).toBe('SUCCESS');
      expect(sm._rows).toHaveLength(1);

      const row = sm._rows[0];
      expect(row.run_id).toBe('mcp-test-run');
      expect(row.node_id).toBe('mcp-node-1');
      expect(row.server_name).toBe('github');
      expect(row.tool_name).toBe('create_issue');
      expect(row.success).toBe(1);
      expect(row.error_message).toBeNull();
      expect(typeof row.latency_ms).toBe('number');
      expect(row.latency_ms).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Telemetry — failure', () => {
    it('records success=0 and error_message when callTool throws, then returns FAILED without retrying', async () => {
      mockCallTool.mockRejectedValue(new Error('MCP server crashed'));

      const sm = makeMcpStateManager();
      const { executor, retryManager } = makeMcpExecutor(sm);
      const node = makeMcpNode();

      const result = await executor.execute(node);

      expect(result.status).toBe('FAILED');
      expect(result.error).toContain('MCP server crashed');

      // Telemetry row must be recorded even on failure
      expect(sm._rows).toHaveLength(1);
      const row = sm._rows[0];
      expect(row.success).toBe(0);
      expect(row.error_message).toBe('MCP server crashed');
      expect(row.server_name).toBe('github');
      expect(row.tool_name).toBe('create_issue');

      // RetryManager must NOT be consulted — mcp_tool failures are immediate (no retry)
      expect(retryManager.canRetry).not.toHaveBeenCalled();
    });

    it('does not set requiresHITL on mcp_tool failure (no HITL escalation)', async () => {
      mockCallTool.mockRejectedValue(new Error('Tool timed out'));

      const { executor } = makeMcpExecutor();
      const node = makeMcpNode();

      const result = await executor.execute(node);

      expect(result.status).toBe('FAILED');
      expect(result.requiresHITL).toBeFalsy();
    });
  });
});
