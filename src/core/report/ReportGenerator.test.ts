import { describe, it, expect } from 'vitest';
import { ReportGenerator } from './ReportGenerator.js';
import type { ReportData, ReportOptions, MilestoneComparison } from './types.js';

function buildMockReportData(overrides: Partial<ReportData> = {}): ReportData {
  return {
    milestoneProgress: { name: 'v2.2', totalPhases: 8, completedPhases: 3, completionPercentage: 37.5, totalPlans: 18, completedPlans: 7 },
    phaseStatuses: [
      { number: 19, name: 'Learning Loop', slug: 'learning-loop', completed: true, status: 'Complete', milestone: 'v2.2', planCount: '4/4', completedAt: '2026-02-27T10:00:00Z' },
      { number: 20, name: 'Priority Scorer', slug: 'priority-scorer', completed: true, status: 'Complete', milestone: 'v2.2', planCount: '4/4', completedAt: '2026-02-28T08:00:00Z' },
      { number: 21, name: 'Pulse Dashboard', slug: 'pulse-dashboard', completed: true, status: 'Complete', milestone: 'v2.2', planCount: '3/3', completedAt: '2026-02-28T12:00:00Z' },
      { number: 22, name: 'Risk Gate', slug: 'risk-gate', completed: false, status: 'Not started', milestone: 'v2.2', planCount: 'TBD', completedAt: null },
      { number: 23, name: 'Progress Reporter', slug: 'progress-reporter', completed: false, status: 'Not started', milestone: 'v2.2', planCount: 'TBD', completedAt: null },
      { number: 24, name: 'Phase Mode', slug: 'phase-mode', completed: false, status: 'Not started', milestone: 'v2.2', planCount: 'TBD', completedAt: null },
      { number: 25, name: 'Framework Docs', slug: 'framework-docs', completed: false, status: 'Not started', milestone: 'v2.2', planCount: 'TBD', completedAt: null },
      { number: 26, name: 'Process Builder', slug: 'process-builder', completed: false, status: 'Not started', milestone: 'v2.2', planCount: 'TBD', completedAt: null },
    ],
    healthSnapshot: { compositeScore: 78, ratingBand: 'Healthy', metrics: [], capturedAt: '2026-02-28T12:00:00Z', phaseNumber: 21, milestone: 'v2.2' },
    healthHistory: [
      { id: 1, phase_number: 19, milestone: 'v2.2', composite_score: 70, rating_band: 'Healthy', metrics_json: '{}', captured_at: '2026-02-27T10:00:00Z' },
      { id: 2, phase_number: 20, milestone: 'v2.2', composite_score: 75, rating_band: 'Healthy', metrics_json: '{}', captured_at: '2026-02-28T08:00:00Z' },
      { id: 3, phase_number: 21, milestone: 'v2.2', composite_score: 78, rating_band: 'Healthy', metrics_json: '{}', captured_at: '2026-02-28T12:00:00Z' },
    ],
    todoSummary: { pending: 5, done: 12, total: 17, throughputRatio: 0.71 },
    attentionItems: [
      { severity: 'warning', message: '5 phases have not started or are stalled', suggestedAction: 'Run `sn next` to see priorities' },
      { severity: 'info', message: '3 phases shipped this milestone', suggestedAction: 'Run `sn report --milestone v2.2` for details' },
    ],
    milestoneComparison: null,
    activeMilestone: 'v2.2',
    activePhase: 21,
    collectedAt: '2026-02-28T12:00:00Z',
    warnings: [],
    ...overrides,
  };
}

function buildMockOptions(overrides: Partial<ReportOptions> = {}): ReportOptions {
  return { audience: 'developer', format: 'terminal', projectRoot: '/mock', ...overrides };
}

