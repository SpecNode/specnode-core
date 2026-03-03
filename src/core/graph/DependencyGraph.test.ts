import { describe, it, expect } from 'vitest';
import { DependencyGraph } from './DependencyGraph.js';
import { RoadmapParser } from '../explorer/RoadmapParser.js';
import type { RoadmapPhase } from '../explorer/types.js';

function makePhase(number: number, dependsOn: number[] = [], overrides: Partial<RoadmapPhase> = {}): RoadmapPhase {
  return {
    number,
    name: `Phase ${number}`,
    completed: false,
    goal: `Goal for phase ${number}`,
    dependsOn,
    featureSlug: `phase-${number}`,
    featureNumber: null,
    successCriteria: [],
    milestone: 'v2.3',
    planCount: '0/0',
    status: 'Not started',
    ...overrides,
  };
}

describe('DependencyGraph', () => {
  // -----------------------------------------------------------------------
  // Construction
  // -----------------------------------------------------------------------
  describe('construction', () => {
    it('builds from empty array', () => {
      const graph = DependencyGraph.fromPhases([]);
      expect(graph.size).toBe(0);
      expect(graph.phases()).toEqual([]);
      expect(graph.roots()).toEqual([]);
    });

    it('builds from single phase with no dependencies', () => {
      const graph = DependencyGraph.fromPhases([makePhase(1)]);
      expect(graph.size).toBe(1);
      expect(graph.roots()).toHaveLength(1);
      expect(graph.roots()[0].number).toBe(1);
      expect(graph.topologicalOrder()).toEqual([1]);
    });

    it('builds from linear chain', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [2]),
      ]);
      expect(graph.size).toBe(3);
      expect(graph.topologicalOrder()).toEqual([1, 2, 3]);
      expect(graph.roots()).toHaveLength(1);
      expect(graph.roots()[0].number).toBe(1);
    });

    it('builds from diamond DAG', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4, [2, 3]),
      ]);
      expect(graph.size).toBe(4);
      const order = graph.topologicalOrder();
      expect(order[0]).toBe(1);
      expect(order[order.length - 1]).toBe(4);
      expect(graph.roots()).toHaveLength(1);
      expect(graph.roots()[0].number).toBe(1);
    });
  });

  // -----------------------------------------------------------------------
  // directDependencies
  // -----------------------------------------------------------------------
  describe('directDependencies', () => {
    it('returns empty array for root phase', () => {
      const graph = DependencyGraph.fromPhases([makePhase(1), makePhase(2, [1])]);
      expect(graph.directDependencies(1)).toEqual([]);
    });

    it('returns direct dependencies only', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [2]),
      ]);
      expect(graph.directDependencies(3)).toEqual([2]);
    });

    it('returns sorted dependencies', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(3),
        makePhase(5),
        makePhase(10, [5, 3, 1]),
      ]);
      expect(graph.directDependencies(10)).toEqual([1, 3, 5]);
    });
  });

  // -----------------------------------------------------------------------
  // directDependants
  // -----------------------------------------------------------------------
  describe('directDependants', () => {
    it('returns empty array for leaf phase', () => {
      const graph = DependencyGraph.fromPhases([makePhase(1), makePhase(2, [1])]);
      expect(graph.directDependants(2)).toEqual([]);
    });

    it('returns direct dependants only', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [2]),
      ]);
      expect(graph.directDependants(1)).toEqual([2]);
    });

    it('returns multiple dependants', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
      ]);
      expect(graph.directDependants(1)).toEqual([2, 3]);
    });
  });

  // -----------------------------------------------------------------------
  // allAncestors
  // -----------------------------------------------------------------------
  describe('allAncestors', () => {
    it('returns empty for root', () => {
      const graph = DependencyGraph.fromPhases([makePhase(1), makePhase(2, [1])]);
      expect(graph.allAncestors(1)).toEqual([]);
    });

    it('returns transitive closure', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [2]),
      ]);
      expect(graph.allAncestors(3)).toEqual([1, 2]);
    });

    it('returns all ancestors in diamond', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4, [2, 3]),
      ]);
      expect(graph.allAncestors(4)).toEqual([1, 2, 3]);
    });
  });

  // -----------------------------------------------------------------------
  // allDescendants
  // -----------------------------------------------------------------------
  describe('allDescendants', () => {
    it('returns empty for leaf', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [2]),
        makePhase(4, [3]),
      ]);
      expect(graph.allDescendants(4)).toEqual([]);
    });

    it('returns transitive closure', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [2]),
      ]);
      expect(graph.allDescendants(1)).toEqual([2, 3]);
    });

    it('returns all descendants in diamond', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4, [2, 3]),
      ]);
      expect(graph.allDescendants(1)).toEqual([2, 3, 4]);
    });
  });

  // -----------------------------------------------------------------------
  // phase and roots
  // -----------------------------------------------------------------------
  describe('phase and roots', () => {
    it('phase() returns phase by number', () => {
      const graph = DependencyGraph.fromPhases([makePhase(1), makePhase(2, [1])]);
      const p = graph.phase(2);
      expect(p).toBeDefined();
      expect(p!.number).toBe(2);
      expect(p!.name).toBe('Phase 2');
    });

    it('phase() returns undefined for non-existent phase', () => {
      const graph = DependencyGraph.fromPhases([makePhase(1)]);
      expect(graph.phase(99)).toBeUndefined();
    });

    it('roots() returns multiple roots', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4),
      ]);
      const rootNums = graph.roots().map(r => r.number).sort((a, b) => a - b);
      expect(rootNums).toEqual([1, 4]);
    });
  });

  // -----------------------------------------------------------------------
  // Cycle detection
  // -----------------------------------------------------------------------
  describe('cycle detection', () => {
    it('throws on direct cycle (A->B->A)', () => {
      expect(() => {
        DependencyGraph.fromPhases([
          makePhase(1, [2]),
          makePhase(2, [1]),
        ]);
      }).toThrow(/Circular dependency detected/);
    });

    it('throws on indirect cycle (A->B->C->A)', () => {
      expect(() => {
        DependencyGraph.fromPhases([
          makePhase(1, [3]),
          makePhase(2, [1]),
          makePhase(3, [2]),
        ]);
      }).toThrow(/Circular dependency detected/);
    });

    it('non-strict mode allows cycles', () => {
      const graph = DependencyGraph.fromPhases(
        [makePhase(1, [2]), makePhase(2, [1])],
        { strict: false },
      );
      expect(graph.hasCycle()).toBe(true);
    });

    it('acyclic graph hasCycle returns false', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [2]),
      ]);
      expect(graph.hasCycle()).toBe(false);
    });
  });

  // -----------------------------------------------------------------------
  // Missing references
  // -----------------------------------------------------------------------
  describe('missing references', () => {
    it('strict mode throws on missing phase reference', () => {
      expect(() => {
        DependencyGraph.fromPhases([
          makePhase(1),
          makePhase(2, [99]),
        ]);
      }).toThrow(/Phase 99.*does not exist/);
    });

    it('non-strict mode warns on missing phase reference', () => {
      const graph = DependencyGraph.fromPhases(
        [makePhase(1), makePhase(2, [99])],
        { strict: false },
      );
      expect(graph.warnings.some(w => w.includes('Phase 99'))).toBe(true);
    });

    it('missing reference is excluded from dependency set', () => {
      const graph = DependencyGraph.fromPhases(
        [makePhase(1), makePhase(2, [99])],
        { strict: false },
      );
      expect(graph.directDependencies(2)).toEqual([]);
    });
  });

  // -----------------------------------------------------------------------
  // Topological order
  // -----------------------------------------------------------------------
  describe('topologicalOrder', () => {
    it('returns valid topological order for complex DAG', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4, [2]),
        makePhase(5, [3]),
        makePhase(6, [4, 5]),
      ]);
      const order = graph.topologicalOrder();
      expect(order).toHaveLength(6);
      // For every phase in the order, all its dependencies appear earlier
      for (let i = 0; i < order.length; i++) {
        const deps = graph.directDependencies(order[i]);
        for (const dep of deps) {
          expect(order.indexOf(dep)).toBeLessThan(i);
        }
      }
    });

    it('deterministic order for same input', () => {
      const phases = [
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4, [2, 3]),
      ];
      const graph1 = DependencyGraph.fromPhases(phases);
      const graph2 = DependencyGraph.fromPhases(phases);
      expect(graph1.topologicalOrder()).toEqual(graph2.topologicalOrder());
    });
  });

  // -----------------------------------------------------------------------
  // toJSON
  // -----------------------------------------------------------------------
  describe('toJSON', () => {
    it('returns correct JSON structure', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1, 2]),
      ]);
      const json = graph.toJSON();
      expect(json.phases).toHaveLength(3);
      expect(json.phases[0]).toEqual({ number: 1, name: 'Phase 1', dependsOn: [] });
      expect(json.edges).toContainEqual([2, 1]);
      expect(json.edges).toContainEqual([3, 1]);
      expect(json.edges).toContainEqual([3, 2]);
      expect(json.topologicalOrder).toEqual([1, 2, 3]);
    });
  });

  // -----------------------------------------------------------------------
  // Decimal phase numbers
  // -----------------------------------------------------------------------
  describe('decimal phase numbers', () => {
    it('handles decimal phase numbers correctly', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(5),
        makePhase(5.1, [5]),
      ]);
      expect(graph.directDependencies(5.1)).toEqual([5]);
      expect(graph.directDependants(5)).toEqual([5.1]);
      const order = graph.topologicalOrder();
      expect(order.indexOf(5)).toBeLessThan(order.indexOf(5.1));
    });
  });

  // -----------------------------------------------------------------------
  // RoadmapParser dependency formats
  // -----------------------------------------------------------------------
  describe('RoadmapParser dependency formats', () => {
    it('parses v2.1 format: **Depends on**: Phase N', () => {
      const content = `## Milestone v2.1\n\n### Phase 7: Test Feature\n**Goal:** Test goal\n**Depends on**: Phase 6, Phase 4\n`;
      const result = RoadmapParser.parse(content);
      const phase = result.phases.find(p => p.number === 7);
      expect(phase).toBeDefined();
      expect(phase!.dependsOn.sort((a, b) => a - b)).toEqual([4, 6]);
    });

    it('parses v2.2 format: **Depends on:** Phase N', () => {
      const content = `## Milestone v2.2\n\n### Phase 12: Another Feature\n**Goal:** Test goal\n**Depends on:** Phase 4, Phase 11\n`;
      const result = RoadmapParser.parse(content);
      const phase = result.phases.find(p => p.number === 12);
      expect(phase).toBeDefined();
      expect(phase!.dependsOn.sort((a, b) => a - b)).toEqual([4, 11]);
    });

    it('parses v2.3 format: **Depends on:** N (bare numbers)', () => {
      const content = `## Milestone v2.3\n\n### Phase 29: YOLO Feature\n**Goal:** Test goal\n**Depends on:** 27, 28\n`;
      const result = RoadmapParser.parse(content);
      const phase = result.phases.find(p => p.number === 29);
      expect(phase).toBeDefined();
      expect(phase!.dependsOn.sort((a, b) => a - b)).toEqual([27, 28]);
    });

    it('parses None dependency', () => {
      const content = `## Milestone v2.3\n\n### Phase 27: Dep Graph\n**Goal:** Test goal\n**Depends on:** None\n`;
      const result = RoadmapParser.parse(content);
      const phase = result.phases.find(p => p.number === 27);
      expect(phase).toBeDefined();
      expect(phase!.dependsOn).toEqual([]);
    });

    it('parses v2.x shipped baseline', () => {
      const content = `## Milestone v2.3\n\n### Phase 27: Dep Graph\n**Goal:** Test goal\n**Depends on:** v2.2 shipped\n`;
      const result = RoadmapParser.parse(content);
      const phase = result.phases.find(p => p.number === 27);
      expect(phase).toBeDefined();
      expect(phase!.dependsOn).toEqual([]);
    });
  });

  // -----------------------------------------------------------------------
  // Integration test (inline fixture — does not depend on live ROADMAP.md)
  // -----------------------------------------------------------------------
  describe('integration', () => {
    it('builds valid graph from multi-phase roadmap', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(27, [], { name: 'Dependency Graph' }),
        makePhase(28, [27], { name: 'Phase Reordering' }),
        makePhase(29, [27, 28], { name: 'YOLO Orchestrator' }),
        makePhase(30, [29], { name: 'Discuss v2' }),
        makePhase(31, [29], { name: 'Plan Assessment' }),
        makePhase(32, [30, 31], { name: 'Phase Pipeline' }),
        makePhase(33, [32], { name: 'Milestone YOLO' }),
        makePhase(34, [], { name: 'Status Dashboard' }),
      ]);
      expect(graph.size).toBeGreaterThanOrEqual(8);
      const phase27 = graph.phase(27);
      expect(phase27).toBeDefined();
      expect(phase27!.name).toMatch(/Dependency Graph/i);
      const phase28 = graph.phase(28);
      expect(phase28).toBeDefined();
      expect(graph.directDependencies(28)).toContain(27);
      const rootNums = graph.roots().map(r => r.number);
      expect(rootNums).toContain(27);
      expect(rootNums).toContain(34);
      expect(graph.hasCycle()).toBe(false);
      const order = graph.topologicalOrder();
      expect(order.length).toBeGreaterThan(0);
      // Validate topological order: every phase's deps appear before it
      for (let i = 0; i < order.length; i++) {
        const deps = graph.directDependencies(order[i]);
        for (const dep of deps) {
          expect(order.indexOf(dep)).toBeLessThan(i);
        }
      }
    });
  });

  // -----------------------------------------------------------------------
  // fromRoadmap edge cases
  // -----------------------------------------------------------------------
  describe('fromRoadmap', () => {
    it('returns empty graph for non-existent file', () => {
      const graph = DependencyGraph.fromRoadmap('nonexistent-file-that-does-not-exist.md');
      expect(graph.size).toBe(0);
      expect(graph.warnings.length).toBeGreaterThan(0);
    });
  });
});
