export interface TopoSortResult<T extends { id: string }> {
  sorted: T[];
  depths: Map<string, number>;
  cycleDetected: boolean;
}

/**
 * Kahn's algorithm for topological sorting with depth tracking.
 * Returns sorted nodes, depth map, and cycle detection flag.
 */
export function topoSort<T extends { id: string }>(nodes: T[], deps: Map<string, string[]>): TopoSortResult<T> {
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const node of nodes) {
    inDegree.set(node.id, 0);
    adj.set(node.id, []);
  }

  for (const node of nodes) {
    const upstream = deps.get(node.id) || [];
    for (const upId of upstream) {
      if (nodeMap.has(upId)) {
        inDegree.set(node.id, (inDegree.get(node.id) || 0) + 1);
        adj.get(upId)?.push(node.id);
      }
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree) {
    if (deg === 0) queue.push(id);
  }

  const sorted: T[] = [];
  const depths = new Map<string, number>();

  while (queue.length > 0) {
    const id = queue.shift()!;
    const node = nodeMap.get(id)!;
    sorted.push(node);

    const upstreamDepth = (deps.get(id) || [])
      .filter(u => depths.has(u))
      .reduce((max, u) => Math.max(max, depths.get(u)! + 1), 0);
    depths.set(id, upstreamDepth);

    for (const downId of adj.get(id) || []) {
      const newDeg = (inDegree.get(downId) || 1) - 1;
      inDegree.set(downId, newDeg);
      if (newDeg === 0) queue.push(downId);
    }
  }

  if (sorted.length < nodes.length) {
    const fallback = [...nodes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const node of fallback) {
      if (!depths.has(node.id)) depths.set(node.id, 0);
    }
    return { sorted: fallback, depths, cycleDetected: true };
  }

  return { sorted, depths, cycleDetected: false };
}
