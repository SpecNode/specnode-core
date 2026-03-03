/**
 * Topological sort for PlanEngine DAGs.
 *
 * Uses Kahn's algorithm for topological ordering with:
 *   - Cycle detection (returns the cycle path).
 *   - Wave grouping (parallel execution sets).
 *   - manual_confirmation pause semantics.
 */

import type { PlanNodeSchema } from './schema.js';

// ---------------------------------------------------------------------------
// toposort — Kahn's algorithm, returns execution order
// ---------------------------------------------------------------------------

/**
 * Returns a valid topological execution order for the given nodes.
 * Throws if a cycle is detected.
 */
export function toposort(nodes: PlanNodeSchema[]): string[] {
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>(); // upstream → downstream

  for (const node of nodes) {
    if (!inDegree.has(node.id)) inDegree.set(node.id, 0);
    if (!adjacency.has(node.id)) adjacency.set(node.id, []);

    for (const dep of node.depends_on) {
      // dep must come before node
      inDegree.set(node.id, (inDegree.get(node.id) ?? 0) + 1);
      if (!adjacency.has(dep)) adjacency.set(dep, []);
      adjacency.get(dep)!.push(node.id);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree) {
    if (deg === 0) queue.push(id);
  }

  const result: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    result.push(id);

    for (const downstream of adjacency.get(id) ?? []) {
      const newDeg = (inDegree.get(downstream) ?? 1) - 1;
      inDegree.set(downstream, newDeg);
      if (newDeg === 0) queue.push(downstream);
    }
  }

  if (result.length !== nodes.length) {
    const cycle = detectCycle(nodes);
    throw new Error(
      `Cycle detected in DAG. Path: ${cycle ? cycle.join(' → ') : 'unknown'}`
    );
  }

  return result;
}

// ---------------------------------------------------------------------------
// detectCycle — DFS-based cycle detection
// ---------------------------------------------------------------------------

/**
 * Returns the cycle path as an array of node IDs, or null if acyclic.
 */
export function detectCycle(nodes: PlanNodeSchema[]): string[] | null {
  const adjacency = new Map<string, string[]>();

  for (const node of nodes) {
    adjacency.set(node.id, [...node.depends_on]);
  }

  const WHITE = 0; // unvisited
  const GRAY = 1;  // in current DFS path
  const BLACK = 2; // fully explored

  const color = new Map<string, number>();
  const parent = new Map<string, string | null>();

  for (const node of nodes) {
    color.set(node.id, WHITE);
    parent.set(node.id, null);
  }

  const cyclePath: string[] = [];

  function dfs(id: string): boolean {
    color.set(id, GRAY);

    for (const dep of adjacency.get(id) ?? []) {
      if (color.get(dep) === GRAY) {
        // Reconstruct cycle
        cyclePath.push(dep);
        let cur: string | null | undefined = id;
        while (cur && cur !== dep) {
          cyclePath.push(cur);
          cur = parent.get(cur);
        }
        cyclePath.push(dep);
        cyclePath.reverse();
        return true;
      }
      if (color.get(dep) === WHITE) {
        parent.set(dep, id);
        if (dfs(dep)) return true;
      }
    }

    color.set(id, BLACK);
    return false;
  }

  for (const node of nodes) {
    if (color.get(node.id) === WHITE) {
      if (dfs(node.id)) return cyclePath;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// getWaves — parallel execution wave grouping
// ---------------------------------------------------------------------------

/**
 * Groups independent nodes into parallel execution waves.
 * Each wave contains nodes whose dependencies all appear in prior waves.
 *
 * manual_confirmation nodes act as barriers: all nodes in their wave
 * and downstream waves are blocked until the confirmation is received.
 *
 * Returns an array of waves, where each wave is an array of node IDs.
 */
export function getWaves(nodes: PlanNodeSchema[]): string[][] {
  if (nodes.length === 0) return [];

  const nodeMap = new Map<string, PlanNodeSchema>();
  for (const n of nodes) nodeMap.set(n.id, n);

  const completed = new Set<string>();
  const waves: string[][] = [];

  let remaining = nodes.map((n) => n.id);
  let blocked = false;

  while (remaining.length > 0) {
    if (blocked) {
      // All remaining nodes are blocked downstream of a manual_confirmation.
      waves.push([...remaining]);
      break;
    }

    const wave: string[] = [];

    for (const id of remaining) {
      const node = nodeMap.get(id)!;
      const allDepsComplete = node.depends_on.every((dep) => completed.has(dep));
      if (allDepsComplete) {
        wave.push(id);
      }
    }

    if (wave.length === 0) {
      // Cannot make progress — cycle or unreachable deps.
      // Return remaining as a single wave to avoid infinite loop.
      waves.push([...remaining]);
      break;
    }

    waves.push(wave);

    for (const id of wave) {
      completed.add(id);
      // Check if this wave contains a manual_confirmation node.
      if (nodeMap.get(id)!.node_type === 'manual_confirmation') {
        blocked = true;
      }
    }

    remaining = remaining.filter((id) => !completed.has(id));
  }

  return waves;
}
