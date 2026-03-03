import { describe, it, expect } from 'vitest';
import { formatWaveResult } from './wave.js';
import { DependencyGraph } from '../../core/graph/DependencyGraph.js';
import { WaveEngine } from '../../core/graph/WaveEngine.js';
import type { WaveResult, Wave, WavePhase } from '../../core/graph/types.js';
import type { RoadmapPhase } from '../../core/explorer/types.js';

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

// Strip ANSI color codes for assertion clarity
function stripAnsi(str: string): string {
  return str.replace(/\x1B\[[0-9;]*m/g, '');
}

describe('formatWaveResult', () => {
  it('empty result shows no-phases message', () => {
    const result: WaveResult = {
      waves: [],
      criticalPath: [],
      totalWaves: 0,
      maxParallelism: 0,
      totalPhases: 0,
    };
    const output = formatWaveResult(result);
    expect(output).toContain('No phases found');
  });

  it('single wave single phase', () => {
    const result: WaveResult = {
      waves: [{
        index: 0,
        phases: [{
          number: 1,
          name: 'Foundation',
          dependsOn: [],
          isOnCriticalPath: true,
        }],
      }],
      criticalPath: [1],
      totalWaves: 1,
      maxParallelism: 1,
      totalPhases: 1,
    };
    const output = stripAnsi(formatWaveResult(result));
    expect(output).toContain('Wave 1 (1 phase):');
    expect(output).toContain('Phase 1: Foundation *');
    expect(output).toContain('[depends on: none]');
    expect(output).toContain('Total: 1 phases, 1 waves');
  });

  it('multiple waves with dependencies (v2.3 topology)', () => {
    // [H:08-1] Manually-built WaveResult literal — NOT from WaveEngine
    const result: WaveResult = {
      waves: [
        {
          index: 0,
          phases: [
            { number: 27, name: 'Structured Dependency Graph', dependsOn: [], isOnCriticalPath: true },
            { number: 34, name: 'Bug Hunter', dependsOn: [], isOnCriticalPath: false },
          ],
        },
        {
          index: 1,
          phases: [
            { number: 28, name: 'Wave Computation Engine', dependsOn: [27], isOnCriticalPath: true },
          ],
        },
        {
          index: 2,
          phases: [
            { number: 29, name: 'Project YOLO', dependsOn: [28], isOnCriticalPath: true },
            { number: 30, name: 'Milestone-New YOLO', dependsOn: [28], isOnCriticalPath: false },
          ],
        },
        {
          index: 3,
          phases: [
            { number: 31, name: 'Milestone YOLO Orchestrator', dependsOn: [28, 29, 30], isOnCriticalPath: true },
          ],
        },
        {
          index: 4,
          phases: [
            { number: 32, name: 'YOLO Cost & Telemetry', dependsOn: [31], isOnCriticalPath: true },
          ],
        },
        {
          index: 5,
          phases: [
            { number: 33, name: 'YOLO Documentation', dependsOn: [31, 32], isOnCriticalPath: true },
          ],
        },
      ],
      criticalPath: [27, 28, 29, 31, 32, 33],
      totalWaves: 6,
      maxParallelism: 2,
      totalPhases: 8,
    };
    const output = stripAnsi(formatWaveResult(result));
    expect(output).toContain('Wave 1 (2 phases — parallel):');
    expect(output).toContain('Phase 27:');
    expect(output).toContain('Phase 34:');
    expect(output).toContain('Wave 4 (1 phase):');
    expect(output).toContain('[depends on: 28, 29, 30]');
    expect(output).toContain('Critical path:');
    expect(output).toContain('27');
    expect(output).toContain('33');
    expect(output).toContain('Max parallelism: 2');
    expect(output).toContain('Speedup: 1.33x');
  });

  it('critical path phases have asterisk marker', () => {
    const result: WaveResult = {
      waves: [{
        index: 0,
        phases: [
          { number: 1, name: 'Critical', dependsOn: [], isOnCriticalPath: true },
          { number: 2, name: 'NotCritical', dependsOn: [], isOnCriticalPath: false },
        ],
      }],
      criticalPath: [1],
      totalWaves: 1,
      maxParallelism: 2,
      totalPhases: 2,
    };
    const output = stripAnsi(formatWaveResult(result));
    expect(output).toContain('Phase 1: Critical *');
    expect(output).not.toContain('Phase 2: NotCritical *');
    expect(output).toContain('Phase 2: NotCritical');
  });

  it('depends on none for root phases', () => {
    const result: WaveResult = {
      waves: [{
        index: 0,
        phases: [
          { number: 1, name: 'Root', dependsOn: [], isOnCriticalPath: true },
        ],
      }],
      criticalPath: [1],
      totalWaves: 1,
      maxParallelism: 1,
      totalPhases: 1,
    };
    const output = stripAnsi(formatWaveResult(result));
    expect(output).toContain('[depends on: none]');
  });

  it('speedup calculation is correct', () => {
    // 8 phases / 6 waves = 1.33x
    const result8_6: WaveResult = {
      waves: [
        { index: 0, phases: [{ number: 1, name: 'A', dependsOn: [], isOnCriticalPath: true }, { number: 2, name: 'B', dependsOn: [], isOnCriticalPath: false }] },
        { index: 1, phases: [{ number: 3, name: 'C', dependsOn: [1], isOnCriticalPath: true }] },
        { index: 2, phases: [{ number: 4, name: 'D', dependsOn: [3], isOnCriticalPath: true }, { number: 5, name: 'E', dependsOn: [3], isOnCriticalPath: false }] },
        { index: 3, phases: [{ number: 6, name: 'F', dependsOn: [4, 5], isOnCriticalPath: true }] },
        { index: 4, phases: [{ number: 7, name: 'G', dependsOn: [6], isOnCriticalPath: true }] },
        { index: 5, phases: [{ number: 8, name: 'H', dependsOn: [6, 7], isOnCriticalPath: true }] },
      ],
      criticalPath: [1, 3, 4, 6, 7, 8],
      totalWaves: 6,
      maxParallelism: 2,
      totalPhases: 8,
    };
    const output8_6 = stripAnsi(formatWaveResult(result8_6));
    expect(output8_6).toContain('Speedup: 1.33x');

    // 4 phases / 1 wave = 4.00x
    const result4_1: WaveResult = {
      waves: [
        { index: 0, phases: [
          { number: 1, name: 'A', dependsOn: [], isOnCriticalPath: true },
          { number: 2, name: 'B', dependsOn: [], isOnCriticalPath: false },
          { number: 3, name: 'C', dependsOn: [], isOnCriticalPath: false },
          { number: 4, name: 'D', dependsOn: [], isOnCriticalPath: false },
        ] },
      ],
      criticalPath: [1],
      totalWaves: 1,
      maxParallelism: 4,
      totalPhases: 4,
    };
    const output4_1 = stripAnsi(formatWaveResult(result4_1));
    expect(output4_1).toContain('Speedup: 4.00x');
  });

  it('max parallelism identifies correct waves', () => {
    const result: WaveResult = {
      waves: [
        { index: 0, phases: [
          { number: 1, name: 'A', dependsOn: [], isOnCriticalPath: true },
          { number: 2, name: 'B', dependsOn: [], isOnCriticalPath: false },
        ] },
        { index: 1, phases: [
          { number: 3, name: 'C', dependsOn: [1], isOnCriticalPath: true },
        ] },
        { index: 2, phases: [
          { number: 4, name: 'D', dependsOn: [3], isOnCriticalPath: true },
          { number: 5, name: 'E', dependsOn: [3], isOnCriticalPath: false },
        ] },
      ],
      criticalPath: [1, 3, 4],
      totalWaves: 3,
      maxParallelism: 2,
      totalPhases: 5,
    };
    const output = stripAnsi(formatWaveResult(result));
    expect(output).toContain('Max parallelism: 2');
    expect(output).toMatch(/Wave 1.*Wave 3/);
  });
});

describe('integration — real ROADMAP.md', () => {
  it('computes waves for actual ROADMAP.md', () => {
    const graph = DependencyGraph.fromRoadmap('.planning/ROADMAP.md');
    const result = WaveEngine.computeWaves(graph);

    expect(result.totalWaves).toBeGreaterThanOrEqual(1);
    expect(result.criticalPath.length).toBe(result.totalWaves);
    expect(result.totalPhases).toBe(graph.size);

    // Verify no phase appears in a wave before its dependencies
    const completed = new Set<number>();
    for (const wave of result.waves) {
      for (const phase of wave.phases) {
        for (const dep of phase.dependsOn) {
          expect(completed.has(dep)).toBe(true);
        }
      }
      for (const phase of wave.phases) {
        completed.add(phase.number);
      }
    }
  });

  it('v2.3 phases produce expected wave structure', () => {
    // [H:05-1] Manually constructed v2.3 phases via fromPhases()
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

    // Wave 0 contains 27 and 34 (both have no deps)
    const wave0Numbers = result.waves[0].phases.map(p => p.number);
    expect(wave0Numbers).toContain(27);
    expect(wave0Numbers).toContain(34);

    // Phase 31 is in a later wave than 28, 29, 30
    const waveOf = new Map<number, number>();
    for (const wave of result.waves) {
      for (const phase of wave.phases) {
        waveOf.set(phase.number, wave.index);
      }
    }
    expect(waveOf.get(31)!).toBeGreaterThan(waveOf.get(28)!);
    expect(waveOf.get(31)!).toBeGreaterThan(waveOf.get(29)!);
    expect(waveOf.get(31)!).toBeGreaterThan(waveOf.get(30)!);

    // 33 is after 31 and 32
    expect(waveOf.get(33)!).toBeGreaterThan(waveOf.get(31)!);
    expect(waveOf.get(33)!).toBeGreaterThan(waveOf.get(32)!);
  });
});