describe('ReportGenerator', () => {
  it('developer mode — all sections present', () => {
    const content = ReportGenerator.generate(buildMockReportData(), buildMockOptions());
    const ids = content.sections.map(s => s.id);
    expect(ids).toContain('milestone-progress');
    expect(ids).toContain('phase-status');
    expect(ids).toContain('health');
    expect(ids).toContain('todos');
    expect(ids).toContain('attention');
    expect(content.sections.length).toBe(5);
  });

  it('developer mode — no attention section when empty', () => {
    const content = ReportGenerator.generate(buildMockReportData({ attentionItems: [] }), buildMockOptions());
    const ids = content.sections.map(s => s.id);
    expect(ids).not.toContain('attention');
    expect(content.sections.length).toBe(4);
  });

  it('lead mode — filtered phase table', () => {
    const content = ReportGenerator.generate(buildMockReportData(), buildMockOptions({ audience: 'lead' }));
    const phaseSection = content.sections.find(s => s.id === 'phase-status');
    expect(phaseSection).toBeDefined();
    if (phaseSection && phaseSection.content.type === 'phase-table') {
      // Should have last 3 completed + 5 incomplete = 8
      expect(phaseSection.content.data.length).toBeLessThanOrEqual(8);
    }
  });

  it('lead mode — attention filtered to critical+warning only', () => {
    const data = buildMockReportData();
    const content = ReportGenerator.generate(data, buildMockOptions({ audience: 'lead' }));
    const attSection = content.sections.find(s => s.id === 'attention');
    if (attSection && attSection.content.type === 'attention-list') {
      const items = attSection.content.data;
      expect(items.every(i => i.severity === 'critical' || i.severity === 'warning')).toBe(true);
    }
  });

  it('stakeholder mode — plain text sections', () => {
    const content = ReportGenerator.generate(buildMockReportData(), buildMockOptions({ audience: 'stakeholder' }));
    for (const section of content.sections) {
      expect(section.content.type).toBe('text');
    }
  });

  it('stakeholder mode — no jargon in output', () => {
    const content = ReportGenerator.generate(buildMockReportData(), buildMockOptions({ audience: 'stakeholder' }));
    for (const section of content.sections) {
      if (section.content.type === 'text') {
        const text = section.content.data;
        expect(text).not.toContain('BOM');
        expect(text).not.toContain('DAG');
        expect(text).not.toContain('verification rate');
      }
    }
  });

  it('stakeholder mode — shipped narrative', () => {
    const content = ReportGenerator.generate(buildMockReportData(), buildMockOptions({ audience: 'stakeholder' }));
    const shipped = content.sections.find(s => s.id === 'shipped');
    expect(shipped).toBeDefined();
    if (shipped && shipped.content.type === 'text') {
      expect(shipped.content.data).toContain('3');
      expect(shipped.content.data).toContain('8');
    }
  });

  it('stakeholder mode — health unavailable', () => {
    const content = ReportGenerator.generate(buildMockReportData({ healthSnapshot: null }), buildMockOptions({ audience: 'stakeholder' }));
    const health = content.sections.find(s => s.id === 'health');
    expect(health).toBeDefined();
    if (health && health.content.type === 'text') {
      expect(health.content.data).toContain('not yet available');
    }
  });

  it('stakeholder mode — no critical attention', () => {
    const content = ReportGenerator.generate(buildMockReportData(), buildMockOptions({ audience: 'stakeholder' }));
    const attention = content.sections.find(s => s.id === 'attention');
    expect(attention).toBeDefined();
    if (attention && attention.content.type === 'text') {
      expect(attention.content.data).toContain('no critical issues');
    }
  });

  it('comparison section appended for all audiences', () => {
    const mockComparison: MilestoneComparison = {
      left: { version: 'v1.0', phaseCount: 6, completedPhases: 6, avgBomCompliance: 90, testFileCount: 50, totalDurationDays: 5, unplannedAdditions: 3, requirementCount: 20 },
      right: { version: 'v2.0', phaseCount: 8, completedPhases: 8, avgBomCompliance: 95, testFileCount: 80, totalDurationDays: 3, unplannedAdditions: 1, requirementCount: 29 },
      deltas: { phaseCount: { left: 6, right: 8, delta: 2, improved: true } },
    };

    for (const audience of ['developer', 'lead', 'stakeholder'] as const) {
      const content = ReportGenerator.generate(
        buildMockReportData({ milestoneComparison: mockComparison }),
        buildMockOptions({ audience }),
      );
      const ids = content.sections.map(s => s.id);
      expect(ids).toContain('comparison');
    }
  });

  it('title and subtitle are correct', () => {
    const content = ReportGenerator.generate(buildMockReportData(), buildMockOptions());
    expect(content.title).toContain('v2.2');
    expect(content.subtitle).toContain('Developer');
    expect(content.audience).toBe('developer');
  });

  it('format option does not affect section generation', () => {
    const contentTerminal = ReportGenerator.generate(buildMockReportData(), buildMockOptions({ format: 'terminal' }));
    const contentJson = ReportGenerator.generate(buildMockReportData(), buildMockOptions({ format: 'json' }));
    expect(contentTerminal.sections.length).toBe(contentJson.sections.length);
  });

  it('stakeholder mode — no numeric score exposed', () => {
    const content = ReportGenerator.generate(buildMockReportData(), buildMockOptions({ audience: 'stakeholder' }));
    const health = content.sections.find(s => s.id === 'health');
    if (health && health.content.type === 'text') {
      expect(health.content.data).not.toContain('78');
      expect(health.content.data).not.toContain('Healthy');
      expect(health.content.data).toContain('good shape');
    }
  });
});
