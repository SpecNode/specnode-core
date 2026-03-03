import { describe, it, expect } from 'vitest';
import { ReportRenderer } from './ReportRenderer.js';
import type { ReportContent, ReportData, ReportSection, MilestoneComparison, PhaseStatus } from './types.js';

function buildMockReportContent(audience: 'developer' | 'lead' | 'stakeholder' = 'developer'): ReportContent {
  const sections: ReportSection[] = [];

  if (audience === 'developer' || audience === 'lead') {
    sections.push({
      id: 'milestone-progress',
      title: 'Milestone Progress',
      content: { type: 'milestone-progress', data: { name: 'v2.2', totalPhases: 8, completedPhases: 3, completionPercentage: 37.5, totalPlans: 18, completedPlans: 7 } },
    });
    sections.push({
      id: 'phase-status',
      title: 'Phase Status',
      content: { type: 'phase-table', data: [
        { number: 19, name: 'Learning Loop', slug: 'learning-loop', completed: true, status: 'Complete', milestone: 'v2.2', planCount: '4/4', completedAt: '2026-02-27T10:00:00Z' },
        { number: 22, name: 'Risk Gate', slug: 'risk-gate', completed: false, status: 'Not started', milestone: 'v2.2', planCount: 'TBD', completedAt: null },
      ]},
    });
    sections.push({
      id: 'health',
      title: 'Project Health',
      content: { type: 'health-summary', data: { snapshot: { compositeScore: 78, ratingBand: 'Healthy' as const, metrics: [], capturedAt: '2026-02-28T12:00:00Z', phaseNumber: 21, milestone: 'v2.2' }, history: [
        { id: 1, phase_number: 19, milestone: 'v2.2', composite_score: 70, rating_band: 'Healthy', metrics_json: '{}', captured_at: '2026-02-27T10:00:00Z' },
        { id: 2, phase_number: 20, milestone: 'v2.2', composite_score: 75, rating_band: 'Healthy', metrics_json: '{}', captured_at: '2026-02-28T08:00:00Z' },
        { id: 3, phase_number: 21, milestone: 'v2.2', composite_score: 78, rating_band: 'Healthy', metrics_json: '{}', captured_at: '2026-02-28T12:00:00Z' },
      ]}},
    });
    sections.push({
      id: 'attention',
      title: 'Attention Items',
      content: { type: 'attention-list', data: [
        { severity: 'warning', message: '5 phases stalled', suggestedAction: 'Run `sn next`' },
        { severity: 'critical', message: 'Health below 50', suggestedAction: 'Run `sn pulse --trend`' },
      ]},
    });
  } else {
    sections.push({
      id: 'shipped',
      title: "What We've Shipped",
      content: { type: 'text', data: 'We have completed 3 of 8 planned features.' },
    });
    sections.push({
      id: 'health',
      title: 'Project Health',
      content: { type: 'text', data: 'The project is in good shape.' },
    });
  }

  return {
    title: 'Progress Report: v2.2',
    subtitle: 'Developer Report — 2026-02-28T12:00:00Z',
    generatedAt: '2026-02-28T12:00:00Z',
    audience,
    sections,
  };
}

function buildMockReportData(): ReportData {
  return {
    milestoneProgress: { name: 'v2.2', totalPhases: 8, completedPhases: 3, completionPercentage: 37.5, totalPlans: 18, completedPlans: 7 },
    phaseStatuses: [
      { number: 19, name: 'Learning Loop', slug: 'learning-loop', completed: true, status: 'Complete', milestone: 'v2.2', planCount: '4/4', completedAt: '2026-02-27T10:00:00Z' },
    ],
    healthSnapshot: { compositeScore: 78, ratingBand: 'Healthy', metrics: [], capturedAt: '2026-02-28T12:00:00Z', phaseNumber: 21, milestone: 'v2.2' },
    healthHistory: [],
    todoSummary: { pending: 5, done: 12, total: 17, throughputRatio: 0.71 },
    attentionItems: [{ severity: 'warning', message: 'Test warning', suggestedAction: 'Test action' }],
    milestoneComparison: null,
    activeMilestone: 'v2.2',
    activePhase: 21,
    collectedAt: '2026-02-28T12:00:00Z',
    warnings: [],
  };
}

