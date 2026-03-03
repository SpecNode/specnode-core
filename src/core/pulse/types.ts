/**
 * Pulse Dashboard type definitions.
 * Three-layer architecture: MetricsCollector -> PulseCalculator -> PulseRenderer
 */

/** Raw metric value from data source. null = data unavailable (triggers neutral default). */
export type RawMetricValue = number | null;

/** The 12 metric IDs as a const union for type safety. */
export const METRIC_IDS = [
  'phase_completion',
  'bom_compliance',
  'verification_rate',
  'test_coverage',
  'estimation_accuracy',
  'todo_throughput',
  'budget_utilization',
  'stale_count',
  'plan_to_ship_time',
  'unplanned_additions',
  'retry_rate',
  'provider_status',
] as const;

export type MetricId = typeof METRIC_IDS[number];

/** Raw metrics collected from data sources (before normalization). */
export interface RawMetrics {
  phase_completion: RawMetricValue;       // ratio 0-1: completed / total phases
  bom_compliance: RawMetricValue;         // percentage 0-100: avg BOM compliance across shipped phases
  verification_rate: RawMetricValue;      // ratio 0-1: phases with VERIFICATION.md / total shipped phases
  test_coverage: RawMetricValue;          // ratio 0-1: test files / source files
  estimation_accuracy: RawMetricValue;    // ratio 0-1: avg accuracy from estimation_calibration
  todo_throughput: RawMetricValue;        // ratio 0-1: done todos / total todos
  budget_utilization: RawMetricValue;     // ratio 0-1: actual cost / budget limit (lower is better)
  stale_count: RawMetricValue;            // integer: number of stale phases (ready but not started)
  plan_to_ship_time: RawMetricValue;      // days (average): time from first PLAN.md mtime to last SUMMARY.md mtime
  unplanned_additions: RawMetricValue;    // integer: total unplanned additions across shipped phases
  retry_rate: RawMetricValue;             // ratio 0-1: nodes with retry_count > 0 / total nodes
  provider_status: RawMetricValue;        // ratio 0-1: providers with valid credentials / total configured
}

/** Hardcoded metric weights (sum to 1.0 = 100%). */
export const METRIC_WEIGHTS: Record<MetricId, number> = {
  phase_completion: 0.10,
  bom_compliance: 0.10,
  verification_rate: 0.10,
  test_coverage: 0.10,
  estimation_accuracy: 0.05,
  todo_throughput: 0.10,
  budget_utilization: 0.05,
  stale_count: 0.10,
  plan_to_ship_time: 0.05,
  unplanned_additions: 0.10,
  retry_rate: 0.05,
  provider_status: 0.10,
};

/** Normalized metric: 0-10 scale with metadata. */
export interface NormalizedMetric {
  id: MetricId;
  name: string;          // human-readable display name
  rawValue: RawMetricValue;
  normalizedScore: number; // 0-10
  weight: number;          // from METRIC_WEIGHTS
  weightedScore: number;   // normalizedScore * weight
}

/** Rating band classification. */
export type RatingBand = 'Excellent' | 'Healthy' | 'Attention' | 'Unhealthy';

/** Complete health snapshot — output of PulseCalculator. */
export interface HealthSnapshot {
  compositeScore: number;  // 0-100
  ratingBand: RatingBand;
  metrics: NormalizedMetric[];
  capturedAt: string;      // ISO 8601 timestamp
  phaseNumber: number | null;
  milestone: string;
}

/** Persisted snapshot row from health_snapshots table. */
export interface HealthSnapshotRow {
  id: number;
  phase_number: number | null;
  milestone: string;
  composite_score: number;
  rating_band: string;
  metrics_json: string;
  captured_at: string;
}

/** JSON output schema (versioned). */
export interface PulseJsonOutput {
  version: 1;
  snapshotId: number | null;
  compositeScore: number;
  ratingBand: RatingBand;
  phaseNumber: number | null;
  milestone: string;
  capturedAt: string;
  metrics: Array<{
    id: MetricId;
    name: string;
    rawValue: RawMetricValue;
    normalizedScore: number;
    weight: number;
    weightedScore: number;
  }>;
}

/** Human-readable metric display names. */
export const METRIC_NAMES: Record<MetricId, string> = {
  phase_completion: 'Phase Completion',
  bom_compliance: 'BOM Compliance',
  verification_rate: 'Verification Rate',
  test_coverage: 'Test Coverage',
  estimation_accuracy: 'Estimation Accuracy',
  todo_throughput: 'Todo Throughput',
  budget_utilization: 'Budget Utilization',
  stale_count: 'Stale Count',
  plan_to_ship_time: 'Plan-to-Ship Time',
  unplanned_additions: 'Unplanned Additions',
  retry_rate: 'Retry Rate',
  provider_status: 'Provider Status',
};

/** Rating band thresholds. */
export const RATING_THRESHOLDS = {
  Excellent: 90,
  Healthy: 70,
  Attention: 50,
  // Below 50 = Unhealthy
} as const;

/** Neutral default for missing metrics. */
export const NEUTRAL_SCORE = 5.0;
