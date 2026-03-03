import { describe, it, expect } from 'vitest';
import { PulseRenderer } from './PulseRenderer.js';
import { METRIC_IDS, METRIC_WEIGHTS, METRIC_NAMES } from './types.js';
import type { HealthSnapshot, HealthSnapshotRow, RatingBand } from './types.js';

function makeSnapshot(score: number, band: RatingBand): HealthSnapshot {
  return {
    compositeScore: score,
    ratingBand: band,
    metrics: METRIC_IDS.map(id => ({
      id,
      name: METRIC_NAMES[id],
      rawValue: score / 10,
      normalizedScore: score / 10,
      weight: METRIC_WEIGHTS[id],
      weightedScore: (score / 10) * METRIC_WEIGHTS[id],
    })),
    capturedAt: '2026-02-28T12:00:00.000Z',
    phaseNumber: 21,
    milestone: 'v2.2',
  };
}

function makeSnapshotRow(id: number, score: number, band: string): HealthSnapshotRow {
  return {
    id,
    phase_number: 21,
    milestone: 'v2.2',
    composite_score: score,
    rating_band: band,
    metrics_json: JSON.stringify({
      version: 1,
      metrics: METRIC_IDS.map(mid => ({ id: mid, normalizedScore: score / 10 })),
    }),
    captured_at: '2026-02-28T12:00:00.000Z',
  };
}

describe('PulseRenderer', () => {
  // --- renderTerminal() tests ---

  describe('renderTerminal()', () => {
    it('includes composite score and rating band', () => {
      const output = PulseRenderer.renderTerminal(makeSnapshot(75, 'Healthy'));
      expect(output).toContain('Project Health:');
      expect(output).toContain('75');
      expect(output).toContain('Healthy');
    });

    it('includes all 12 metric rows', () => {
      const output = PulseRenderer.renderTerminal(makeSnapshot(75, 'Healthy'));
      for (const name of Object.values(METRIC_NAMES)) {
        expect(output).toContain(name);
      }
    });

    it('highlights attention items below 5/10', () => {
      const snapshot = makeSnapshot(30, 'Unhealthy');
      // Set one metric to below 5
      snapshot.metrics[0].normalizedScore = 3.0;
      snapshot.metrics[0].rawValue = 0.3;
      const output = PulseRenderer.renderTerminal(snapshot);
      expect(output).toContain('Attention Items');
      expect(output).toContain(snapshot.metrics[0].name);
    });

    it('includes warnings when provided', () => {
      const output = PulseRenderer.renderTerminal(makeSnapshot(75, 'Healthy'), {
        warnings: ['Test warning message'],
      });
      expect(output).toContain('Test warning message');
    });

    it('omits trend column without --trend', () => {
      const output = PulseRenderer.renderTerminal(makeSnapshot(75, 'Healthy'), { trend: false });
      expect(output).not.toContain('Trend');
    });

    it('includes trend column with --trend and historical data', () => {
      const histSnapshots = [makeSnapshotRow(1, 60, 'Attention'), makeSnapshotRow(2, 70, 'Healthy')];
      const output = PulseRenderer.renderTerminal(makeSnapshot(75, 'Healthy'), {
        trend: true,
        historicalSnapshots: histSnapshots,
      });
      expect(output).toContain('Trend');
    });
  });

  // --- renderSparkline() tests ---

  describe('renderSparkline()', () => {
    it('returns dash for empty data', () => {
      const result = PulseRenderer.renderSparkline([]);
      expect(result).toContain('\u2014'); // em-dash
    });

    it('returns dot for single value', () => {
      const result = PulseRenderer.renderSparkline([5]);
      expect(result).toContain('\u00b7'); // middle dot
    });

    it('renders Unicode blocks for multiple values', () => {
      const result = PulseRenderer.renderSparkline([1, 3, 5, 7, 9]);
      // Should contain at least some block characters
      expect(result).toMatch(/[\u2581\u2582\u2583\u2584\u2585\u2586\u2587\u2588]/);
    });

    it('includes direction indicator for rising trend', () => {
      const result = PulseRenderer.renderSparkline([1, 3, 5, 7, 9]);
      expect(result).toContain('\u2191'); // up arrow
    });

    it('includes direction indicator for falling trend', () => {
      const result = PulseRenderer.renderSparkline([9, 7, 5, 3, 1]);
      expect(result).toContain('\u2193'); // down arrow
    });

    it('includes stable indicator for flat trend', () => {
      const result = PulseRenderer.renderSparkline([5, 5, 5, 5, 5]);
      expect(result).toContain('\u2192'); // right arrow
    });
  });

  // --- renderJson() tests ---

  describe('renderJson()', () => {
    it('outputs valid JSON with version 1', () => {
      const output = PulseRenderer.renderJson(makeSnapshot(75, 'Healthy'), 42);
      const parsed = JSON.parse(output);
      expect(parsed.version).toBe(1);
    });

    it('includes snapshotId', () => {
      const output = PulseRenderer.renderJson(makeSnapshot(75, 'Healthy'), 42);
      const parsed = JSON.parse(output);
      expect(parsed.snapshotId).toBe(42);
    });

    it('includes all 12 metrics', () => {
      const output = PulseRenderer.renderJson(makeSnapshot(75, 'Healthy'), 1);
      const parsed = JSON.parse(output);
      expect(parsed.metrics).toHaveLength(12);
      const ids = parsed.metrics.map((m: any) => m.id);
      for (const id of METRIC_IDS) {
        expect(ids).toContain(id);
      }
    });
  });

  // --- renderHistory() tests ---

  describe('renderHistory()', () => {
    it('returns message for empty snapshots', () => {
      const output = PulseRenderer.renderHistory([], 10);
      expect(output).toContain('No health snapshots');
    });

    it('renders table rows for past snapshots', () => {
      const snapshots = [
        makeSnapshotRow(1, 75, 'Healthy'),
        makeSnapshotRow(2, 85, 'Healthy'),
        makeSnapshotRow(3, 92, 'Excellent'),
      ];
      const output = PulseRenderer.renderHistory(snapshots, 10);
      expect(output).toContain('75');
      expect(output).toContain('85');
      expect(output).toContain('92');
    });
  });

  // --- _extractMetricTrend() tests ---

  describe('_extractMetricTrend()', () => {
    it('extracts chronological values from snapshots', () => {
      const snapshots = [
        makeSnapshotRow(3, 90, 'Excellent'), // most recent (index 0, DESC order)
        makeSnapshotRow(2, 80, 'Healthy'),
        makeSnapshotRow(1, 70, 'Healthy'),   // oldest
      ];
      const values = PulseRenderer._extractMetricTrend('phase_completion', snapshots);
      expect(values).toHaveLength(3);
      // Should be in chronological order (reversed from DESC)
      expect(values[0]).toBe(7.0); // score 70 / 10
      expect(values[1]).toBe(8.0); // score 80 / 10
      expect(values[2]).toBe(9.0); // score 90 / 10
    });

    it('skips corrupted metrics_json', () => {
      const snapshots: HealthSnapshotRow[] = [
        { id: 2, phase_number: 21, milestone: 'v2.2', composite_score: 80, rating_band: 'Healthy', metrics_json: 'INVALID JSON', captured_at: '2026-02-28T12:00:00.000Z' },
        makeSnapshotRow(1, 70, 'Healthy'),
      ];
      const values = PulseRenderer._extractMetricTrend('phase_completion', snapshots);
      expect(values).toHaveLength(1); // Only the valid one
    });
  });
});
