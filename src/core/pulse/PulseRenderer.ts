/**
 * PulseRenderer — Presentation layer for Pulse Dashboard.
 *
 * Renders HealthSnapshot to:
 * - Terminal: cli-table3 table with color-coded scores and optional sparkline trends
 * - JSON: versioned PulseJsonOutput to stdout
 * - History: table of past N snapshots
 *
 * Synchronous rendering — all output is string generation + console.log.
 */

import chalk from 'chalk';
import Table from 'cli-table3';
import type {
  HealthSnapshot,
  HealthSnapshotRow,
  NormalizedMetric,
  PulseJsonOutput,
  RatingBand,
} from './types.js';

export class PulseRenderer {
  /**
   * Render HealthSnapshot to terminal with color-coded output.
   * @param snapshot - computed health snapshot
   * @param options - rendering options
   */
  static renderTerminal(
    snapshot: HealthSnapshot,
    options: {
      trend?: boolean;
      historicalSnapshots?: HealthSnapshotRow[];
      warnings?: string[];
    } = {},
  ): string {
    const lines: string[] = [];

    // Header: composite score with rating band
    lines.push('');
    lines.push(PulseRenderer._renderScoreHeader(snapshot.compositeScore, snapshot.ratingBand));
    lines.push('');

    // Metric table
    const tableHeaders = ['Metric', 'Score', 'Weight', 'Weighted'];
    if (options.trend && options.historicalSnapshots && options.historicalSnapshots.length > 0) {
      tableHeaders.push('Trend');
    }

    const table = new Table({
      head: tableHeaders.map(h => chalk.bold(h)),
      colWidths: options.trend ? [22, 8, 8, 10, 14] : [22, 8, 8, 10],
      style: { head: [], border: [] },
    });

    for (const metric of snapshot.metrics) {
      const row: string[] = [
        metric.name,
        PulseRenderer._colorScore(metric.normalizedScore),
        `${(metric.weight * 100).toFixed(0)}%`,
        metric.weightedScore.toFixed(2),
      ];

      if (options.trend && options.historicalSnapshots && options.historicalSnapshots.length > 0) {
        const trendData = PulseRenderer._extractMetricTrend(metric.id, options.historicalSnapshots);
        trendData.push(metric.normalizedScore);
        row.push(PulseRenderer.renderSparkline(trendData));
      }

      table.push(row);
    }

    lines.push(table.toString());
    lines.push('');

    // Attention items: metrics below 5/10
    const attentionItems = snapshot.metrics.filter(m => m.normalizedScore < 5);
    if (attentionItems.length > 0) {
      lines.push(chalk.yellow.bold('Attention Items:'));
      for (const item of attentionItems) {
        lines.push(chalk.yellow(`  - ${item.name}: ${item.normalizedScore.toFixed(1)}/10 (${item.rawValue !== null ? item.rawValue : 'no data'})`));
      }
      lines.push('');
    }

    // Warnings
    if (options.warnings && options.warnings.length > 0) {
      lines.push(chalk.dim('Warnings:'));
      for (const warning of options.warnings) {
        lines.push(chalk.dim(`  - ${warning}`));
      }
      lines.push('');
    }

    // Footer
    lines.push(chalk.dim(`Phase: ${snapshot.phaseNumber ?? 'N/A'} | Milestone: ${snapshot.milestone} | ${snapshot.capturedAt}`));

    return lines.join('\n');
  }

  /**
   * Render the score header with color-coded rating band.
   */
  static _renderScoreHeader(score: number, band: RatingBand): string {
    const colorFn = PulseRenderer._bandColor(band);
    const scoreStr = colorFn.bold(`${Math.round(score)}`);
    const bandStr = colorFn(`${band}`);
    return `  Project Health: ${scoreStr}/100  [${bandStr}]`;
  }

  /**
   * Color a score value based on its magnitude.
   */
  static _colorScore(score: number): string {
    if (score >= 8) return chalk.green(score.toFixed(1));
    if (score >= 5) return chalk.yellow(score.toFixed(1));
    return chalk.red(score.toFixed(1));
  }

  /**
   * Get chalk color function for a rating band.
   */
  static _bandColor(band: RatingBand): typeof chalk {
    switch (band) {
      case 'Excellent': return chalk.green;
      case 'Healthy': return chalk.blue;
      case 'Attention': return chalk.yellow;
      case 'Unhealthy': return chalk.red;
    }
  }

