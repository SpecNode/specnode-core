import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import { WishlistReporter } from './WishlistReporter.js';
import type { WishlistAnalysis, GapEntry, CoverageSummary, FeatureRecord } from './types.js';

vi.mock('node:fs');

// ---- Factory helpers ----

function makeFeatureRecord(overrides: Partial<FeatureRecord> = {}): FeatureRecord {
  return {
    number: 61,
    name: 'Test Feature',
    slug: 'test-feature',
    tier: 'public',
    status: 'planned',
    shippedVersion: null,
    requirement: null,
    rationale: null,
    category: 'Test',
    phaseNumber: null,
    ...overrides,
  };
}

function makeGap(overrides: Partial<GapEntry> = {}): GapEntry {
  return {
    feature: makeFeatureRecord(),
    effortScore: 5,
    valueScore: 7,
    priorityScore: 1.4,
    feasibilityScore: null,
    hasTodo: true,
    todoPath: '/test/61.md',
    affectedFiles: ['src/test.ts'],
    dependencyBoost: 0,
    ...overrides,
  };
}

function makeSummary(overrides: Partial<CoverageSummary> = {}): CoverageSummary {
  return {
    totalFeatures: 100,
    shippedFeatures: 60,
    plannedFeatures: 40,
    unknownFeatures: 0,
    coveragePercent: 60.0,
    byTier: {
      public: { shipped: 50, planned: 10, total: 60 },
      pro: { shipped: 0, planned: 28, total: 28 },
      private: { shipped: 0, planned: 2, total: 2 },
    },
    ...overrides,
  };
}

function makeAnalysis(overrides: Partial<WishlistAnalysis> = {}): WishlistAnalysis {
  return {
    summary: makeSummary(),
    gaps: [
      makeGap({ feature: makeFeatureRecord({ number: 61, name: 'Feature A', tier: 'public' }), priorityScore: 2.0 }),
      makeGap({ feature: makeFeatureRecord({ number: 62, name: 'Feature B', tier: 'pro' }), priorityScore: 1.5 }),
      makeGap({ feature: makeFeatureRecord({ number: 63, name: 'Feature C', tier: 'private' }), priorityScore: 1.0 }),
    ],
    recommendations: [
      makeGap({ feature: makeFeatureRecord({ number: 61, name: 'Feature A' }), priorityScore: 2.0 }),
      makeGap({ feature: makeFeatureRecord({ number: 62, name: 'Feature B' }), priorityScore: 1.5 }),
    ],
    warnings: ['Feature #99 has no pending todo file'],
    generatedAt: '2026-02-28T10:00:00.000Z',
    ...overrides,
  };
}

