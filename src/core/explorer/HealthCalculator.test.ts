import { describe, it, expect } from 'vitest';
import { HealthCalculator } from './HealthCalculator.js';
import type { PhaseInfo, RoadmapPhase } from './types.js';
import type { DagNode, RepomapRow } from '../StateManager.js';

function makeRoadmapPhase(number: number, completed: boolean, dependsOn: number[] = []): RoadmapPhase {
  return { number, name: `Phase ${number}`, completed, goal: '', dependsOn, featureSlug: '', featureNumber: null, successCriteria: [], milestone: 'v1.0', planCount: 'TBD', status: completed ? 'Complete' : 'Not started' };
}

function makeDagNode(id: string, status: string): DagNode {
  return { id, phase_id: 'p1', name: id, status: status as any, retry_count: 0, node_type: 'implementation' };
}

function makeRepomapRow(path: string): RepomapRow {
  return { path, hash: 'h', tokens: 100, symbols: null, depth_level: 'structural', imports: null, connectivity_score: 0, updated_at: 1 };
}

describe('HealthCalculator', () => {
  it('all complete -> Excellent rating', () => {
    const roadmap = Array.from({ length: 5 }, (_, i) => makeRoadmapPhase(i + 1, true));
    const nodes = Array.from({ length: 10 }, (_, i) => makeDagNode(`n${i}`, 'success'));
    const repomap = [
      ...Array.from({ length: 10 }, (_, i) => makeRepomapRow(`src/file${i}.ts`)),
      ...Array.from({ length: 10 }, (_, i) => makeRepomapRow(`src/file${i}.test.ts`)),
    ];
    const result = HealthCalculator.compute([], roadmap, nodes, repomap);
    expect(result.compositeScore).toBeGreaterThanOrEqual(90);
    expect(result.ratingBand).toBe('Excellent');
  });

  it('mixed state -> Healthy rating', () => {
    const roadmap = Array.from({ length: 10 }, (_, i) => makeRoadmapPhase(i + 1, i < 7));
    const nodes = [
      ...Array.from({ length: 10 }, (_, i) => makeDagNode(`s${i}`, 'success')),
      ...Array.from({ length: 3 }, (_, i) => makeDagNode(`p${i}`, 'pending')),
      ...Array.from({ length: 2 }, (_, i) => makeDagNode(`f${i}`, 'failed')),
    ];
    const result = HealthCalculator.compute([], roadmap, nodes, null);
    expect(result.compositeScore).toBeGreaterThanOrEqual(50);
    expect(result.compositeScore).toBeLessThan(90);
  });

  it('poor state -> Unhealthy rating', () => {
    const roadmap = Array.from({ length: 10 }, (_, i) => makeRoadmapPhase(i + 1, i < 2));
    const nodes = [
      ...Array.from({ length: 2 }, (_, i) => makeDagNode(`s${i}`, 'success')),
      ...Array.from({ length: 8 }, (_, i) => makeDagNode(`f${i}`, 'failed')),
    ];
    const result = HealthCalculator.compute([], roadmap, nodes, null);
    expect(result.compositeScore).toBeLessThan(50);
    expect(result.ratingBand).toBe('Unhealthy');
  });

  it('empty data -> sensible defaults', () => {
    const result = HealthCalculator.compute([], [], [], null);
    expect(typeof result.compositeScore).toBe('number');
    expect(isNaN(result.compositeScore)).toBe(false);
    expect(result.ratingBand).toBeDefined();
  });

  it('stale phase count identifies phases with met dependencies', () => {
    const roadmap = [
      makeRoadmapPhase(5, true),
      makeRoadmapPhase(6, false, [5]),
    ];
    const result = HealthCalculator.compute([], roadmap, [], null);
    expect(result.stalePhaseCount).toBe(1);
  });

  it('test coverage rate correctly categorizes test files', () => {
    const repomap = [
      makeRepomapRow('src/app.ts'),
      makeRepomapRow('src/utils.ts'),
      makeRepomapRow('src/app.test.ts'),
      makeRepomapRow('src/utils.spec.ts'),
    ];
    const result = HealthCalculator.compute([], [], [], repomap);
    expect(result.testCoverageRate).toBe(1); // 2 test files / 2 source files
  });

  it('budget health defaults to 1.0', () => {
    const result = HealthCalculator.compute([], [], [], null);
    expect(result.budgetHealth).toBe(1.0);
  });
});
