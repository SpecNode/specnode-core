/**
 * ReportDataCollector — Data aggregation layer for Progress Reporter.
 *
 * Collects data from 5 existing sources:
 * - StateManager (health snapshots)
 * - MetricsCollector + PulseCalculator (live health)
 * - RoadmapParser (phase statuses)
 * - TodoFileReader (todo counts)
 * - MilestoneDataLoader (milestone comparison)
 *
 * Each data source is independently try/caught.
 * Missing data = warning, not crash.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import type { StateManager } from '../StateManager.js';
import { MetricsCollector } from '../pulse/MetricsCollector.js';
import { PulseCalculator } from '../pulse/PulseCalculator.js';
import { RoadmapParser } from '../explorer/RoadmapParser.js';
import { TodoFileReader } from '../scoring/TodoFileReader.js';
import { MilestoneDataLoader } from './MilestoneDataLoader.js';
import type {
  ReportOptions,
  ReportData,
  MilestoneProgress,
  PhaseStatus,
  TodoSummary,
  AttentionItem,
  HealthSnapshot,
} from './types.js';

export class ReportDataCollector {
  constructor(
    private stateManager: StateManager,
    private projectRoot: string,
  ) {}

  /**
   * Collect all report data from available sources.
   * Each source is independently try/caught — single source failure does not crash collection.
   */
  collect(options: ReportOptions): ReportData {
    // Mutual exclusivity enforcement
    if (options.period && options.since) {
      throw new Error('--period and --since are mutually exclusive');
    }

    const warnings: string[] = [];
    const collectedAt = new Date().toISOString();

    // (a) Milestone progress from STATE.md
    let milestoneProgress: MilestoneProgress = {
      name: 'unknown',
      totalPhases: 0,
      completedPhases: 0,
      completionPercentage: 0,
      totalPlans: 0,
      completedPlans: 0,
    };
    let activeMilestone = 'unknown';
    let activePhase: number | null = null;

    try {
      const statePath = join(this.projectRoot, '.planning', 'STATE.md');
      const content = readFileSync(statePath, 'utf-8');
      const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
      if (fmMatch) {
        const fm = fmMatch[1];
        const milestoneMatch = fm.match(/milestone:\s*(\S+)/);
        const activePhaseMatch = fm.match(/active_phase:\s*(\d+)/);
        const totalPhasesMatch = fm.match(/total_phases:\s*(\d+)/);
        const completedPhasesMatch = fm.match(/completed_phases:\s*(\d+)/);
        const totalPlansMatch = fm.match(/total_plans:\s*(\d+)/);
        const completedPlansMatch = fm.match(/completed_plans:\s*(\d+)/);

        activeMilestone = milestoneMatch ? milestoneMatch[1] : 'unknown';
        activePhase = activePhaseMatch ? parseInt(activePhaseMatch[1], 10) : null;

        const totalPhases = totalPhasesMatch ? parseInt(totalPhasesMatch[1], 10) : 0;
        const completedPhases = completedPhasesMatch ? parseInt(completedPhasesMatch[1], 10) : 0;
        const totalPlans = totalPlansMatch ? parseInt(totalPlansMatch[1], 10) : 0;
        const completedPlans = completedPlansMatch ? parseInt(completedPlansMatch[1], 10) : 0;

        milestoneProgress = {
          name: activeMilestone,
          totalPhases,
          completedPhases,
          completionPercentage: totalPhases > 0 ? Math.round((completedPhases / totalPhases) * 1000) / 10 : 0,
          totalPlans,
          completedPlans,
        };
      }
    } catch (e) {
      warnings.push(`STATE.md: ${e instanceof Error ? e.message : String(e)}`);
    }

    // (b) Phase statuses from ROADMAP.md
    let phaseStatuses: PhaseStatus[] = [];
    try {
      const roadmapPath = join(this.projectRoot, '.planning', 'ROADMAP.md');
      const result = RoadmapParser.parseFile(roadmapPath);
      phaseStatuses = result.phases.map(phase => {
        let completedAt: string | null = null;
        try {
          const summaryPath = join(
            this.projectRoot, '.planning', 'phases',
            `${phase.number}-${phase.featureSlug}`,
            `${phase.number}-SUMMARY.md`,
          );
          if (existsSync(summaryPath)) {
            completedAt = statSync(summaryPath).mtime.toISOString();
          }
        } catch {
          // skip completedAt lookup
        }

        return {
          number: phase.number,
          name: phase.name,
          slug: phase.featureSlug,
          completed: phase.completed,
          status: phase.status,
          milestone: phase.milestone,
          planCount: phase.planCount,
          completedAt,
        };
      });

      // Milestone filter
      if (options.milestone) {
        phaseStatuses = phaseStatuses.filter(p => p.milestone.includes(options.milestone!));
      }
    } catch (e) {
      warnings.push(`ROADMAP.md: ${e instanceof Error ? e.message : String(e)}`);
    }

    // (c) Health snapshot (live, read-only)
    let healthSnapshot: HealthSnapshot | null = null;
    try {
      const collector = new MetricsCollector(this.stateManager, this.projectRoot);
      const { metrics: rawMetrics, warnings: metricWarnings } = collector.collect();
      warnings.push(...metricWarnings);
      healthSnapshot = PulseCalculator.compute(rawMetrics, activePhase, activeMilestone);
    } catch (e) {
      warnings.push(`Health: ${e instanceof Error ? e.message : String(e)}`);
      healthSnapshot = null;
    }

    // (d) Health history
    let healthHistory: import('../pulse/types.js').HealthSnapshotRow[] = [];
    try {
      healthHistory = this.stateManager.getHealthSnapshots(10);
    } catch (e) {
      warnings.push(`Health history: ${e instanceof Error ? e.message : String(e)}`);
    }

    // (e) Todo summary
    let todoSummary: TodoSummary = { pending: 0, done: 0, total: 0, throughputRatio: 0 };
    try {
      const todosDir = join(this.projectRoot, '.planning', 'todos');
      const doneDir = join(this.projectRoot, '.planning', 'todos', 'done');
      const reader = new TodoFileReader(todosDir, doneDir);
      const pending = reader.readPendingTodos().length;
      let done = 0;
      try {
        if (existsSync(doneDir)) {
          done = readdirSync(doneDir).filter(f => f.endsWith('.md')).length;
        }
      } catch {
        // skip
      }
      const total = pending + done;
      todoSummary = {
        pending,
        done,
        total,
        throughputRatio: total > 0 ? Math.round((done / total) * 100) / 100 : 0,
      };
    } catch (e) {
      warnings.push(`Todos: ${e instanceof Error ? e.message : String(e)}`);
    }

    // (f) Attention items
    const attentionItems = this._detectAttentionItems(phaseStatuses, healthSnapshot, todoSummary, activeMilestone);

    // (g) Milestone comparison
    let milestoneComparison: import('./types.js').MilestoneComparison | null = null;
    if (options.compare) {
      try {
        const mdLoader = new MilestoneDataLoader(this.projectRoot);
        milestoneComparison = mdLoader.compareMilestones(options.compare[0], options.compare[1]);
        warnings.push(...mdLoader.getWarnings());
      } catch (e) {
        warnings.push(`Comparison: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    // (h) Period filtering — creates activityPhases separately
    let activityPhases: PhaseStatus[] | undefined;
    if (options.period || options.since) {
      let cutoff: Date;
      if (options.period) {
        const match = options.period.match(/^(\d+)d$/);
        const days = match ? parseInt(match[1], 10) : 30;
        cutoff = new Date(Date.now() - days * 86400000);
      } else {
        cutoff = new Date(options.since!);
      }
      activityPhases = this._applyPeriodFilter(phaseStatuses, cutoff);
    }

    return {
      milestoneProgress,
      phaseStatuses,
      healthSnapshot,
      healthHistory,
      todoSummary,
      attentionItems,
      milestoneComparison,
      activeMilestone,
      activePhase,
      collectedAt,
      warnings,
      activityPhases,
    };
  }

  /**
   * Detect items requiring attention based on current data.
   */
  private _detectAttentionItems(
    phases: PhaseStatus[],
    health: HealthSnapshot | null,
    todos: TodoSummary,
    activeMilestone: string,
  ): AttentionItem[] {
    const items: AttentionItem[] = [];

    // Critical: health below 50
    if (health && health.compositeScore < 50) {
      items.push({
        severity: 'critical',
        message: `Project health is Unhealthy (${health.compositeScore}/100)`,
        suggestedAction: 'Run `sn pulse --trend` to investigate',
      });
    }

    // Warning: stale phases
    const staleCount = phases.filter(p => !p.completed && p.status !== 'executing').length;
    if (staleCount > 3) {
      items.push({
        severity: 'warning',
        message: `${staleCount} phases have not started or are stalled`,
        suggestedAction: 'Run `sn next` to see priorities',
      });
    }

    // Warning: health needs attention (50-69)
    if (health && health.compositeScore >= 50 && health.compositeScore < 70) {
      items.push({
        severity: 'warning',
        message: `Project health needs Attention (${health.compositeScore}/100)`,
        suggestedAction: 'Run `sn pulse` for details',
      });
    }

    // Warning: large backlog
    if (todos.pending > 10) {
      items.push({
        severity: 'warning',
        message: `${todos.pending} pending todos in backlog`,
        suggestedAction: 'Run `sn todo assess` to prioritize',
      });
    }

    // Info: completed phases
    const completedCount = phases.filter(p => p.completed).length;
    if (completedCount > 0) {
      items.push({
        severity: 'info',
        message: `${completedCount} phases shipped this milestone`,
        suggestedAction: `Run \`sn report --milestone ${activeMilestone}\` for details`,
      });
    }

    return items;
  }

  /**
   * Filter phases to only those completed after the cutoff date.
   */
  private _applyPeriodFilter(phases: PhaseStatus[], cutoff: Date): PhaseStatus[] {
    return phases.filter(p => p.completedAt !== null && new Date(p.completedAt) >= cutoff);
  }
}
