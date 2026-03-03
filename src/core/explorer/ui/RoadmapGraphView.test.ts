import { describe, it, expect } from 'vitest';
import { buildGraphRows } from './RoadmapGraphView.js';
import type { RoadmapPhase } from '../types.js';

function makePhase(num: number, name: string, deps: number[] = [], completed = false): RoadmapPhase {
  return {
    number: num,
    name,
    completed,
    goal: `Goal for ${name}`,
    dependsOn: deps,
    featureSlug: '',
    featureNumber: null,
    successCriteria: [],
    milestone: 'v1.0',
    planCount: '0',
    status: completed ? 'shipped' : 'pending',
  };
}

describe('buildGraphRows', () => {
  it('returns empty for no phases', () => {
    expect(buildGraphRows([])).toEqual([]);
  });

  it('assigns depth 0 to independent phases', () => {
    const phases = [makePhase(1, 'A'), makePhase(2, 'B'), makePhase(3, 'C')];
    const rows = buildGraphRows(phases);
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.depth).toBe(0);
    }
  });

  it('computes correct depths for linear chain', () => {
    const phases = [
      makePhase(1, 'A'),
      makePhase(2, 'B', [1]),
      makePhase(3, 'C', [2]),
    ];
    const rows = buildGraphRows(phases);
    const depthMap = new Map(rows.map(r => [r.phase.number, r.depth]));
    expect(depthMap.get(1)).toBe(0);
    expect(depthMap.get(2)).toBe(1);
    expect(depthMap.get(3)).toBe(2);
  });

  it('computes children correctly', () => {
    const phases = [
      makePhase(1, 'A'),
      makePhase(2, 'B', [1]),
      makePhase(3, 'C', [1]),
    ];
    const rows = buildGraphRows(phases);
    const aRow = rows.find(r => r.phase.number === 1)!;
    expect(aRow.children.sort()).toEqual([2, 3]);
  });

  it('handles diamond dependencies', () => {
    const phases = [
      makePhase(1, 'A'),
      makePhase(2, 'B', [1]),
      makePhase(3, 'C', [1]),
      makePhase(4, 'D', [2, 3]),
    ];
    const rows = buildGraphRows(phases);
    const depthMap = new Map(rows.map(r => [r.phase.number, r.depth]));
    expect(depthMap.get(1)).toBe(0);
    expect(depthMap.get(2)).toBe(1);
    expect(depthMap.get(3)).toBe(1);
    expect(depthMap.get(4)).toBe(2);
  });
});
