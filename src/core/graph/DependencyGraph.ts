/**
 * DependencyGraph — Phase-level DAG built from ROADMAP.md.
 *
 * Wraps RoadmapParser to build an adjacency-list graph with:
 *   - Kahn's algorithm for topological sort
 *   - DFS-based cycle detection
 *   - Ancestor/descendant queries (direct and transitive)
 */

import { RoadmapParser } from '../explorer/RoadmapParser.js';
import type { RoadmapPhase } from '../explorer/types.js';
import type { DependencyGraphOptions, DependencyGraphJSON } from './types.js';

export class DependencyGraph {
  /** Map from phase number to RoadmapPhase metadata. */
  private readonly _nodes: Map<number, RoadmapPhase>;
  /** Forward edges: phase -> Set of phases it depends ON (upstream). */
  private readonly _dependencies: Map<number, Set<number>>;
  /** Reverse edges: phase -> Set of phases that depend on IT (downstream). */
  private readonly _dependants: Map<number, Set<number>>;
  /** Cached topological order (computed during construction). */
  private readonly _topoOrder: number[];
  /** Whether the graph contains a cycle (only true in non-strict mode). */
  private readonly _hasCycle: boolean;
  /** Warnings from parsing. */
  private readonly _warnings: string[];

  private constructor(
    nodes: Map<number, RoadmapPhase>,
    dependencies: Map<number, Set<number>>,
    dependants: Map<number, Set<number>>,
    topoOrder: number[],
    hasCycle: boolean,
    warnings: string[],
  ) {
    this._nodes = nodes;
    this._dependencies = dependencies;
    this._dependants = dependants;
    this._topoOrder = topoOrder;
    this._hasCycle = hasCycle;
    this._warnings = warnings;
  }

  // -----------------------------------------------------------------------
  // Factory methods
  // -----------------------------------------------------------------------

  /**
   * Build a DependencyGraph from a ROADMAP.md file.
   * Throws on cycles or missing phase references (strict mode, default).
   */
  static fromRoadmap(path: string, options?: DependencyGraphOptions): DependencyGraph {
    const result = RoadmapParser.parseFile(path);
    return DependencyGraph.fromPhases(result.phases, options, result.warnings);
  }

  /**
   * Build a DependencyGraph from an array of RoadmapPhase objects.
   * Throws on cycles or missing phase references (strict mode, default).
   */
  static fromPhases(
    phases: RoadmapPhase[],
    options?: DependencyGraphOptions,
    parseWarnings: string[] = [],
  ): DependencyGraph {
    const strict = options?.strict !== false;
    const warnings = [...parseWarnings];

    // Build node map
    const nodes = new Map<number, RoadmapPhase>();
    for (const phase of phases) {
      nodes.set(phase.number, phase);
    }

    // Build adjacency lists
    const dependencies = new Map<number, Set<number>>();
    const dependants = new Map<number, Set<number>>();

    for (const phase of phases) {
      if (!dependencies.has(phase.number)) {
        dependencies.set(phase.number, new Set());
      }
      if (!dependants.has(phase.number)) {
        dependants.set(phase.number, new Set());
      }
    }

    for (const phase of phases) {
      for (const dep of phase.dependsOn) {
        if (!nodes.has(dep)) {
          const msg = `DependencyGraph: Phase ${phase.number} depends on Phase ${dep}, but Phase ${dep} does not exist in the roadmap`;
          if (strict) {
            throw new Error(msg);
          }
          warnings.push(msg);
          continue;
        }
        dependencies.get(phase.number)!.add(dep);
        if (!dependants.has(dep)) {
          dependants.set(dep, new Set());
        }
        dependants.get(dep)!.add(phase.number);
      }
    }

    // Cycle detection + topological sort via Kahn's algorithm
    const inDegree = new Map<number, number>();
    for (const phase of phases) {
      inDegree.set(phase.number, dependencies.get(phase.number)!.size);
    }

    const queue: number[] = [];
    for (const [num, deg] of inDegree) {
      if (deg === 0) queue.push(num);
    }
    // Sort queue for deterministic output
    queue.sort((a, b) => a - b);

    const topoOrder: number[] = [];
    while (queue.length > 0) {
      const num = queue.shift()!;
      topoOrder.push(num);

      // Get downstream phases (phases that depend on this one)
      const downstream = dependants.get(num) ?? new Set();
      const nextReady: number[] = [];
      for (const d of downstream) {
        const newDeg = (inDegree.get(d) ?? 1) - 1;
        inDegree.set(d, newDeg);
        if (newDeg === 0) nextReady.push(d);
      }
      // Sort for deterministic output
      nextReady.sort((a, b) => a - b);
      queue.push(...nextReady);
    }

    const hasCycle = topoOrder.length !== phases.length;

    if (hasCycle && strict) {
      // Find the cycle path using DFS
      const cyclePath = DependencyGraph._detectCycle(phases, dependencies);
      throw new Error(
        `DependencyGraph: Circular dependency detected. Cycle: ${cyclePath.map(n => `Phase ${n}`).join(' -> ')}`
      );
    }

    return new DependencyGraph(nodes, dependencies, dependants, topoOrder, hasCycle, warnings);
  }

