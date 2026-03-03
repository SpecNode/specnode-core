import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DataLoader } from './DataLoader.js';

function createMockStateManager(overrides: Record<string, any> = {}) {
  return {
    getProject: vi.fn().mockReturnValue({ id: '1', name: 'TestProject', created_at: '2026-01-01' }),
    getPhases: vi.fn().mockReturnValue([
      { id: 'phase-1', milestone_id: 'ms-1', name: 'Phase 1', status: 'active', tightness_score: null, review_metadata: null },
    ]),
    getMilestones: vi.fn().mockReturnValue([
      { id: 'ms-1', project_id: '1', name: 'v1.0', status: 'active' },
    ]),
    getDagNodes: vi.fn().mockReturnValue([
      { id: 'n1', phase_id: 'phase-1', name: 'Task 1', status: 'success', retry_count: 0, node_type: 'implementation' },
      { id: 'n2', phase_id: 'phase-1', name: 'Task 2', status: 'pending', retry_count: 0, node_type: 'test' },
    ]),
    getRepomapEntries: vi.fn().mockReturnValue([]),
    ...overrides,
  } as any;
}

describe('DataLoader', () => {
  it('load() returns a valid ProjectSnapshot', () => {
    const sm = createMockStateManager();
    const loader = new DataLoader(sm, process.cwd());
    const snapshot = loader.load();

    expect(snapshot.project).not.toBeNull();
    expect(snapshot.project!.name).toBe('TestProject');
    expect(snapshot.phases.length).toBe(1);
    expect(snapshot.milestones.length).toBe(1);
    expect(snapshot.dagNodes.length).toBe(2);
    expect(snapshot.loadedAt).toBeGreaterThan(0);
    expect(snapshot.repomapEntries).toBeNull();
    expect(snapshot.healthMetrics).toBeNull();
  });

  it('handles missing project gracefully', () => {
    const sm = createMockStateManager({ getProject: vi.fn().mockReturnValue(undefined) });
    const loader = new DataLoader(sm, process.cwd());
    const snapshot = loader.load();
    expect(snapshot.project).toBeNull();
  });

  it('handles empty phases/milestones/dagNodes', () => {
    const sm = createMockStateManager({
      getPhases: vi.fn().mockReturnValue([]),
      getMilestones: vi.fn().mockReturnValue([]),
      getDagNodes: vi.fn().mockReturnValue([]),
    });
    const loader = new DataLoader(sm, process.cwd());
    const snapshot = loader.load();
    expect(snapshot.phases).toEqual([]);
    expect(snapshot.milestones).toEqual([]);
    expect(snapshot.dagNodes).toEqual([]);
  });

  it('loadRepomapEntries() returns parsed entries', () => {
    const sm = createMockStateManager({
      getRepomapEntries: vi.fn().mockReturnValue([
        { path: '/test.ts', hash: 'abc', tokens: 100, symbols: '[]', depth_level: 'structural', imports: '[]', connectivity_score: 0, updated_at: 1 },
      ]),
    });
    const loader = new DataLoader(sm, process.cwd());
    const entries = loader.loadRepomapEntries();
    expect(entries.length).toBe(1);
    expect(entries[0].path).toBe('/test.ts');
  });

  it('loadRepomapEntries() returns empty array on error', () => {
    const sm = createMockStateManager({
      getRepomapEntries: vi.fn().mockImplementation(() => { throw new Error('db error'); }),
    });
    const loader = new DataLoader(sm, process.cwd());
    const entries = loader.loadRepomapEntries();
    expect(entries).toEqual([]);
  });

  it('refresh() returns a fresh snapshot', () => {
    const sm = createMockStateManager();
    const loader = new DataLoader(sm, process.cwd());
    const snap1 = loader.load();
    const snap2 = loader.refresh();
    expect(snap2.loadedAt).toBeGreaterThanOrEqual(snap1.loadedAt);
  });

  it('PhaseInfo node counts are computed correctly', () => {
    const sm = createMockStateManager();
    const loader = new DataLoader(sm, process.cwd());
    const snapshot = loader.load();
    const phase = snapshot.phases[0];
    expect(phase.nodeCount).toBe(2);
    expect(phase.successCount).toBe(1);
    expect(phase.pendingCount).toBe(1);
    expect(phase.failedCount).toBe(0);
  });

  it('warnings populated when data source fails', () => {
    const sm = createMockStateManager({
      getPhases: vi.fn().mockImplementation(() => { throw new Error('phases broken'); }),
    });
    const loader = new DataLoader(sm, process.cwd());
    const snapshot = loader.load();
    expect(snapshot.warnings.some(w => w.includes('DataLoader: getPhases failed: phases broken'))).toBe(true);
  });

  describe('loadAgentRuns', () => {
    it('returns mapped agent runs from StateManager', () => {
      const sm = createMockStateManager({
        getSubagentRuns: vi.fn().mockReturnValue([
          { id: 's1', name: 'agent-1', model: 'gpt-4', provider: 'openai', strategy: 'direct', status: 'completed', input_tokens: 100, output_tokens: 200, duration_ms: 5000, error: null, created_at: '2026-01-01' },
        ]),
        getMoaRuns: vi.fn().mockReturnValue([
          { id: 'm1', status: 'completed', layer_count: 2, total_proposals: 4, input_tokens: 500, output_tokens: 600, duration_ms: 10000, created_at: '2026-01-01' },
        ]),
      });
      const loader = new DataLoader(sm, process.cwd());
      const result = loader.loadAgentRuns();
      expect(result.subagentRuns).toHaveLength(1);
      expect(result.subagentRuns[0].name).toBe('agent-1');
      expect(result.subagentRuns[0].durationMs).toBe(5000);
      expect(result.moaRuns).toHaveLength(1);
      expect(result.moaRuns[0].layerCount).toBe(2);
    });

    it('returns empty arrays on error', () => {
      const sm = createMockStateManager({
        getSubagentRuns: vi.fn().mockImplementation(() => { throw new Error('boom'); }),
        getMoaRuns: vi.fn().mockImplementation(() => { throw new Error('boom'); }),
      });
      const loader = new DataLoader(sm, process.cwd());
      const result = loader.loadAgentRuns();
      expect(result.subagentRuns).toEqual([]);
      expect(result.moaRuns).toEqual([]);
    });
  });

  describe('loadActivityLog', () => {
    it('returns activity entries from lifecycle data', () => {
      const sm = createMockStateManager({
        getAllCurrentModes: vi.fn().mockReturnValue([
          { phase_number: 1, mode: 'plan', transitioned_at: '2026-01-01T12:00:00Z' },
        ]),
        getLifecycleHistory: vi.fn().mockReturnValue([
          { id: 1, phase_number: 1, mode: 'discuss', triggered_by: 'user', metadata: null, transitioned_at: '2026-01-01T10:00:00Z' },
          { id: 2, phase_number: 1, mode: 'plan', triggered_by: 'user', metadata: null, transitioned_at: '2026-01-01T12:00:00Z' },
        ]),
      });
      const loader = new DataLoader(sm, process.cwd());
      const entries = loader.loadActivityLog();
      expect(entries.length).toBeGreaterThanOrEqual(2);
      expect(entries[0].phaseNumber).toBe(1);
    });

    it('returns empty array on error', () => {
      const sm = createMockStateManager({
        getAllCurrentModes: vi.fn().mockImplementation(() => { throw new Error('fail'); }),
      });
      const loader = new DataLoader(sm, process.cwd());
      const entries = loader.loadActivityLog();
      expect(entries).toEqual([]);
    });
  });
});
