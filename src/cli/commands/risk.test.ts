import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleRisk } from './risk.js';
import { RiskCollector } from '../../core/risk/RiskCollector.js';
import { RiskScorer } from '../../core/risk/RiskScorer.js';
import { RiskRenderer } from '../../core/risk/RiskRenderer.js';
import { RoadmapParser } from '../../core/explorer/RoadmapParser.js';
import { StateManager } from '../../core/StateManager.js';
import { existsSync, writeFileSync, readdirSync } from 'fs';
import type { RiskAssessment, RiskInputs } from '../../core/risk/types.js';

vi.mock('../../core/risk/RiskCollector.js');
vi.mock('../../core/risk/RiskScorer.js');
vi.mock('../../core/risk/RiskRenderer.js');
vi.mock('../../core/explorer/RoadmapParser.js');
vi.mock('../../core/StateManager.js');
vi.mock('fs');

const mockedExistsSync = vi.mocked(existsSync);
const mockedWriteFileSync = vi.mocked(writeFileSync);
const mockedReaddirSync = vi.mocked(readdirSync);

function makeMockInputs(overrides: Partial<RiskInputs> = {}): RiskInputs {
  return {
    phaseNumber: 22,
    phaseName: 'Risk Gate',
    phaseSlug: 'risk-gate',
    dependencyReadiness: { totalDeps: 0, metDeps: 0, unmetDeps: [] },
    scopeComplexity: { requirementCount: 2, successCriteriaCount: 3, requirementWordCount: 60, integrationMentions: 1 },
    blastRadius: { downstreamPhaseCount: 0, estimatedFileCount: 3, isDocumentationOnly: false },
    coverageGap: { relevantSourceFiles: 3, relevantTestFiles: 2, testRatio: 0.67 },
    historicalRisk: { priorPhaseCount: 0, avgRetryRate: null, avgBomGaps: null, avgVerificationFailures: null, avgPlanCount: null },
    warnings: [],
    ...overrides,
  };
}

function makeMockAssessment(overrides: Partial<RiskAssessment> = {}): RiskAssessment {
  return {
    phaseNumber: 22,
    phaseName: 'Risk Gate',
    phaseSlug: 'risk-gate',
    compositeScore: 1.8,
    compositeRating: 'LOW',
    dimensions: [],
    highestDimension: 'scope_complexity',
    gateStatus: 'PASS',
    mitigations: [],
    assessedAt: '2026-02-28T12:00:00.000Z',
    ...overrides,
  };
}

