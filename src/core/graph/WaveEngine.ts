/**
 * Stateless wave computation engine.
 * Groups dependency graph phases into maximally-parallel execution waves.
 * All methods are pure functions with no side effects.
 */

import { DependencyGraph } from './DependencyGraph.js';
import type { Wave, WavePhase, WaveResult } from './types.js';

export class WaveEngine {
  /**
   * Compute maximally-parallel execution waves from a dependency graph.
   *
   * @param graph - A DependencyGraph instance containing phases and their dependencies.
   * @returns A WaveResult with ordered waves, critical path, and parallelism metrics.
   * @throws {Error} If not all phases can be placed into waves (indicates a cycle the graph missed).
   */
  static computeWaves(graph: DependencyGraph): WaveResult {
    // (a) Empty graph — return empty result
    if (graph.size === 0) {
      return { waves: [], criticalPath: [], totalWaves: 0, maxParallelism: 0, totalPhases: 0 };
    }

    // (b) Initialize tracking sets
    const completed = new Set<number>();
    let remaining = graph.phases().map(p => p.number);
    remaining.sort((a, b) => a - b); // deterministic

    // (c) Depth map for critical path computation
    const depth = new Map<number, number>();

    // (d) Iterative BFS wave computation
    const waves: Wave[] = [];

    while (remaining.length > 0) {
      // Find all phases whose dependencies are ALL in completed
      const candidates: number[] = [];
      for (const n of remaining) {
        const deps = graph.directDependencies(n);
        if (deps.every(d => completed.has(d))) {
          candidates.push(n);
        }
      }

      // Sort candidates by phase number ascending (deterministic)
      candidates.sort((a, b) => a - b);

      // If no candidates found but remaining is non-empty, throw
      if (candidates.length === 0) {
        throw new Error('WaveEngine: unable to place all phases — possible cycle in graph');
      }

      // Build WavePhase objects for this wave
      const wavePhases: WavePhase[] = [];
      for (const n of candidates) {
        // Compute depth for critical path
        const deps = graph.directDependencies(n);
        if (deps.length === 0) {
          depth.set(n, 1);
        } else {
          const maxDepDepth = Math.max(...deps.map(d => depth.get(d) ?? 0));
          depth.set(n, maxDepDepth + 1);
        }

        // Defensive phase lookup [H:02-1]
        const phaseData = graph.phase(n);
        if (!phaseData) {
          throw new Error(`WaveEngine: phase ${n} exists in graph edges but not in node map`);
        }

        wavePhases.push({
          number: n,
          name: phaseData.name,
          dependsOn: graph.directDependencies(n),
          isOnCriticalPath: false, // annotated after full computation
        });
      }

      // Create the wave
      const wave: Wave = {
        index: waves.length,
        phases: wavePhases,
      };
      waves.push(wave);

      // Add candidates to completed, remove from remaining
      for (const n of candidates) {
        completed.add(n);
      }
      remaining = remaining.filter(n => !completed.has(n));
    }

    // (e) Compute critical path — find phase with maximum depth
    let maxDepthPhase = -1;
    let maxDepthValue = 0;
    for (const [phase, d] of depth) {
      if (d > maxDepthValue || (d === maxDepthValue && (maxDepthPhase === -1 || phase < maxDepthPhase))) {
        maxDepthValue = d;
        maxDepthPhase = phase;
      }
    }

    // Backtrack from max depth phase to build critical path
    const criticalPath: number[] = [];
    if (maxDepthPhase !== -1) {
      let current = maxDepthPhase;
      criticalPath.push(current);

      while (true) {
        const deps = graph.directDependencies(current);
        if (deps.length === 0) break;

        // Pick dependency with highest depth, tie-break: lowest phase number
        let bestDep = -1;
        let bestDepth = -1;
        for (const dep of deps) {
          const depDepth = depth.get(dep) ?? 0;
          if (depDepth > bestDepth || (depDepth === bestDepth && (bestDep === -1 || dep < bestDep))) {
            bestDepth = depDepth;
            bestDep = dep;
          }
        }

        if (bestDep === -1) break;
        criticalPath.push(bestDep);
        current = bestDep;
      }

      criticalPath.reverse();
    }

    // (f) Mark isOnCriticalPath on WavePhase objects
    const criticalSet = new Set(criticalPath);
    for (const wave of waves) {
      for (const phase of wave.phases) {
        if (criticalSet.has(phase.number)) {
          phase.isOnCriticalPath = true;
        }
      }
    }

    // (g) Compute metrics [H:03-1]
    const totalWaves = waves.length;
    const maxParallelism = waves.length > 0 ? Math.max(...waves.map(w => w.phases.length)) : 0;
    const totalPhases = graph.size;

    // (h) Return result
    return { waves, criticalPath, totalWaves, maxParallelism, totalPhases };
  }

  /**
   * Compute the critical path (longest dependency chain) through a graph.
   *
   * @param graph - A DependencyGraph instance.
   * @returns Array of phase numbers on the critical path, in dependency order.
   * @throws {Error} If the graph contains unresolvable dependencies.
   */
  static getCriticalPath(graph: DependencyGraph): number[] {
    return WaveEngine.computeWaves(graph).criticalPath;
  }
}
