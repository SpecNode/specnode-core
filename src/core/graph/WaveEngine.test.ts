import { describe, it, expect } from 'vitest';
import { WaveEngine } from './WaveEngine.js';
import { DependencyGraph } from './DependencyGraph.js';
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

describe('WaveEngine', () => {
  // -----------------------------------------------------------------------
  // computeWaves
  // -----------------------------------------------------------------------
  describe('computeWaves', () => {
    it('empty graph returns empty result', () => {
      const graph = DependencyGraph.fromPhases([]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.waves).toEqual([]);
      expect(result.criticalPath).toEqual([]);
      expect(result.totalWaves).toBe(0);
      expect(result.maxParallelism).toBe(0);
      expect(result.totalPhases).toBe(0);
    });

    it('single phase produces one wave', () => {
      const graph = DependencyGraph.fromPhases([makePhase(1)]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.waves).toHaveLength(1);
      expect(result.waves[0].phases).toHaveLength(1);
      expect(result.waves[0].phases[0].number).toBe(1);
      expect(result.criticalPath).toEqual([1]);
      expect(result.totalWaves).toBe(1);
      expect(result.maxParallelism).toBe(1);
      expect(result.totalPhases).toBe(1);
    });

    it('linear chain produces N waves', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [2]),
        makePhase(4, [3]),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.waves).toHaveLength(4);
      expect(result.waves[0].phases.map(p => p.number)).toEqual([1]);
      expect(result.waves[1].phases.map(p => p.number)).toEqual([2]);
      expect(result.waves[2].phases.map(p => p.number)).toEqual([3]);
      expect(result.waves[3].phases.map(p => p.number)).toEqual([4]);
      expect(result.criticalPath).toEqual([1, 2, 3, 4]);
      expect(result.maxParallelism).toBe(1);
    });

    it('all independent phases produce one wave', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2),
        makePhase(3),
        makePhase(4),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.waves).toHaveLength(1);
      expect(result.waves[0].phases).toHaveLength(4);
      expect(result.totalWaves).toBe(1);
      expect(result.maxParallelism).toBe(4);
    });

    it('diamond DAG produces 3 waves', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4, [2, 3]),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.waves).toHaveLength(3);
      expect(result.waves[0].phases.map(p => p.number)).toEqual([1]);
      expect(result.waves[1].phases.map(p => p.number)).toEqual([2, 3]);
      expect(result.waves[2].phases.map(p => p.number)).toEqual([4]);
      expect(result.totalWaves).toBe(3);
      expect(result.maxParallelism).toBe(2);
    });

    it('v2.3 topology produces 6 waves', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(27, [], { name: 'Structured Dependency Graph' }),
        makePhase(28, [27], { name: 'Wave Computation Engine' }),
        makePhase(29, [28], { name: 'Project YOLO' }),
        makePhase(30, [28], { name: 'Milestone-New YOLO' }),
        makePhase(31, [28, 29, 30], { name: 'Milestone YOLO Orchestrator' }),
        makePhase(32, [31], { name: 'YOLO Cost & Telemetry' }),
        makePhase(33, [31, 32], { name: 'YOLO Documentation' }),
        makePhase(34, [], { name: 'Bug Hunter' }),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.totalWaves).toBe(6);
      expect(result.waves[0].phases.map(p => p.number)).toEqual([27, 34]);
      expect(result.waves[1].phases.map(p => p.number)).toEqual([28]);
      expect(result.waves[2].phases.map(p => p.number)).toEqual([29, 30]);
      expect(result.waves[3].phases.map(p => p.number)).toEqual([31]);
      expect(result.waves[4].phases.map(p => p.number)).toEqual([32]);
      expect(result.waves[5].phases.map(p => p.number)).toEqual([33]);
      expect(result.maxParallelism).toBe(2);
    });

    it('phases within each wave are sorted by number', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(5),
        makePhase(3),
        makePhase(1),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.waves).toHaveLength(1);
      expect(result.waves[0].phases.map(p => p.number)).toEqual([1, 3, 5]);
    });

    it('wave phases include correct dependsOn metadata', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4, [2, 3]),
      ]);
      const result = WaveEngine.computeWaves(graph);
      const phase4 = result.waves[2].phases[0];
      expect(phase4.number).toBe(4);
      expect(phase4.dependsOn).toEqual([2, 3]);
      const phase1 = result.waves[0].phases[0];
      expect(phase1.dependsOn).toEqual([]);
    });

    it('wave phases include correct names', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1, [], { name: 'Alpha' }),
        makePhase(2, [1], { name: 'Beta' }),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.waves[0].phases[0].name).toBe('Alpha');
      expect(result.waves[1].phases[0].name).toBe('Beta');
    });

    it('totalPhases equals graph size', () => {
      const graph3 = DependencyGraph.fromPhases([makePhase(1), makePhase(2), makePhase(3)]);
      expect(WaveEngine.computeWaves(graph3).totalPhases).toBe(3);

      const graph1 = DependencyGraph.fromPhases([makePhase(1)]);
      expect(WaveEngine.computeWaves(graph1).totalPhases).toBe(1);

      const graph0 = DependencyGraph.fromPhases([]);
      expect(WaveEngine.computeWaves(graph0).totalPhases).toBe(0);
    });
  });

  // -----------------------------------------------------------------------
  // critical path
  // -----------------------------------------------------------------------
  describe('critical path', () => {
    it('linear chain critical path is all phases', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [2]),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.criticalPath).toEqual([1, 2, 3]);
    });

    it('diamond critical path follows deepest branch', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4, [2, 3]),
      ]);
      const result = WaveEngine.computeWaves(graph);
      // Both branches have same depth, tie-break picks lowest phase number (2)
      expect(result.criticalPath).toEqual([1, 2, 4]);
    });

    it('v2.3 critical path is 27->28->29->31->32->33', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(27, [], { name: 'Structured Dependency Graph' }),
        makePhase(28, [27], { name: 'Wave Computation Engine' }),
        makePhase(29, [28], { name: 'Project YOLO' }),
        makePhase(30, [28], { name: 'Milestone-New YOLO' }),
        makePhase(31, [28, 29, 30], { name: 'Milestone YOLO Orchestrator' }),
        makePhase(32, [31], { name: 'YOLO Cost & Telemetry' }),
        makePhase(33, [31, 32], { name: 'YOLO Documentation' }),
        makePhase(34, [], { name: 'Bug Hunter' }),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.criticalPath).toEqual([27, 28, 29, 31, 32, 33]);
      expect(result.criticalPath).toHaveLength(6);
    });

    it('all independent phases have single-phase critical path', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2),
        makePhase(3),
        makePhase(4),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.criticalPath).toHaveLength(1);
    });

    it('critical path length equals totalWaves', () => {
      // Linear: 3 waves, 3 critical path
      const linear = DependencyGraph.fromPhases([
        makePhase(1), makePhase(2, [1]), makePhase(3, [2]),
      ]);
      const linearResult = WaveEngine.computeWaves(linear);
      expect(linearResult.criticalPath.length).toBe(linearResult.totalWaves);

      // Diamond: 3 waves, 3 critical path
      const diamond = DependencyGraph.fromPhases([
        makePhase(1), makePhase(2, [1]), makePhase(3, [1]), makePhase(4, [2, 3]),
      ]);
      const diamondResult = WaveEngine.computeWaves(diamond);
      expect(diamondResult.criticalPath.length).toBe(diamondResult.totalWaves);

      // Wide: 1 wave, 1 critical path
      const wide = DependencyGraph.fromPhases([makePhase(1), makePhase(2), makePhase(3)]);
      const wideResult = WaveEngine.computeWaves(wide);
      expect(wideResult.criticalPath.length).toBe(wideResult.totalWaves);
    });

    it('critical path tie-breaking picks lowest phase number', () => {
      // Two equal-length paths: 1->5->10 and 1->2->10
      // Both have depth 3. Tie-break should pick phase 2 (lowest)
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(5, [1]),
        makePhase(10, [2, 5]),
      ]);
      const result = WaveEngine.computeWaves(graph);
      expect(result.criticalPath).toEqual([1, 2, 10]);
    });
  });

  // -----------------------------------------------------------------------
  // isOnCriticalPath annotation
  // -----------------------------------------------------------------------
  describe('isOnCriticalPath annotation', () => {
    it('critical path phases are marked true', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(27, [], { name: 'Structured Dependency Graph' }),
        makePhase(28, [27], { name: 'Wave Computation Engine' }),
        makePhase(29, [28], { name: 'Project YOLO' }),
        makePhase(30, [28], { name: 'Milestone-New YOLO' }),
        makePhase(31, [28, 29, 30], { name: 'Milestone YOLO Orchestrator' }),
        makePhase(32, [31], { name: 'YOLO Cost & Telemetry' }),
        makePhase(33, [31, 32], { name: 'YOLO Documentation' }),
        makePhase(34, [], { name: 'Bug Hunter' }),
      ]);
      const result = WaveEngine.computeWaves(graph);
      const criticalNumbers = [27, 28, 29, 31, 32, 33];
      for (const wave of result.waves) {
        for (const phase of wave.phases) {
          if (criticalNumbers.includes(phase.number)) {
            expect(phase.isOnCriticalPath).toBe(true);
          }
        }
      }
    });

    it('non-critical phases are marked false', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(27, [], { name: 'Structured Dependency Graph' }),
        makePhase(28, [27], { name: 'Wave Computation Engine' }),
        makePhase(29, [28], { name: 'Project YOLO' }),
        makePhase(30, [28], { name: 'Milestone-New YOLO' }),
        makePhase(31, [28, 29, 30], { name: 'Milestone YOLO Orchestrator' }),
        makePhase(32, [31], { name: 'YOLO Cost & Telemetry' }),
        makePhase(33, [31, 32], { name: 'YOLO Documentation' }),
        makePhase(34, [], { name: 'Bug Hunter' }),
      ]);
      const result = WaveEngine.computeWaves(graph);
      const nonCriticalNumbers = [30, 34];
      for (const wave of result.waves) {
        for (const phase of wave.phases) {
          if (nonCriticalNumbers.includes(phase.number)) {
            expect(phase.isOnCriticalPath).toBe(false);
          }
        }
      }
    });
  });

  // -----------------------------------------------------------------------
  // getCriticalPath
  // -----------------------------------------------------------------------
  describe('getCriticalPath', () => {
    it('returns same result as computeWaves().criticalPath', () => {
      const graph = DependencyGraph.fromPhases([
        makePhase(1),
        makePhase(2, [1]),
        makePhase(3, [1]),
        makePhase(4, [2, 3]),
      ]);
      const fromCompute = WaveEngine.computeWaves(graph).criticalPath;
      const fromConvenience = WaveEngine.getCriticalPath(graph);
      expect(fromConvenience).toEqual(fromCompute);
    });

    it('empty graph returns empty array', () => {
      const graph = DependencyGraph.fromPhases([]);
      expect(WaveEngine.getCriticalPath(graph)).toEqual([]);
    });
  });

  // -----------------------------------------------------------------------
  // determinism
  // -----------------------------------------------------------------------
  describe('determinism', () => {
    it('same graph always produces identical result', () => {
      const phases = [
        makePhase(27, [], { name: 'Structured Dependency Graph' }),
        makePhase(28, [27], { name: 'Wave Computation Engine' }),
        makePhase(29, [28], { name: 'Project YOLO' }),
        makePhase(30, [28], { name: 'Milestone-New YOLO' }),
        makePhase(31, [28, 29, 30], { name: 'Milestone YOLO Orchestrator' }),
        makePhase(32, [31], { name: 'YOLO Cost & Telemetry' }),
        makePhase(33, [31, 32], { name: 'YOLO Documentation' }),
        makePhase(34, [], { name: 'Bug Hunter' }),
      ];
      const results: string[] = [];
      for (let i = 0; i < 5; i++) {
        const graph = DependencyGraph.fromPhases(phases);
        results.push(JSON.stringify(WaveEngine.computeWaves(graph)));
      }
      for (let i = 1; i < results.length; i++) {
        expect(results[i]).toBe(results[0]);
      }
    });
  });
});
