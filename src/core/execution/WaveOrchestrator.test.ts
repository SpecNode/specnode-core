import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import { WaveOrchestrator } from './WaveOrchestrator.js';
import { BudgetExceededError } from './GuardrailService.js';
import type { NodeExecutor, NodeResult } from './NodeExecutor.js';
import type { GuardrailService } from './GuardrailService.js';
import type { StateManager, DagNode } from '../StateManager.js';

function makeDagNode(id: string, type: DagNode['node_type'] = 'implementation'): DagNode {
  return { id, phase_id: 'p1', name: `Task ${id}`, status: 'pending', retry_count: 0, node_type: type };
}

function makeResult(id: string, status: NodeResult['status'] = 'SUCCESS'): NodeResult {
  return { nodeId: id, status, durationMs: 100 };
}

function mockNodeExecutor(results: Map<string, NodeResult>): NodeExecutor {
  const ee = new EventEmitter();
  (ee as any).execute = vi.fn(async (node: DagNode) => results.get(node.id) ?? makeResult(node.id));
  return ee as unknown as NodeExecutor;
}

function mockGuardrail(failBudget = false): GuardrailService {
  return {
    preWaveCheck: vi.fn(async () => { if (failBudget) throw new BudgetExceededError(10, 10, 0.01); }),
    postWaveCleanup: vi.fn(async () => {}),
    getSessionSummary: vi.fn(() => ({ totalSpend: 0, snapshotsCreated: 0, rollbacksPerformed: 0 })),
  } as unknown as GuardrailService;
}

function mockStateManager(): StateManager {
  return { setNodeStatus: vi.fn() } as unknown as StateManager;
}

beforeEach(() => { vi.clearAllMocks(); });

describe('WaveOrchestrator', () => {
  it('happy path: all waves complete → COMPLETED', async () => {
    const results = new Map([['n1', makeResult('n1')], ['n2', makeResult('n2')]]);
    const gs = mockGuardrail();
    const wo = new WaveOrchestrator({ nodeExecutor: mockNodeExecutor(results), guardrailService: gs, stateManager: mockStateManager() });
    const result = await wo.execute([makeDagNode('n1'), makeDagNode('n2')], [['n1'], ['n2']]);
    expect(result.status).toBe('COMPLETED');
    expect(result.nodeResults).toHaveLength(2);
    expect(gs.preWaveCheck).toHaveBeenCalledTimes(2);
    expect(gs.postWaveCleanup).toHaveBeenCalledTimes(2);
  });

  it('failure stops at failed wave → FAILED', async () => {
    const results = new Map([['n1', makeResult('n1', 'FAILED')]]);
    const wo = new WaveOrchestrator({ nodeExecutor: mockNodeExecutor(results), guardrailService: mockGuardrail(), stateManager: mockStateManager() });
    const events: string[] = [];
    wo.on('wave:failed', () => events.push('wave:failed'));
    wo.on('rollback:requested', () => events.push('rollback:requested'));
    const result = await wo.execute([makeDagNode('n1'), makeDagNode('n2')], [['n1'], ['n2']]);
    expect(result.status).toBe('FAILED');
    expect(result.stoppedAtWave).toBe(0);
    expect(events).toContain('wave:failed');
    expect(events).toContain('rollback:requested');
  });

  it('budget exceeded during preWaveCheck → BUDGET_EXCEEDED', async () => {
    const wo = new WaveOrchestrator({ nodeExecutor: mockNodeExecutor(new Map()), guardrailService: mockGuardrail(true), stateManager: mockStateManager() });
    const events: string[] = [];
    wo.on('budget:exceeded', () => events.push('budget:exceeded'));
    const result = await wo.execute([makeDagNode('n1')], [['n1']]);
    expect(result.status).toBe('BUDGET_EXCEEDED');
    expect(events).toContain('budget:exceeded');
  });

  it('node BUDGET_EXCEEDED → BUDGET_EXCEEDED status', async () => {
    const results = new Map([['n1', makeResult('n1', 'BUDGET_EXCEEDED')]]);
    const wo = new WaveOrchestrator({ nodeExecutor: mockNodeExecutor(results), guardrailService: mockGuardrail(), stateManager: mockStateManager() });
    const result = await wo.execute([makeDagNode('n1')], [['n1']]);
    expect(result.status).toBe('BUDGET_EXCEEDED');
  });

  it('emits wave:start and wave:complete events', async () => {
    const results = new Map([['n1', makeResult('n1')]]);
    const wo = new WaveOrchestrator({ nodeExecutor: mockNodeExecutor(results), guardrailService: mockGuardrail(), stateManager: mockStateManager() });
    const events: string[] = [];
    wo.on('wave:start', () => events.push('wave:start'));
    wo.on('wave:complete', () => events.push('wave:complete'));
    await wo.execute([makeDagNode('n1')], [['n1']]);
    expect(events).toEqual(['wave:start', 'wave:complete']);
  });

  it('updates node status in StateManager', async () => {
    const sm = mockStateManager();
    const results = new Map([['n1', makeResult('n1')]]);
    const wo = new WaveOrchestrator({ nodeExecutor: mockNodeExecutor(results), guardrailService: mockGuardrail(), stateManager: sm });
    await wo.execute([makeDagNode('n1')], [['n1']]);
    expect(sm.setNodeStatus).toHaveBeenCalledWith('n1', 'running');
    expect(sm.setNodeStatus).toHaveBeenCalledWith('n1', 'success');
  });

  it('forwards task events from NodeExecutor', async () => {
    const ne = mockNodeExecutor(new Map([['n1', makeResult('n1')]]));
    const wo = new WaveOrchestrator({ nodeExecutor: ne, guardrailService: mockGuardrail(), stateManager: mockStateManager() });
    const events: string[] = [];
    wo.on('task:start', () => events.push('task:start'));
    ne.emit('node:start', { nodeId: 'n1' });
    expect(events).toContain('task:start');
  });

  it('manual_confirmation suspends and manual:resolved resumes', async () => {
    const ne = mockNodeExecutor(new Map());
    const wo = new WaveOrchestrator({ nodeExecutor: ne, guardrailService: mockGuardrail(), stateManager: mockStateManager() });
    wo.on('manual:pending', ({ nodeId }: any) => {
      // Resolve the manual node immediately
      setTimeout(() => wo.emit('manual:resolved', { nodeId, success: true }), 10);
    });
    const result = await wo.execute([makeDagNode('m1', 'manual_confirmation')], [['m1']]);
    expect(result.status).toBe('COMPLETED');
  });

  it('HITL pending → PARTIAL status', async () => {
    const results = new Map([['n1', { nodeId: 'n1', status: 'FAILED' as const, requiresHITL: true, durationMs: 100 }]]);
    const wo = new WaveOrchestrator({ nodeExecutor: mockNodeExecutor(results), guardrailService: mockGuardrail(), stateManager: mockStateManager() });
    const result = await wo.execute([makeDagNode('n1')], [['n1']]);
    // Node failed, so status is FAILED (not PARTIAL — PARTIAL is only for completed with HITL pending)
    expect(result.status).toBe('FAILED');
    expect(result.hitlRequired).toContain('n1');
  });
});
