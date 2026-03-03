import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RiskCollector } from './RiskCollector.js';
import { RoadmapParser } from '../explorer/RoadmapParser.js';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import type { RiskInputs } from './types.js';
import type { RoadmapPhase } from '../explorer/types.js';

vi.mock('fs');
vi.mock('../explorer/RoadmapParser.js');

const mockedExistsSync = vi.mocked(existsSync);
const mockedReaddirSync = vi.mocked(readdirSync);
const mockedReadFileSync = vi.mocked(readFileSync);
const mockedStatSync = vi.mocked(statSync);

function makeMockPhase(overrides: Partial<RoadmapPhase> = {}): RoadmapPhase {
  return {
    number: 22,
    name: 'Risk Gate',
    completed: false,
    goal: 'Pre-phase risk assessment',
    dependsOn: [],
    featureSlug: 'risk-gate',
    featureNumber: 100,
    successCriteria: ['3 modules', '2 tables', '1 command'],
    milestone: 'v2.2',
    planCount: '3',
    status: 'planned',
    ...overrides,
  };
}

function mockRoadmapParser(phases: RoadmapPhase[]): void {
  vi.mocked(RoadmapParser.parseFile).mockReturnValue({
    phases,
    milestones: [],
    warnings: [],
  } as any);
}

describe('RiskCollector', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // Default: REQUIREMENTS.md does not exist
    mockedExistsSync.mockReturnValue(false);
  });

  describe('collect', () => {
    it('returns RiskInputs with all dimensions', () => {
      const phase = makeMockPhase();
      mockRoadmapParser([phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.phaseNumber).toBe(22);
      expect(inputs.phaseName).toBe('Risk Gate');
      expect(inputs.phaseSlug).toBe('risk-gate');
      expect(inputs.dependencyReadiness).toBeDefined();
      expect(inputs.scopeComplexity).toBeDefined();
      expect(inputs.blastRadius).toBeDefined();
      expect(inputs.coverageGap).toBeDefined();
      expect(inputs.historicalRisk).toBeDefined();
    });

    it('throws when phase not found in ROADMAP', () => {
      mockRoadmapParser([makeMockPhase({ number: 10 })]);

      const collector = new RiskCollector('/project');
      expect(() => collector.collect(99)).toThrow('Phase 99 not found in ROADMAP.md');
    });

    it('returns warnings when collection has issues', () => {
      const phase = makeMockPhase({ dependsOn: [19, 20] });
      mockRoadmapParser([phase]);

      const collector = new RiskCollector('/project');
      const { inputs, warnings } = collector.collect(22);

      // Should succeed even with non-existing REQUIREMENTS.md
      expect(inputs).toBeDefined();
      expect(Array.isArray(warnings)).toBe(true);
    });

    it('returns neutral scope when REQUIREMENTS.md is missing', () => {
      const phase = makeMockPhase();
      mockRoadmapParser([phase]);
      mockedExistsSync.mockReturnValue(false);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      // requirementCount = 0, but successCriteriaCount from phase
      expect(inputs.scopeComplexity.requirementCount).toBe(0);
      expect(inputs.scopeComplexity.successCriteriaCount).toBe(3);
    });
  });

  describe('_collectDependencyReadiness — via collect', () => {
    it('reports all deps met when all are completed', () => {
      const dep19 = makeMockPhase({ number: 19, completed: true, featureSlug: 'learning-loop', milestone: 'v2.2' });
      const dep20 = makeMockPhase({ number: 20, completed: true, featureSlug: 'priority-scorer', milestone: 'v2.2' });
      const phase = makeMockPhase({ dependsOn: [19, 20] });
      mockRoadmapParser([dep19, dep20, phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.dependencyReadiness.totalDeps).toBe(2);
      expect(inputs.dependencyReadiness.metDeps).toBe(2);
      expect(inputs.dependencyReadiness.unmetDeps).toEqual([]);
    });

    it('reports unmet deps correctly', () => {
      const dep19 = makeMockPhase({ number: 19, completed: true, featureSlug: 'learning-loop', milestone: 'v2.2' });
      const dep20 = makeMockPhase({ number: 20, completed: false, featureSlug: 'priority-scorer', milestone: 'v2.2' });
      const phase = makeMockPhase({ dependsOn: [19, 20] });
      mockRoadmapParser([dep19, dep20, phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.dependencyReadiness.totalDeps).toBe(2);
      expect(inputs.dependencyReadiness.metDeps).toBe(1);
      expect(inputs.dependencyReadiness.unmetDeps).toEqual([20]);
    });

    it('returns zero deps when phase has none', () => {
      const phase = makeMockPhase({ dependsOn: [] });
      mockRoadmapParser([phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.dependencyReadiness.totalDeps).toBe(0);
      expect(inputs.dependencyReadiness.metDeps).toBe(0);
      expect(inputs.dependencyReadiness.unmetDeps).toEqual([]);
    });

    it('handles mixed met/unmet deps', () => {
      const dep19 = makeMockPhase({ number: 19, completed: true, featureSlug: 'learning-loop', milestone: 'v2.2' });
      const dep20 = makeMockPhase({ number: 20, completed: false, featureSlug: 'priority-scorer', milestone: 'v2.2' });
      const dep21 = makeMockPhase({ number: 21, completed: false, featureSlug: 'pulse-dashboard', milestone: 'v2.2' });
      const phase = makeMockPhase({ dependsOn: [19, 20, 21] });
      mockRoadmapParser([dep19, dep20, dep21, phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.dependencyReadiness.totalDeps).toBe(3);
      expect(inputs.dependencyReadiness.metDeps).toBe(1);
      expect(inputs.dependencyReadiness.unmetDeps).toEqual([20, 21]);
    });
  });

  describe('_collectScopeComplexity — via collect', () => {
    it('counts matching requirements for the phase', () => {
      const phase = makeMockPhase();
      mockRoadmapParser([phase]);

      mockedExistsSync.mockImplementation((p: any) => {
        if (String(p).endsWith('REQUIREMENTS.md')) return true;
        return false;
      });
      mockedReadFileSync.mockReturnValue(
        '# Requirements\n### REQ-001: Test Requirement\n**Phase:** 22\nSome requirement text here.\n### REQ-002: Other Requirement\n**Phase:** 23\nAnother requirement.',
      );

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.scopeComplexity.requirementCount).toBe(1);
      expect(inputs.scopeComplexity.requirementWordCount).toBeGreaterThan(0);
    });

    it('counts success criteria from roadmap phase', () => {
      const phase = makeMockPhase({ successCriteria: ['a', 'b', 'c', 'd'] });
      mockRoadmapParser([phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.scopeComplexity.successCriteriaCount).toBe(4);
    });

    it('counts integration keywords with word-boundary regex', () => {
      const phase = makeMockPhase({ goal: 'This phase extends and modifies existing modules' });
      mockRoadmapParser([phase]);

      mockedExistsSync.mockImplementation((p: any) => {
        if (String(p).endsWith('REQUIREMENTS.md')) return true;
        return false;
      });
      mockedReadFileSync.mockReturnValue(
        '# Requirements\n### REQ-001: Integration Requirement\n**Phase:** 22\nThis connects to the existing system and integrates with the API.',
      );

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.scopeComplexity.integrationMentions).toBeGreaterThanOrEqual(2);
    });

    it('returns zero when REQUIREMENTS.md is missing', () => {
      const phase = makeMockPhase();
      mockRoadmapParser([phase]);
      mockedExistsSync.mockReturnValue(false);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.scopeComplexity.requirementCount).toBe(0);
      expect(inputs.scopeComplexity.requirementWordCount).toBe(0);
    });

    it('matches **Phase:** 22 format correctly', () => {
      const phase = makeMockPhase();
      mockRoadmapParser([phase]);

      mockedExistsSync.mockImplementation((p: any) => {
        if (String(p).endsWith('REQUIREMENTS.md')) return true;
        return false;
      });
      mockedReadFileSync.mockReturnValue(
        '# Requirements\n### REQ-001: First Requirement\n**Phase:** 22\nMatching.\n### REQ-002: Second Requirement\n**Phase:** 221\nNon-matching (different number).',
      );

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      // Only REQ-001 should match (word boundary prevents 221)
      expect(inputs.scopeComplexity.requirementCount).toBe(1);
    });
  });

  describe('_collectBlastRadius — via collect', () => {
    it('counts downstream phases that depend on target', () => {
      const phase = makeMockPhase({ number: 22 });
      const downstream1 = makeMockPhase({ number: 23, dependsOn: [22], featureSlug: 'progress-reporter', milestone: 'v2.2' });
      const downstream2 = makeMockPhase({ number: 24, dependsOn: [22], featureSlug: 'phase-mode', milestone: 'v2.2' });
      const unrelated = makeMockPhase({ number: 25, dependsOn: [23], featureSlug: 'framework-docs', milestone: 'v2.2' });
      mockRoadmapParser([phase, downstream1, downstream2, unrelated]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.blastRadius.downstreamPhaseCount).toBe(2);
    });

    it('estimates file count from success criteria with artifact regex', () => {
      const phase = makeMockPhase({
        successCriteria: ['3 modules created', '2 tables added', '1 command implemented'],
      });
      mockRoadmapParser([phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.blastRadius.estimatedFileCount).toBe(6); // 3 + 2 + 1
    });

    it('detects documentation-only phases', () => {
      const phase = makeMockPhase({
        successCriteria: ['Updated reference document', 'Changelog guide created'],
      });
      mockRoadmapParser([phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.blastRadius.isDocumentationOnly).toBe(true);
    });

    it('detects code phases (not documentation-only)', () => {
      const phase = makeMockPhase({
        successCriteria: ['New CLI command', 'Database table created'],
      });
      mockRoadmapParser([phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.blastRadius.isDocumentationOnly).toBe(false);
    });
  });

  describe('_collectCoverageGap — via collect', () => {
    it('computes test ratio from existing directory', () => {
      const phase = makeMockPhase({ featureSlug: 'risk-gate' });
      mockRoadmapParser([phase]);

      mockedExistsSync.mockImplementation((p: any) => {
        const s = String(p).replace(/\\/g, '/');
        if (s.includes('src/core/risk-gate') || s.includes('src/core/riskgate')) return false;
        if (s.includes('src/core/risk')) return true;
        return false;
      });
      mockedStatSync.mockReturnValue({ isDirectory: () => true } as any);
      mockedReaddirSync.mockReturnValue([
        'types.ts', 'RiskScorer.ts', 'RiskScorer.test.ts', 'RiskCollector.ts',
      ] as any);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      // 3 source (types, RiskScorer, RiskCollector), 1 test => ratio = 1/3
      expect(inputs.coverageGap.relevantSourceFiles).toBe(3);
      expect(inputs.coverageGap.relevantTestFiles).toBe(1);
      expect(inputs.coverageGap.testRatio).toBeCloseTo(1 / 3, 2);
    });

    it('returns null testRatio for nonexistent directory', () => {
      const phase = makeMockPhase({ featureSlug: 'nonexistent' });
      mockRoadmapParser([phase]);
      mockedExistsSync.mockReturnValue(false);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.coverageGap.testRatio).toBeNull();
    });

    it('excludes .test.ts and .d.ts from source count', () => {
      const phase = makeMockPhase({ featureSlug: 'risk-gate' });
      mockRoadmapParser([phase]);

      mockedExistsSync.mockImplementation((p: any) => {
        const s = String(p).replace(/\\/g, '/');
        if (s.includes('src/core/risk-gate') || s.includes('src/core/riskgate')) return false;
        if (s.includes('src/core/risk')) return true;
        return false;
      });
      mockedStatSync.mockReturnValue({ isDirectory: () => true } as any);
      mockedReaddirSync.mockReturnValue([
        'types.ts', 'types.d.ts', 'Scorer.ts', 'Scorer.test.ts',
      ] as any);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.coverageGap.relevantSourceFiles).toBe(2); // types.ts, Scorer.ts
      expect(inputs.coverageGap.relevantTestFiles).toBe(1); // Scorer.test.ts
    });

    it('uses multi-heuristic directory lookup', () => {
      const phase = makeMockPhase({ featureSlug: 'risk-gate' });
      mockRoadmapParser([phase]);

      // First candidate (src/core/risk-gate) fails, third candidate (src/core/risk) succeeds
      let callCount = 0;
      mockedExistsSync.mockImplementation((p: any) => {
        const s = String(p).replace(/\\/g, '/');
        if (s.endsWith('risk-gate')) return false;      // candidate 1
        if (s.endsWith('riskgate')) return false;        // candidate 2
        if (s.endsWith('risk')) { callCount++; return true; } // candidate 3
        return false;
      });
      mockedStatSync.mockReturnValue({ isDirectory: () => true } as any);
      mockedReaddirSync.mockReturnValue(['A.ts'] as any);

      const collector = new RiskCollector('/project');
      collector.collect(22);

      expect(callCount).toBeGreaterThan(0);
    });
  });

  describe('_collectHistoricalRisk — via collect', () => {
    it('returns neutral for no milestone peers', () => {
      const phase = makeMockPhase({ milestone: 'v2.2' });
      mockRoadmapParser([phase]);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.historicalRisk.priorPhaseCount).toBe(0);
      expect(inputs.historicalRisk.avgRetryRate).toBeNull();
    });

    it('computes averages from peer summaries', () => {
      const peer = makeMockPhase({ number: 19, completed: true, featureSlug: 'learning-loop', milestone: 'v2.2' });
      const phase = makeMockPhase({ milestone: 'v2.2' });
      mockRoadmapParser([peer, phase]);

      mockedExistsSync.mockImplementation((p: any) => {
        const s = String(p);
        if (s.includes('19-learning-loop')) return true;
        if (s.endsWith('SUMMARY.md')) return true;
        return false;
      });
      mockedStatSync.mockReturnValue({ size: 500, isDirectory: () => false } as any);
      mockedReadFileSync.mockReturnValue('This phase had a retry due to test failures. MISSING_FROM_BOM: 0 UNPLANNED_ADDITIONS: 0');
      mockedReaddirSync.mockReturnValue(['19-01-PLAN.md', '19-02-PLAN.md'] as any);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      expect(inputs.historicalRisk.priorPhaseCount).toBe(1);
      expect(inputs.historicalRisk.avgRetryRate).toBe(1); // 1 retry / 1 peer
    });

    it('handles missing phase directories gracefully', () => {
      const peer = makeMockPhase({ number: 19, completed: true, featureSlug: 'learning-loop', milestone: 'v2.2' });
      const phase = makeMockPhase({ milestone: 'v2.2' });
      mockRoadmapParser([peer, phase]);
      mockedExistsSync.mockReturnValue(false);

      const collector = new RiskCollector('/project');
      const { inputs } = collector.collect(22);

      // Peers exist but directory doesn't => no data
      expect(inputs.historicalRisk.priorPhaseCount).toBe(1);
      expect(inputs.historicalRisk.avgRetryRate).toBeNull();
    });

    it('only reads from .planning/phases/, not archive', () => {
      const peer = makeMockPhase({ number: 19, completed: true, featureSlug: 'learning-loop', milestone: 'v2.2' });
      const phase = makeMockPhase({ milestone: 'v2.2' });
      mockRoadmapParser([peer, phase]);

      const calledPaths: string[] = [];
      mockedExistsSync.mockImplementation((p: any) => {
        calledPaths.push(String(p));
        return false;
      });

      const collector = new RiskCollector('/project');
      collector.collect(22);

      // Verify it looks in .planning/phases/ directory (normalize slashes for Windows)
      const phasePaths = calledPaths
        .map(p => p.replace(/\\/g, '/'))
        .filter(p => p.includes('19-learning-loop'));
      expect(phasePaths.length).toBeGreaterThan(0);
      expect(phasePaths.every(p => p.includes('.planning/phases/'))).toBe(true);
      expect(phasePaths.every(p => !p.includes('archive'))).toBe(true);
    });
  });
});