describe('handleRisk', () => {
  let mockCollect: ReturnType<typeof vi.fn>;
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let processExitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetAllMocks();

    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    processExitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as any);

    // Default mock: ROADMAP exists
    mockedExistsSync.mockImplementation((p: any) => {
      const s = String(p).replace(/\\/g, '/');
      if (s.includes('ROADMAP.md')) return true;
      if (s.includes('state.db')) return false;
      if (s.includes('.planning/phases')) return true;
      return false;
    });

    // Default: RiskCollector constructor mock
    mockCollect = vi.fn().mockReturnValue({
      inputs: makeMockInputs(),
      warnings: [],
    });
    vi.mocked(RiskCollector).mockImplementation(function (this: any) {
      this.collect = mockCollect;
      return this;
    } as any);

    vi.mocked(RiskScorer.compute).mockReturnValue(makeMockAssessment());
    vi.mocked(RiskRenderer.renderTerminal).mockReturnValue('terminal output');
    vi.mocked(RiskRenderer.renderJson).mockReturnValue('{"version":1}');
    vi.mocked(RiskRenderer.renderAllTerminal).mockReturnValue('all terminal output');
    vi.mocked(RiskRenderer.renderAllJson).mockReturnValue('{"version":1,"assessments":[]}');
    vi.mocked(RiskRenderer.generateArtifact).mockReturnValue('# Risk Assessment');

    mockedReaddirSync.mockReturnValue(['22-risk-gate'] as any);
  });

  describe('single phase mode', () => {
    it('computes and displays risk assessment', async () => {
      await handleRisk('22', {});
      expect(mockCollect).toHaveBeenCalledWith(22);
      expect(RiskScorer.compute).toHaveBeenCalled();
      expect(RiskRenderer.renderTerminal).toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith('terminal output');
    });

    it('outputs JSON when --json flag is set', async () => {
      await handleRisk('22', { json: true });
      expect(RiskRenderer.renderJson).toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith('{"version":1}');
    });

    it('writes RISK-ASSESSMENT.md to phase directory', async () => {
      await handleRisk('22', {});
      expect(mockedWriteFileSync).toHaveBeenCalled();
      const callArgs = mockedWriteFileSync.mock.calls[0];
      expect(String(callArgs[0]).replace(/\\/g, '/')).toContain('RISK-ASSESSMENT.md');
    });

    it('handles invalid phase number', async () => {
      await handleRisk('abc', {});
      expect(consoleErrorSpy).toHaveBeenCalled();
      expect(processExitSpy).toHaveBeenCalledWith(1);
    });

    it('exits when ROADMAP.md is missing', async () => {
      mockedExistsSync.mockReturnValue(false);
      await handleRisk('22', {});
      expect(processExitSpy).toHaveBeenCalledWith(1);
    });

    it('handles collector error gracefully', async () => {
      mockCollect.mockImplementation(() => { throw new Error('Phase 99 not found'); });
      await handleRisk('99', {});
      expect(consoleErrorSpy).toHaveBeenCalled();
      expect(processExitSpy).toHaveBeenCalledWith(1);
    });

    it('does not crash on non-fatal persistence error', async () => {
      mockedExistsSync.mockImplementation((p: any) => {
        const s = String(p).replace(/\\/g, '/');
        if (s.includes('ROADMAP.md')) return true;
        if (s.includes('state.db')) return true;
        if (s.includes('.planning/phases')) return true;
        return false;
      });
      const mockSm = {
        initialize: vi.fn(),
        saveRiskAssessment: vi.fn().mockImplementation(() => { throw new Error('DB error'); }),
        close: vi.fn(),
      };
      vi.mocked(StateManager).mockImplementation(function (this: any) {
        Object.assign(this, mockSm);
        return this;
      } as any);

      await handleRisk('22', {});
      // Should still complete without throwing
      expect(RiskRenderer.renderTerminal).toHaveBeenCalled();
    });
  });

  describe('--all mode', () => {
    beforeEach(() => {
      vi.mocked(RoadmapParser.parseFile).mockReturnValue({
        phases: [
          { number: 22, name: 'Risk Gate', completed: false, featureSlug: 'risk-gate', dependsOn: [], goal: '', successCriteria: [], milestone: 'v2.2', featureNumber: 100, planCount: '3', status: 'planned' },
          { number: 23, name: 'Progress Reporter', completed: false, featureSlug: 'progress-reporter', dependsOn: [], goal: '', successCriteria: [], milestone: 'v2.2', featureNumber: 101, planCount: '3', status: 'planned' },
          { number: 21, name: 'Pulse Dashboard', completed: true, featureSlug: 'pulse-dashboard', dependsOn: [], goal: '', successCriteria: [], milestone: 'v2.2', featureNumber: 99, planCount: '3', status: 'shipped' },
        ],
        milestones: [],
        warnings: [],
      } as any);
    });

    it('ranks all unstarted phases', async () => {
      await handleRisk(undefined, { all: true });
      expect(mockCollect).toHaveBeenCalledTimes(2); // 22 and 23, not 21 (completed)
      expect(RiskRenderer.renderAllTerminal).toHaveBeenCalled();
    });

    it('excludes completed phases', async () => {
      await handleRisk(undefined, { all: true });
      const collectCalls = mockCollect.mock.calls.map(c => c[0]);
      expect(collectCalls).not.toContain(21);
    });

    it('outputs JSON with --json', async () => {
      await handleRisk(undefined, { all: true, json: true });
      expect(RiskRenderer.renderAllJson).toHaveBeenCalled();
    });

    it('skips failed phases with warning', async () => {
      mockCollect.mockImplementationOnce(() => { throw new Error('Phase 22 failed'); });
      mockCollect.mockReturnValueOnce({ inputs: makeMockInputs(), warnings: [] });

      await handleRisk(undefined, { all: true });
      expect(consoleErrorSpy).toHaveBeenCalled();
      // Should still render with whatever succeeded
      expect(RiskRenderer.renderAllTerminal).toHaveBeenCalled();
    });

    it('persists all assessments to DB when available', async () => {
      const mockSm = {
        initialize: vi.fn(),
        saveRiskAssessment: vi.fn(),
        close: vi.fn(),
      };
      vi.mocked(StateManager).mockImplementation(function (this: any) {
        Object.assign(this, mockSm);
        return this;
      } as any);
      mockedExistsSync.mockImplementation((p: any) => {
        const s = String(p).replace(/\\/g, '/');
        if (s.includes('ROADMAP.md')) return true;
        if (s.includes('state.db')) return true;
        return false;
      });

      await handleRisk(undefined, { all: true });
      expect(mockSm.saveRiskAssessment).toHaveBeenCalledTimes(2);
    });
  });

  describe('guard checks', () => {
    it('prints usage when no phase and no --all', async () => {
      await handleRisk(undefined, {});
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Usage:'));
    });

    it('exits when ROADMAP.md is missing', async () => {
      mockedExistsSync.mockReturnValue(false);
      await handleRisk('22', {});
      expect(processExitSpy).toHaveBeenCalledWith(1);
    });
  });
});