describe('ReportRenderer', () => {
  describe('renderTerminal', () => {
    it('renders developer content with title', () => {
      const output = ReportRenderer.renderTerminal(buildMockReportContent());
      expect(output).toContain('Progress Report');
      expect(output).toContain('Milestone Progress');
    });

    it('renders milestone-progress section', () => {
      const output = ReportRenderer.renderTerminal(buildMockReportContent());
      expect(output).toContain('v2.2');
      expect(output).toContain('37.5%');
    });

    it('renders attention-list with severity labels', () => {
      const output = ReportRenderer.renderTerminal(buildMockReportContent());
      expect(output).toContain('WARNING');
      expect(output).toContain('CRITICAL');
    });

    it('renders health-summary with null snapshot', () => {
      const content = buildMockReportContent();
      const healthSection = content.sections.find(s => s.id === 'health');
      if (healthSection && healthSection.content.type === 'health-summary') {
        healthSection.content.data.snapshot = null;
      }
      const output = ReportRenderer.renderTerminal(content);
      expect(output).toContain('not yet available');
    });

    it('renders comparison section', () => {
      const content = buildMockReportContent();
      content.sections.push({
        id: 'comparison',
        title: 'Milestone Comparison',
        content: { type: 'comparison', data: {
          left: { version: 'v1.0', phaseCount: 6, completedPhases: 6, avgBomCompliance: 90, testFileCount: 50, totalDurationDays: 5, unplannedAdditions: 3, requirementCount: 20 },
          right: { version: 'v2.0', phaseCount: 8, completedPhases: 8, avgBomCompliance: 95, testFileCount: 80, totalDurationDays: 3, unplannedAdditions: 1, requirementCount: 29 },
          deltas: { phaseCount: { left: 6, right: 8, delta: 2, improved: true } },
        }},
      });
      const output = ReportRenderer.renderTerminal(content);
      expect(output).toContain('v1.0');
      expect(output).toContain('v2.0');
      expect(output).toContain('Delta');
    });

    it('renders text section (stakeholder)', () => {
      const content = buildMockReportContent('stakeholder');
      const output = ReportRenderer.renderTerminal(content);
      expect(output).toContain('completed 3 of 8');
    });
  });

  describe('renderMarkdown', () => {
    it('renders with correct header', () => {
      const output = ReportRenderer.renderMarkdown(buildMockReportContent());
      expect(output).toMatch(/^# Progress Report:/);
      expect(output).toContain('## Milestone Progress');
    });

    it('renders phase table as markdown', () => {
      const output = ReportRenderer.renderMarkdown(buildMockReportContent());
      expect(output).toContain('| # | Phase |');
    });

    it('contains no ANSI escape codes', () => {
      const output = ReportRenderer.renderMarkdown(buildMockReportContent());
      // eslint-disable-next-line no-control-regex
      expect(output).not.toMatch(/\x1b\[/);
    });

    it('renders comparison as markdown table', () => {
      const content = buildMockReportContent();
      content.sections.push({
        id: 'comparison',
        title: 'Milestone Comparison',
        content: { type: 'comparison', data: {
          left: { version: 'v1.0', phaseCount: 6, completedPhases: 6, avgBomCompliance: 90, testFileCount: 50, totalDurationDays: 5, unplannedAdditions: 3, requirementCount: 20 },
          right: { version: 'v2.0', phaseCount: 8, completedPhases: 8, avgBomCompliance: 95, testFileCount: 80, totalDurationDays: 3, unplannedAdditions: 1, requirementCount: 29 },
          deltas: { phaseCount: { left: 6, right: 8, delta: 2, improved: true } },
        }},
      });
      const output = ReportRenderer.renderMarkdown(content);
      expect(output).toContain('v1.0');
      expect(output).toContain('v2.0');
    });
  });

  describe('renderJson', () => {
    it('returns valid JSON with version 1', () => {
      const output = ReportRenderer.renderJson(buildMockReportData());
      const parsed = JSON.parse(output);
      expect(parsed.version).toBe(1);
    });

    it('includes all required fields', () => {
      const output = ReportRenderer.renderJson(buildMockReportData());
      const parsed = JSON.parse(output);
      expect(parsed).toHaveProperty('milestoneProgress');
      expect(parsed).toHaveProperty('phases');
      expect(parsed).toHaveProperty('health');
      expect(parsed).toHaveProperty('todos');
      expect(parsed).toHaveProperty('attentionItems');
      expect(parsed).toHaveProperty('comparison');
      expect(parsed).toHaveProperty('warnings');
    });

    it('handles null health', () => {
      const data = buildMockReportData();
      data.healthSnapshot = null;
      const output = ReportRenderer.renderJson(data);
      const parsed = JSON.parse(output);
      expect(parsed.health).toBeNull();
    });

    it('includes full data regardless of audience', () => {
      const output = ReportRenderer.renderJson(buildMockReportData());
      const parsed = JSON.parse(output);
      expect(parsed.phases.length).toBe(1);
      expect(parsed.todos.pending).toBe(5);
    });
  });

  describe('sparkline', () => {
    it('renders sparkline via health-summary with history', () => {
      const output = ReportRenderer.renderTerminal(buildMockReportContent());
      // With 3 history entries, sparkline should appear
      expect(output).toContain('Trend:');
    });
  });

  describe('phase table row limit', () => {
    it('truncates at 20 rows', () => {
      const phases: PhaseStatus[] = Array.from({ length: 25 }, (_, i) => ({
        number: i + 1,
        name: `Phase ${i + 1}`,
        slug: `phase-${i + 1}`,
        completed: false,
        status: 'Not started',
        milestone: 'v2.2',
        planCount: 'TBD',
        completedAt: null,
      }));

      const content: ReportContent = {
        title: 'Test',
        subtitle: 'Test',
        generatedAt: '2026-02-28T12:00:00Z',
        audience: 'developer',
        sections: [{ id: 'phase-status', title: 'Phase Status', content: { type: 'phase-table', data: phases } }],
      };

      const output = ReportRenderer.renderTerminal(content);
      expect(output).toContain('and 5 more');
    });
  });
});
