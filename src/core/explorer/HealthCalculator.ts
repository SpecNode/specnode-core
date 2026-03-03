import type { HealthMetrics, PhaseInfo, RoadmapPhase } from './types.js';
import type { DagNode, RepomapRow } from '../StateManager.js';

export class HealthCalculator {
  static compute(
    phases: PhaseInfo[],
    roadmapPhases: RoadmapPhase[],
    dagNodes: DagNode[],
    repomapEntries: RepomapRow[] | null
  ): HealthMetrics {
    // Phase completion rate
    const phaseCompletionRate = roadmapPhases.length > 0
      ? roadmapPhases.filter(p => p.completed).length / roadmapPhases.length
      : 0;

    // DAG success rate
    const dagSuccessRate = dagNodes.length > 0
      ? dagNodes.filter(n => n.status === 'success').length / dagNodes.length
      : 1;

    // Test coverage rate
    let testCoverageRate = 0.5; // default: unknown
    if (repomapEntries && repomapEntries.length > 0) {
      const testFiles = repomapEntries.filter(e => /\.(test|spec)\./.test(e.path));
      const sourceFiles = repomapEntries.filter(e =>
        /\.(ts|tsx)$/.test(e.path) && !/\.(test|spec)\./.test(e.path)
      );
      testCoverageRate = sourceFiles.length > 0
        ? testFiles.length / sourceFiles.length
        : 0.5;
    }

    // Stale phase count
    const completedNumbers = new Set(
      roadmapPhases.filter(p => p.completed).map(p => p.number)
    );
    const stalePhaseCount = roadmapPhases.filter(p => {
      if (p.completed) return false;
      if (p.dependsOn.length === 0) return false;
      return p.dependsOn.every(dep => completedNumbers.has(dep));
    }).length;

    // Budget health
    // TODO(Phase-21): Replace with actual budget utilization from health_snapshots table
    const budgetHealth = 1.0;

    // Composite score
    const stalePenalty = Math.max(0, 1 - (stalePhaseCount * 0.2));
    const compositeScore = Math.round(
      (phaseCompletionRate * 30 + dagSuccessRate * 30 + testCoverageRate * 20 + stalePenalty * 10 + budgetHealth * 10) * 10
    ) / 10;

    // Rating band
    let ratingBand: HealthMetrics['ratingBand'];
    if (compositeScore >= 90) ratingBand = 'Excellent';
    else if (compositeScore >= 70) ratingBand = 'Healthy';
    else if (compositeScore >= 50) ratingBand = 'Attention';
    else ratingBand = 'Unhealthy';

    return {
      phaseCompletionRate,
      dagSuccessRate,
      testCoverageRate,
      stalePhaseCount,
      budgetHealth,
      compositeScore,
      ratingBand,
    };
  }
}