describe('WishlistReporter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('formatTerminal', () => {
    it('includes coverage summary with percentage', () => {
      const reporter = new WishlistReporter();
      const output = reporter.formatTerminal(makeAnalysis(), {});
      expect(output).toContain('60.0%');
      expect(output).toContain('60/100');
    });

    it('renders gap table with all columns', () => {
      const reporter = new WishlistReporter();
      const output = reporter.formatTerminal(makeAnalysis(), {});
      expect(output).toContain('61');
      expect(output).toContain('Feature A');
    });

    it('renders recommendations section', () => {
      const reporter = new WishlistReporter();
      const output = reporter.formatTerminal(makeAnalysis(), {});
      expect(output).toContain('Recommendations');
      expect(output).toContain('#61');
    });

    it('filters gaps by tier when option set', () => {
      const reporter = new WishlistReporter();
      // Use analysis with no recommendations to isolate gap filtering behavior
      const analysis = makeAnalysis({ recommendations: [], warnings: [] });
      const output = reporter.formatTerminal(analysis, { tier: 'public' });
      expect(output).toContain('Feature A');
      expect(output).not.toContain('Feature B');
      expect(output).not.toContain('Feature C');
    });

    it('sorts by effort when sort=effort', () => {
      const analysis = makeAnalysis({
        gaps: [
          makeGap({ feature: makeFeatureRecord({ number: 61, name: 'High Effort' }), effortScore: 9 }),
          makeGap({ feature: makeFeatureRecord({ number: 62, name: 'Low Effort' }), effortScore: 2 }),
        ],
      });
      const reporter = new WishlistReporter();
      const output = reporter.formatTerminal(analysis, { sort: 'effort' });
      const highIdx = output.indexOf('High Effort');
      const lowIdx = output.indexOf('Low Effort');
      expect(lowIdx).toBeLessThan(highIdx); // ascending effort
    });

    it('includes shipped features when all=true', () => {
      const reporter = new WishlistReporter();
      const output = reporter.formatTerminal(makeAnalysis(), { all: true });
      // With all=true, the gap table section is always rendered
      expect(output).toContain('Feature A');
    });
  });

  describe('formatMarkdown', () => {
    it('generates valid Markdown with headers', () => {
      const reporter = new WishlistReporter();
      const output = reporter.formatMarkdown(makeAnalysis(), {});
      expect(output).toContain('# Wishlist Report');
      expect(output).toContain('## Coverage Summary');
      expect(output).toContain('## Gap Analysis');
      expect(output).toContain('## Recommendations');
    });

    it('includes Markdown table with correct columns', () => {
      const reporter = new WishlistReporter();
      const output = reporter.formatMarkdown(makeAnalysis(), {});
      expect(output).toContain('| # | Feature | Tier | Effort | Value | Priority |');
      expect(output).toContain('| --- | --- | --- | --- | --- | --- |');
    });

    it('includes generation timestamp', () => {
      const reporter = new WishlistReporter();
      const output = reporter.formatMarkdown(makeAnalysis(), {});
      expect(output).toContain('2026-02-28T10:00:00.000Z');
    });
  });

  describe('formatJson', () => {
    it('produces valid JSON with expected keys', () => {
      const reporter = new WishlistReporter();
      const output = reporter.formatJson(makeAnalysis(), {});
      const parsed = JSON.parse(output);
      expect(parsed).toHaveProperty('summary');
      expect(parsed).toHaveProperty('gaps');
      expect(parsed).toHaveProperty('recommendations');
      expect(parsed).toHaveProperty('warnings');
      expect(parsed).toHaveProperty('generatedAt');
    });

    it('applies tier filter before serialization', () => {
      const reporter = new WishlistReporter();
      const output = reporter.formatJson(makeAnalysis(), { tier: 'public' });
      const parsed = JSON.parse(output);
      expect(parsed.gaps.every((g: GapEntry) => g.feature.tier === 'public')).toBe(true);
    });

    it('applies sort before serialization', () => {
      const reporter = new WishlistReporter();
      const analysis = makeAnalysis({
        gaps: [
          makeGap({ feature: makeFeatureRecord({ number: 61 }), effortScore: 9 }),
          makeGap({ feature: makeFeatureRecord({ number: 62 }), effortScore: 2 }),
        ],
      });
      const output = reporter.formatJson(analysis, { sort: 'effort' });
      const parsed = JSON.parse(output);
      expect(parsed.gaps[0].effortScore).toBe(2);
      expect(parsed.gaps[1].effortScore).toBe(9);
    });
  });

  describe('report', () => {
    it('selects terminal format by default', () => {
      const reporter = new WishlistReporter();
      const output = reporter.report(makeAnalysis(), {});
      // Terminal format includes colored coverage bar
      expect(output).toContain('60.0%');
    });

    it('selects JSON format when json=true', () => {
      const reporter = new WishlistReporter();
      const output = reporter.report(makeAnalysis(), { json: true });
      const parsed = JSON.parse(output);
      expect(parsed).toHaveProperty('summary');
    });

    it('writes Markdown to file when output path provided', () => {
      vi.mocked(fs.writeFileSync).mockImplementation(() => {});
      const reporter = new WishlistReporter();
      reporter.report(makeAnalysis(), { output: '/tmp/test.md' });
      expect(fs.writeFileSync).toHaveBeenCalledWith('/tmp/test.md', expect.any(String), 'utf-8');
    });

    it('handles file write errors gracefully', () => {
      vi.mocked(fs.writeFileSync).mockImplementation(() => {
        throw new Error('ENOENT: no such file or directory');
      });
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const reporter = new WishlistReporter();
      // Should not throw
      expect(() => reporter.report(makeAnalysis(), { output: '/nonexistent/dir/test.md' })).not.toThrow();
      consoleSpy.mockRestore();
    });
  });

  describe('renderCoverageBar', () => {
    it('renders correct bar width', () => {
      const reporter = new WishlistReporter();
      const bar = reporter.renderCoverageBar(50, 20);
      expect(bar).toContain('50.0%');
    });

    it('handles 0% coverage', () => {
      const reporter = new WishlistReporter();
      const bar = reporter.renderCoverageBar(0, 10);
      expect(bar).toContain('0.0%');
    });

    it('handles 100% coverage', () => {
      const reporter = new WishlistReporter();
      const bar = reporter.renderCoverageBar(100, 10);
      expect(bar).toContain('100.0%');
    });
  });
});
