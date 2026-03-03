import { describe, it, expect } from 'vitest';
import { toposort, detectCycle, getWaves } from './toposort.js';
import type { PlanNodeSchema } from './schema.js';

// ---------------------------------------------------------------------------
// Factory helper
// ---------------------------------------------------------------------------

function node(id: string, deps: string[] = [], type: PlanNodeSchema['node_type'] = 'implementation'): PlanNodeSchema {
  return {
    id,
    title: `Task ${id}`,
    node_type: type,
    command: `echo ${id}`,
    depends_on: deps,
  };
}

// ---------------------------------------------------------------------------
// toposort
// ---------------------------------------------------------------------------

describe('toposort', () => {
  it('returns empty array for empty input', () => {
    expect(toposort([])).toEqual([]);
  });

  it('returns single node', () => {
    expect(toposort([node('a')])).toEqual(['a']);
  });

  it('sorts a linear chain', () => {
    const result = toposort([node('c', ['b']), node('b', ['a']), node('a')]);
    expect(result.indexOf('a')).toBeLessThan(result.indexOf('b'));
    expect(result.indexOf('b')).toBeLessThan(result.indexOf('c'));
  });

  it('sorts a diamond DAG', () => {
    const nodes = [
      node('d', ['b', 'c']),
      node('b', ['a']),
      node('c', ['a']),
      node('a'),
    ];
    const result = toposort(nodes);
    expect(result.indexOf('a')).toBeLessThan(result.indexOf('b'));
    expect(result.indexOf('a')).toBeLessThan(result.indexOf('c'));
    expect(result.indexOf('b')).toBeLessThan(result.indexOf('d'));
    expect(result.indexOf('c')).toBeLessThan(result.indexOf('d'));
  });

  it('throws on cycle', () => {
    const nodes = [node('a', ['b']), node('b', ['a'])];
    expect(() => toposort(nodes)).toThrow(/Cycle detected/);
  });

  it('handles multi-root graph', () => {
    const nodes = [node('a'), node('b'), node('c', ['a', 'b'])];
    const result = toposort(nodes);
    expect(result.indexOf('a')).toBeLessThan(result.indexOf('c'));
    expect(result.indexOf('b')).toBeLessThan(result.indexOf('c'));
  });

  it('handles a complex DAG', () => {
    const nodes = [
      node('a'),
      node('b', ['a']),
      node('c', ['a']),
      node('d', ['b']),
      node('e', ['b', 'c']),
      node('f', ['d', 'e']),
    ];
    const result = toposort(nodes);
    expect(result).toHaveLength(6);
    // Verify all dependency constraints
    for (const n of nodes) {
      for (const dep of n.depends_on) {
        expect(result.indexOf(dep)).toBeLessThan(result.indexOf(n.id));
      }
    }
  });
});

// ---------------------------------------------------------------------------
// detectCycle
// ---------------------------------------------------------------------------

describe('detectCycle', () => {
  it('returns null for acyclic graph', () => {
    expect(detectCycle([node('a'), node('b', ['a'])])).toBeNull();
  });

  it('detects a 2-node cycle', () => {
    const cycle = detectCycle([node('a', ['b']), node('b', ['a'])]);
    expect(cycle).not.toBeNull();
    expect(cycle!.length).toBeGreaterThanOrEqual(3); // cycle includes repeated node
  });

  it('detects a 3-node cycle', () => {
    const cycle = detectCycle([
      node('a', ['c']),
      node('b', ['a']),
      node('c', ['b']),
    ]);
    expect(cycle).not.toBeNull();
    expect(cycle!.length).toBeGreaterThanOrEqual(4);
  });

  it('returns null for disconnected acyclic subgraphs', () => {
    const nodes = [
      node('a'),
      node('b', ['a']),
      node('c'),
      node('d', ['c']),
    ];
    expect(detectCycle(nodes)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// getWaves
// ---------------------------------------------------------------------------

describe('getWaves', () => {
  it('returns empty for empty input', () => {
    expect(getWaves([])).toEqual([]);
  });

  it('groups roots into the first wave', () => {
    const waves = getWaves([node('a'), node('b'), node('c')]);
    expect(waves).toHaveLength(1);
    expect(waves[0]).toEqual(expect.arrayContaining(['a', 'b', 'c']));
  });

  it('places dependents in later waves', () => {
    const waves = getWaves([node('a'), node('b', ['a'])]);
    expect(waves).toHaveLength(2);
    expect(waves[0]).toContain('a');
    expect(waves[1]).toContain('b');
  });

  it('creates 3 waves for a diamond', () => {
    const waves = getWaves([
      node('a'),
      node('b', ['a']),
      node('c', ['a']),
      node('d', ['b', 'c']),
    ]);
    expect(waves).toHaveLength(3);
    expect(waves[0]).toContain('a');
    expect(waves[1]).toEqual(expect.arrayContaining(['b', 'c']));
    expect(waves[2]).toContain('d');
  });

  it('manual_confirmation blocks downstream nodes', () => {
    const waves = getWaves([
      node('a', [], 'manual_confirmation'),
      node('b', ['a']),
      node('c', ['b']),
    ]);
    // Wave 0: [a], then blocked flag set, remaining dumped into wave 1
    expect(waves).toHaveLength(2);
    expect(waves[0]).toContain('a');
    expect(waves[1]).toEqual(expect.arrayContaining(['b', 'c']));
  });

  it('puts all-parallel nodes in one wave', () => {
    const waves = getWaves([node('x'), node('y'), node('z')]);
    expect(waves).toHaveLength(1);
    expect(waves[0]).toHaveLength(3);
  });

  it('handles stuck dependencies by dumping remaining into final wave', () => {
    // Node referencing a dependency that doesn't exist in the node list
    const orphan = node('b', ['missing']);
    const waves = getWaves([node('a'), orphan]);
    // 'a' goes first, then 'b' is stuck — dumped into final wave
    expect(waves.length).toBeGreaterThanOrEqual(2);
    expect(waves[waves.length - 1]).toContain('b');
  });
});