  // -----------------------------------------------------------------------
  // Cycle detection (private, DFS-based)
  // -----------------------------------------------------------------------

  private static _detectCycle(
    phases: RoadmapPhase[],
    dependencies: Map<number, Set<number>>,
  ): number[] {
    const WHITE = 0;
    const GRAY = 1;
    const BLACK = 2;

    const color = new Map<number, number>();
    const parent = new Map<number, number | null>();

    for (const phase of phases) {
      color.set(phase.number, WHITE);
      parent.set(phase.number, null);
    }

    function dfs(num: number): number[] | null {
      color.set(num, GRAY);

      for (const dep of dependencies.get(num) ?? new Set()) {
        if (color.get(dep) === GRAY) {
          // Found a cycle: reconstruct path
          const path: number[] = [dep];
          let cur: number | null | undefined = num;
          while (cur != null && cur !== dep) {
            path.push(cur);
            cur = parent.get(cur) ?? null;
          }
          path.push(dep);
          path.reverse();
          return path;
        }
        if (color.get(dep) === WHITE) {
          parent.set(dep, num);
          const result = dfs(dep);
          if (result) return result;
        }
      }

      color.set(num, BLACK);
      return null;
    }

    for (const phase of phases) {
      if (color.get(phase.number) === WHITE) {
        const result = dfs(phase.number);
        if (result) return result;
      }
    }

    return []; // Should not reach here if hasCycle is true
  }

  // -----------------------------------------------------------------------
  // Query API
  // -----------------------------------------------------------------------

  /** All phases in the graph. */
  phases(): RoadmapPhase[] {
    return [...this._nodes.values()];
  }

  /** Get a single phase by number. */
  phase(number: number): RoadmapPhase | undefined {
    return this._nodes.get(number);
  }

  /** Phases with in-degree 0 (no dependencies). */
  roots(): RoadmapPhase[] {
    return [...this._nodes.values()].filter(
      p => (this._dependencies.get(p.number)?.size ?? 0) === 0
    );
  }

  /** Direct dependencies of a phase (phases it depends ON). */
  directDependencies(phaseNumber: number): number[] {
    const deps = this._dependencies.get(phaseNumber);
    if (!deps) return [];
    return [...deps].sort((a, b) => a - b);
  }

  /** Direct dependants of a phase (phases that depend on IT). */
  directDependants(phaseNumber: number): number[] {
    const deps = this._dependants.get(phaseNumber);
    if (!deps) return [];
    return [...deps].sort((a, b) => a - b);
  }

  /** All transitive ancestors (upstream) of a phase. */
  allAncestors(phaseNumber: number): number[] {
    const visited = new Set<number>();
    const stack = [...(this._dependencies.get(phaseNumber) ?? new Set())];
    while (stack.length > 0) {
      const num = stack.pop()!;
      if (visited.has(num)) continue;
      visited.add(num);
      for (const dep of this._dependencies.get(num) ?? new Set()) {
        if (!visited.has(dep)) stack.push(dep);
      }
    }
    return [...visited].sort((a, b) => a - b);
  }

  /** All transitive descendants (downstream) of a phase. */
  allDescendants(phaseNumber: number): number[] {
    const visited = new Set<number>();
    const stack = [...(this._dependants.get(phaseNumber) ?? new Set())];
    while (stack.length > 0) {
      const num = stack.pop()!;
      if (visited.has(num)) continue;
      visited.add(num);
      for (const dep of this._dependants.get(num) ?? new Set()) {
        if (!visited.has(dep)) stack.push(dep);
      }
    }
    return [...visited].sort((a, b) => a - b);
  }

  /** Phase numbers in topological order. Empty array if graph has cycles (non-strict mode). */
  topologicalOrder(): number[] {
    return [...this._topoOrder];
  }

  /** Whether the graph contains a cycle (only possible in non-strict mode). */
  hasCycle(): boolean {
    return this._hasCycle;
  }

  /** Number of phases in the graph. */
  get size(): number {
    return this._nodes.size;
  }

  /** Warnings from parsing and graph construction. */
  get warnings(): string[] {
    return [...this._warnings];
  }

  /** JSON representation for debugging. */
  toJSON(): DependencyGraphJSON {
    const edges: [number, number][] = [];
    for (const [phase, deps] of this._dependencies) {
      for (const dep of deps) {
        edges.push([phase, dep]);
      }
    }
    edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

    return {
      phases: this.phases().map(p => ({
        number: p.number,
        name: p.name,
        dependsOn: [...(this._dependencies.get(p.number) ?? new Set())].sort((a, b) => a - b),
      })),
      edges,
      topologicalOrder: [...this._topoOrder],
    };
  }
}
