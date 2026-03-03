/**
 * DependencyGraph types for phase-level DAG operations.
 */

export interface DependencyGraphOptions {
  /** When false, allows construction of graphs with cycles (for diagnostic tools). Default: true. */
  strict?: boolean;
}

export interface DependencyGraphJSON {
  /** All phases in the graph. */
  phases: { number: number; name: string; dependsOn: number[] }[];
  /** All edges as [from, to] pairs (from depends on to). */
  edges: [number, number][];
  /** Phase numbers in topological order (empty if graph has cycles). */
  topologicalOrder: number[];
}

/** A single phase within a wave, with display metadata. */
export interface WavePhase {
  /** Phase number from ROADMAP.md. */
  number: number;
  /** Phase name (human-readable). */
  name: string;
  /** Direct dependencies — phase numbers this phase depends on. */
  dependsOn: number[];
  /** Whether this phase is on the critical path (longest dependency chain). */
  isOnCriticalPath: boolean;
}

/** A group of phases that can execute concurrently. */
export interface Wave {
  /** Zero-based wave index. Wave 0 executes first. */
  index: number;
  /** Phases in this wave (can execute in parallel — no mutual dependencies). */
  phases: WavePhase[];
}

/** Complete result of wave computation including metrics. */
export interface WaveResult {
  /** Ordered list of waves. Wave 0 executes first. */
  waves: Wave[];
  /** Phase numbers on the critical path (longest dependency chain), in order. */
  criticalPath: number[];
  /** Total number of waves. */
  totalWaves: number;
  /** Maximum number of phases in any single wave. */
  maxParallelism: number;
  /** Total phases across all waves. */
  totalPhases: number;
}
