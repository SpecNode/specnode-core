import { describe, it, expect } from 'vitest';
import { topoSort } from './topoSort.js';

describe('topoSort', () => {
  it('sorts nodes with no dependencies', () => {
    const nodes = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
    ];
    const deps = new Map<string, string[]>();
    const result = topoSort(nodes, deps);
    expect(result.sorted).toHaveLength(3);
    expect(result.cycleDetected).toBe(false);
    expect(result.depths.get('a')).toBe(0);
    expect(result.depths.get('b')).toBe(0);
    expect(result.depths.get('c')).toBe(0);
  });

  it('sorts linear dependency chain', () => {
    const nodes = [
      { id: 'c', name: 'C' },
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ];
    // a -> b -> c
    const deps = new Map<string, string[]>([
      ['a', []],
      ['b', ['a']],
      ['c', ['b']],
    ]);
    const result = topoSort(nodes, deps);
    expect(result.cycleDetected).toBe(false);
    const ids = result.sorted.map(n => n.id);
    expect(ids.indexOf('a')).toBeLessThan(ids.indexOf('b'));
    expect(ids.indexOf('b')).toBeLessThan(ids.indexOf('c'));
    expect(result.depths.get('a')).toBe(0);
    expect(result.depths.get('b')).toBe(1);
    expect(result.depths.get('c')).toBe(2);
  });

  it('handles diamond dependency', () => {
    const nodes = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
      { id: 'd', name: 'D' },
    ];
    // a -> b, a -> c, b -> d, c -> d
    const deps = new Map<string, string[]>([
      ['a', []],
      ['b', ['a']],
      ['c', ['a']],
      ['d', ['b', 'c']],
    ]);
    const result = topoSort(nodes, deps);
    expect(result.cycleDetected).toBe(false);
    const ids = result.sorted.map(n => n.id);
    expect(ids.indexOf('a')).toBeLessThan(ids.indexOf('b'));
    expect(ids.indexOf('a')).toBeLessThan(ids.indexOf('c'));
    expect(ids.indexOf('b')).toBeLessThan(ids.indexOf('d'));
    expect(ids.indexOf('c')).toBeLessThan(ids.indexOf('d'));
    expect(result.depths.get('d')).toBe(2);
  });

  it('detects cycles', () => {
    const nodes = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ];
    // a -> b, b -> a (cycle)
    const deps = new Map<string, string[]>([
      ['a', ['b']],
      ['b', ['a']],
    ]);
    const result = topoSort(nodes, deps);
    expect(result.cycleDetected).toBe(true);
    expect(result.sorted).toHaveLength(2);
  });

  it('handles empty input', () => {
    const result = topoSort([], new Map());
    expect(result.sorted).toEqual([]);
    expect(result.cycleDetected).toBe(false);
  });

  it('ignores deps pointing to non-existent nodes', () => {
    const nodes = [{ id: 'a', name: 'A' }];
    const deps = new Map<string, string[]>([['a', ['nonexistent']]]);
    const result = topoSort(nodes, deps);
    expect(result.sorted).toHaveLength(1);
    expect(result.cycleDetected).toBe(false);
    expect(result.depths.get('a')).toBe(0);
  });
});