  /**
   * Render a sparkline from a series of values using Unicode block characters.
   * Unicode blocks: U+2581 through U+2588
   * Last 10 data points. Appends direction indicator.
   */
  static renderSparkline(values: number[]): string {
    if (values.length === 0) return chalk.dim('\u2014');
    if (values.length === 1) return chalk.dim('\u00b7');

    const blocks = ['\u2581', '\u2582', '\u2583', '\u2584', '\u2585', '\u2586', '\u2587', '\u2588'];
    const recent = values.slice(-10);

    const min = Math.min(...recent);
    const max = Math.max(...recent);
    const range = max - min;

    const sparkline = recent.map(v => {
      if (range === 0) return blocks[3]; // flat line = mid-height
      const idx = Math.min(7, Math.floor(((v - min) / range) * 7));
      return blocks[idx];
    }).join('');

    // Direction indicator based on last 3 values
    const direction = PulseRenderer._trendDirection(recent);

    return `${sparkline} ${direction}`;
  }

  /**
   * Compute trend direction from recent values.
   * Returns an indicator character: up-arrow (rising), down-arrow (falling), right-arrow (stable)
   */
  static _trendDirection(values: number[]): string {
    if (values.length < 2) return chalk.dim('\u2192');

    const recent = values.slice(-3);
    const first = recent[0];
    const last = recent[recent.length - 1];
    const delta = last - first;
    const threshold = 0.5; // +/-0.5 is considered stable

    if (delta > threshold) return chalk.green('\u2191');
    if (delta < -threshold) return chalk.red('\u2193');
    return chalk.dim('\u2192');
  }

  /**
   * Extract historical values for a specific metric from snapshots.
   */
  static _extractMetricTrend(metricId: string, snapshots: HealthSnapshotRow[]): number[] {
    const values: number[] = [];
    // Snapshots are ordered DESC by captured_at, reverse for chronological order
    const chronological = [...snapshots].reverse();
    for (const snapshot of chronological) {
      try {
        const metricsData = JSON.parse(snapshot.metrics_json);
        if (metricsData.version === 1 && Array.isArray(metricsData.metrics)) {
          const found = metricsData.metrics.find((m: any) => m.id === metricId);
          if (found) values.push(found.normalizedScore);
        }
      } catch {
        // Skip corrupted snapshots — do not crash on invalid JSON
      }
    }
    return values;
  }

  /**
   * Render JSON output to stdout.
   */
  static renderJson(snapshot: HealthSnapshot, snapshotId: number | null): string {
    const output: PulseJsonOutput = {
      version: 1,
      snapshotId,
      compositeScore: snapshot.compositeScore,
      ratingBand: snapshot.ratingBand,
      phaseNumber: snapshot.phaseNumber,
      milestone: snapshot.milestone,
      capturedAt: snapshot.capturedAt,
      metrics: snapshot.metrics.map(m => ({
        id: m.id,
        name: m.name,
        rawValue: m.rawValue,
        normalizedScore: m.normalizedScore,
        weight: m.weight,
        weightedScore: m.weightedScore,
      })),
    };
    return JSON.stringify(output, null, 2);
  }

  /**
   * Render history table of past snapshots.
   */
  static renderHistory(snapshots: HealthSnapshotRow[], limit: number): string {
    if (snapshots.length === 0) {
      return chalk.dim('No health snapshots recorded yet. Run `sn pulse` to create the first snapshot.');
    }

    const table = new Table({
      head: [chalk.bold('#'), chalk.bold('Phase'), chalk.bold('Score'), chalk.bold('Band'), chalk.bold('Date')],
      colWidths: [6, 8, 8, 14, 24],
      style: { head: [], border: [] },
    });

    const display = snapshots.slice(0, limit);
    for (const snap of display) {
      const bandColor = PulseRenderer._bandColor(snap.rating_band as RatingBand);
      table.push([
        String(snap.id),
        snap.phase_number !== null ? String(snap.phase_number) : '\u2014',
        bandColor(snap.composite_score.toFixed(0)),
        bandColor(snap.rating_band),
        snap.captured_at,
      ]);
    }

    return table.toString();
  }
}
