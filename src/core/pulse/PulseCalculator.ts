/**
 * PulseCalculator — Computation layer for Pulse Dashboard.
 *
 * Pure static class. Takes RawMetrics, normalizes each to 0-10,
 * applies hardcoded weights, computes weighted average composite score (0-100),
 * classifies into rating band.
 *
 * Formula: composite = sum(normalizedScore_i * weight_i) * 10
 * Rating bands: Excellent >= 90, Healthy >= 70, Attention >= 50, Unhealthy < 50
 */

import {
  type RawMetrics,
  type NormalizedMetric,
  type HealthSnapshot,
  type RatingBand,
  type MetricId,
  METRIC_IDS,
  METRIC_WEIGHTS,
  METRIC_NAMES,
  RATING_THRESHOLDS,
  NEUTRAL_SCORE,
} from './types.js';

export class PulseCalculator {
  /**
   * Compute a HealthSnapshot from raw metrics.
   * @param rawMetrics - 12 raw metric values (null = unavailable)
   * @param phaseNumber - current active phase number (from STATE.md)
   * @param milestone - current milestone name
   * @returns Complete HealthSnapshot with composite score and rating band
   */
  static compute(
    rawMetrics: RawMetrics,
    phaseNumber: number | null,
    milestone: string,
  ): HealthSnapshot {
    const metrics: NormalizedMetric[] = METRIC_IDS.map((id) => {
      const rawValue = rawMetrics[id];
      const normalizedScore = PulseCalculator.normalize(id, rawValue);
      const weight = METRIC_WEIGHTS[id];
      return {
        id,
        name: METRIC_NAMES[id],
        rawValue,
        normalizedScore,
        weight,
        weightedScore: normalizedScore * weight,
      };
    });

    // Composite = sum of weighted scores * 10 (scale from 0-10 to 0-100)
    const compositeScore = Math.round(
      metrics.reduce((sum, m) => sum + m.weightedScore, 0) * 10
    );

    const ratingBand = PulseCalculator.classifyBand(compositeScore);

    return {
      compositeScore,
      ratingBand,
      metrics,
      capturedAt: new Date().toISOString(),
      phaseNumber,
      milestone,
    };
  }

  /**
   * Normalize a raw metric value to 0-10 scale.
   * null values become NEUTRAL_SCORE (5.0).
   *
   * Most metrics are ratios (0-1) that map linearly to 0-10.
   * Special cases:
   * - stale_count: inverse mapping (0 stale = 10, 5+ stale = 0)
   * - plan_to_ship_time: inverse mapping (faster = higher score)
   * - unplanned_additions: inverse mapping (fewer = higher score)
   * - budget_utilization: inverse mapping (lower spending = higher score)
   * - retry_rate: inverse mapping (fewer retries = higher score)
   */
  static normalize(id: MetricId, rawValue: number | null): number {
    if (rawValue === null) return NEUTRAL_SCORE;

    switch (id) {
      // Direct ratio metrics: raw 0-1 maps to 0-10
      case 'phase_completion':
      case 'bom_compliance':
      case 'verification_rate':
      case 'test_coverage':
      case 'estimation_accuracy':
      case 'todo_throughput':
      case 'provider_status':
        return Math.min(10, Math.max(0, rawValue * 10));

      // Inverse ratio metrics: raw 0-1 maps to 10-0 (lower raw = better)
      case 'budget_utilization':
        // 0% utilized = 10 (perfect), 100% = 5 (on budget), >100% = decreasing to 0
        return Math.min(10, Math.max(0, 10 - rawValue * 5));

      case 'retry_rate':
        // 0% retries = 10, 50% retries = 5, 100% retries = 0
        return Math.min(10, Math.max(0, (1 - rawValue) * 10));

      // Integer metrics: custom normalization
      case 'stale_count':
        // 0 stale = 10, 1 = 8, 2 = 6, 3 = 4, 4 = 2, 5+ = 0
        return Math.min(10, Math.max(0, 10 - rawValue * 2));

      case 'plan_to_ship_time':
        // <= 0.5 days = 10 (fast), 1 day = 8, 3 days = 4, 5+ days = 0
        return Math.min(10, Math.max(0, 10 - rawValue * 2));

      case 'unplanned_additions':
        // 0 additions = 10, 1 = 8, 2 = 6, 3 = 4, 4 = 2, 5+ = 0
        return Math.min(10, Math.max(0, 10 - rawValue * 2));

      default:
        return NEUTRAL_SCORE;
    }
  }

  /**
   * Classify composite score into rating band.
   */
  static classifyBand(compositeScore: number): RatingBand {
    if (compositeScore >= RATING_THRESHOLDS.Excellent) return 'Excellent';
    if (compositeScore >= RATING_THRESHOLDS.Healthy) return 'Healthy';
    if (compositeScore >= RATING_THRESHOLDS.Attention) return 'Attention';
    return 'Unhealthy';
  }
}
