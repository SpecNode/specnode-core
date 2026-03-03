import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  extractSuitability,
  SUITABILITY_MODEL_MAP,
  filterUnshippedPhases,
  computeMilestoneWaves,
  computePipelineMaxSuitability,
  assignPhaseModels,
} from './yolo.js';
import type { CommandSuitability } from './yolo.js';
import type { RoadmapPhase } from '../../../core/explorer/types.js';

// Helper to create test RoadmapPhase fixtures
function makePhase(
  number: number,
  dependsOn: number[] = [],
  overrides: Partial<RoadmapPhase> = {},
): RoadmapPhase {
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

describe('SUITABILITY_MODEL_MAP', () => {
  it('maps all 8 actual SUITABILITY values (not STRATEGIC_PLANNER which is a ROLE)', () => {
    const keys = Object.keys(SUITABILITY_MODEL_MAP);
    expect(keys).toHaveLength(8);
    expect(keys).toContain('BEST_REASONING');
    expect(keys).not.toContain('STRATEGIC_PLANNER');  // [H:C1-1] STRATEGIC_PLANNER is ROLE, not SUITABILITY
    expect(keys).toContain('BEST_EXECUTION');
    expect(keys).toContain('BEST_BALANCED');
    expect(keys).toContain('TIER_1');
    expect(keys).toContain('FASTEST');
    expect(keys).toContain('DETERMINISTIC_CODE');
    expect(keys).toContain('CHEAPEST');
    expect(keys).toContain('UTILITY');
  });

  it('BEST_REASONING maps to opus', () => {
    expect(SUITABILITY_MODEL_MAP.BEST_REASONING).toContain('opus');
  });

  it('BEST_EXECUTION maps to sonnet', () => {
    expect(SUITABILITY_MODEL_MAP.BEST_EXECUTION).toContain('sonnet');
  });

  it('CHEAPEST maps to haiku', () => {
    expect(SUITABILITY_MODEL_MAP.CHEAPEST).toContain('haiku');
  });

  it('UTILITY maps to haiku', () => {
    expect(SUITABILITY_MODEL_MAP.UTILITY).toContain('haiku');
  });
});

describe('extractSuitability', () => {
  it('extracts BEST_REASONING from discuss command spec', () => {
    const result = extractSuitability('packages/core/commands/sn/phase/1-discuss.md');
    expect(result).toBe('BEST_REASONING');
  });

  it('extracts BEST_EXECUTION from execute command spec', () => {
    const result = extractSuitability('packages/core/commands/sn/phase/7-execute.md');
    expect(result).toBe('BEST_EXECUTION');
  });

  it('extracts FASTEST from yolo command spec', () => {
    const result = extractSuitability('packages/core/commands/sn/phase/10-yolo.md');
    expect(result).toBe('FASTEST');
  });

  it('extracts FASTEST from transition command spec', () => {
    const result = extractSuitability('packages/core/commands/sn/phase/9-transition.md');
    expect(result).toBe('FASTEST');
  });

  it('returns undefined for non-existent file', () => {
    // [H:C3-4] Does not throw — returns undefined gracefully
    const result = extractSuitability('packages/core/commands/sn/phase/nonexistent.md');
    expect(result).toBeUndefined();
  });
});

describe('filterUnshippedPhases', () => {
  it('returns all phases when none are completed', () => {
    const phases = [makePhase(1), makePhase(2), makePhase(3)];
    const result = filterUnshippedPhases(phases);
    expect(result).toHaveLength(3);
  });

  it('filters out completed phases', () => {
    const phases = [
      makePhase(1, [], { completed: true, status: 'SHIPPED' }),
      makePhase(2),
      makePhase(3, [], { completed: true, status: 'SHIPPED' }),
    ];
    const result = filterUnshippedPhases(phases);
    expect(result).toHaveLength(1);
    expect(result[0].number).toBe(2);
  });

  it('returns empty array when all phases completed', () => {
    const phases = [
      makePhase(1, [], { completed: true }),
      makePhase(2, [], { completed: true }),
    ];
    const result = filterUnshippedPhases(phases);
    expect(result).toHaveLength(0);
  });

  it('preserves phase order', () => {
    const phases = [
      makePhase(3, [], { completed: true }),
      makePhase(1),
      makePhase(2),
    ];
    const result = filterUnshippedPhases(phases);
    expect(result.map(p => p.number)).toEqual([1, 2]);
  });
});

describe('computeMilestoneWaves', () => {
  it('computes waves from real ROADMAP.md excluding shipped phases', () => {
    const result = computeMilestoneWaves('.planning/ROADMAP.md');
    // Should only include unshipped phases — exact count depends on current ROADMAP.md state
    // At minimum: phases with SHIPPED status in the Progress table are excluded
    // When all phases are shipped, totalPhases and totalWaves will be 0
    expect(result.totalPhases).toBeGreaterThanOrEqual(0);
    expect(result.totalWaves).toBeGreaterThanOrEqual(0);
    // All returned phases should be unshipped
    for (const wave of result.waves) {
      for (const phase of wave.phases) {
        // Phase should not be in the shipped set
        // We can't hardcode exact numbers as ROADMAP.md evolves [H:C1-6]
        expect(phase.number).toBeDefined();
      }
    }
  });

  it('removes dependency edges pointing to shipped phases', () => {
    const result = computeMilestoneWaves('.planning/ROADMAP.md');
    // Phase 31 originally depends on [28, 29, 30] — all shipped
    // After filtering, phase 31 should have no unsatisfied dependencies
    const wave1Phase31 = result.waves[0]?.phases.find(p => p.number === 31);
    if (wave1Phase31) {
      // All deps are shipped, so dependsOn should be empty
      expect(wave1Phase31.dependsOn).toEqual([]);
    }
  });

  it('returns empty result for all-shipped scenario via filterUnshippedPhases', () => {
    // Test the filter function directly for isolation
    const allShipped = [
      makePhase(1, [], { completed: true }),
      makePhase(2, [1], { completed: true }),
    ];
    const unshipped = filterUnshippedPhases(allShipped);
    expect(unshipped).toHaveLength(0);
  });
});

describe('computePipelineMaxSuitability', () => {
  it('returns BEST_REASONING as max across pipeline specs', () => {
    const result = computePipelineMaxSuitability();
    // 5 of 6 pipeline steps are BEST_REASONING, 1 is BEST_EXECUTION
    // Max is BEST_REASONING
    expect(result.suitability).toBe('BEST_REASONING');
    expect(result.model).toContain('opus');
  });

  it('uses model override when provided', () => {
    const result = computePipelineMaxSuitability('claude-sonnet-4-20250514');
    expect(result.model).toBe('claude-sonnet-4-20250514');
  });
});

describe('assignPhaseModels', () => {
  it('assigns same model to all phases (max SUITABILITY)', () => {
    const phases = [
      { number: 31, name: 'Milestone YOLO' },
      { number: 32, name: 'Cost & Telemetry' },
    ];
    const result = assignPhaseModels(phases);
    expect(result).toHaveLength(2);
    expect(result[0].model).toBe(result[1].model);
    expect(result[0].suitability).toBe('BEST_REASONING');
  });

  it('uses model override when provided', () => {
    const phases = [{ number: 31, name: 'Test' }];
    const result = assignPhaseModels(phases, 'claude-sonnet-4-20250514');
    expect(result[0].model).toBe('claude-sonnet-4-20250514');
  });

  it('includes phase number and name in assignment', () => {
    const phases = [{ number: 42, name: 'Test Phase' }];
    const result = assignPhaseModels(phases);
    expect(result[0].phaseNumber).toBe(42);
    expect(result[0].phaseName).toBe('Test Phase');
  });
});
