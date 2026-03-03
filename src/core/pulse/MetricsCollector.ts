/**
 * MetricsCollector — Data gathering layer for Pulse Dashboard.
 *
 * Collects 12 raw metrics from diverse sources:
 * - SQLite (StateManager): dag_nodes, token_usage, repomap, task_assessments, estimation_calibration
 * - File system: ROADMAP.md (via RoadmapParser), SUMMARY.md files, todo directories
 * - Config: specnode.config.json (via file read at project root)
 *
 * Each metric collection is wrapped in try/catch. On failure, returns null
 * (which PulseCalculator converts to neutral 5.0).
 *
 * Synchronous execution — all data sources are better-sqlite3 (sync) or readFileSync.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import type { RawMetrics, RawMetricValue } from './types.js';
import type { StateManager } from '../StateManager.js';
import { RoadmapParser } from '../explorer/RoadmapParser.js';

export class MetricsCollector {
  private stateManager: StateManager;
  private projectRoot: string;
  private warnings: string[];

  constructor(stateManager: StateManager, projectRoot: string) {
    this.stateManager = stateManager;
    this.projectRoot = projectRoot;
    this.warnings = [];
  }

  /**
   * Collect all 12 raw metrics. Each metric is independently try/caught.
   * Returns RawMetrics where null = data unavailable.
   */
  collect(): { metrics: RawMetrics; warnings: string[] } {
    this.warnings = [];
    const metrics: RawMetrics = {
      phase_completion: this._collectPhaseCompletion(),
      bom_compliance: this._collectBomCompliance(),
      verification_rate: this._collectVerificationRate(),
      test_coverage: this._collectTestCoverage(),
      estimation_accuracy: this._collectEstimationAccuracy(),
      todo_throughput: this._collectTodoThroughput(),
      budget_utilization: this._collectBudgetUtilization(),
      stale_count: this._collectStaleCount(),
      plan_to_ship_time: this._collectPlanToShipTime(),
      unplanned_additions: this._collectUnplannedAdditions(),
      retry_rate: this._collectRetryRate(),
      provider_status: this._collectProviderStatus(),
    };
    return { metrics, warnings: this.warnings };
  }

  getWarnings(): string[] {
    return [...this.warnings];
  }

  // --- Private metric collection methods ---

  _collectPhaseCompletion(): RawMetricValue {
    try {
      const result = RoadmapParser.parseFile(join(this.projectRoot, '.planning', 'ROADMAP.md'));
      const totalPhases = result.phases;
      if (totalPhases.length === 0) return null;
      const completedPhases = totalPhases.filter(p => p.completed);
      return Math.min(1, Math.max(0, completedPhases.length / totalPhases.length));
    } catch (e) {
      this.warnings.push(`Phase Completion: ${e instanceof Error ? e.message : String(e)} (data source: ROADMAP.md)`);
      return null;
    }
  }

  _collectBomCompliance(): RawMetricValue {
    try {
      const baseDirs = [
        join(this.projectRoot, '.planning', 'milestones'),
        join(this.projectRoot, '.planning', 'archive'),
        join(this.projectRoot, '.planning', 'phases'),
      ];

      const complianceValues: number[] = [];

      for (const baseDir of baseDirs) {
        if (!existsSync(baseDir)) continue;

        let subdirs: string[];
        try {
          subdirs = readdirSync(baseDir, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => d.name);
        } catch {
          continue;
        }

        for (const subdir of subdirs) {
          const subdirPath = join(baseDir, subdir);
          let files: string[];
          try {
            files = readdirSync(subdirPath).filter(f => f.endsWith('SUMMARY.md'));
          } catch {
            continue;
          }

          for (const file of files) {
            const filePath = join(subdirPath, file);
            try {
              const content = readFileSync(filePath, 'utf-8');
              const match = content.match(/BOM_COMPLIANCE:\s*(\d+)%/);
              if (match) {
                complianceValues.push(parseInt(match[1], 10));
              } else {
                this.warnings.push(`BOM Compliance: SUMMARY.md at ${filePath} missing BOM_COMPLIANCE field`);
              }
            } catch {
              continue;
            }
          }
        }
      }

      if (complianceValues.length === 0) return null;
      const avg = complianceValues.reduce((sum, v) => sum + v, 0) / complianceValues.length;
      return Math.min(1, Math.max(0, avg / 100));
    } catch (e) {
      this.warnings.push(`BOM Compliance: ${e instanceof Error ? e.message : String(e)} (data source: SUMMARY.md files)`);
      return null;
    }
  }

  _collectVerificationRate(): RawMetricValue {
    try {
      const result = RoadmapParser.parseFile(join(this.projectRoot, '.planning', 'ROADMAP.md'));
      const completedPhases = result.phases.filter(p => p.completed);
      if (completedPhases.length === 0) return null;

      const baseDirs = [
        join(this.projectRoot, '.planning', 'milestones'),
        join(this.projectRoot, '.planning', 'archive'),
        join(this.projectRoot, '.planning', 'phases'),
      ];

      let verifiedCount = 0;

      for (const baseDir of baseDirs) {
        if (!existsSync(baseDir)) continue;

        let subdirs: string[];
        try {
          subdirs = readdirSync(baseDir, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => d.name);
        } catch {
          continue;
        }

        for (const subdir of subdirs) {
          const subdirPath = join(baseDir, subdir);
          try {
            const files = readdirSync(subdirPath);
            if (files.some(f => f === 'VERIFICATION.md' || f === 'UAT.md')) {
              verifiedCount++;
            }
          } catch {
            continue;
          }
        }
      }

      return Math.min(1, Math.max(0, verifiedCount / completedPhases.length));
    } catch (e) {
      this.warnings.push(`Verification Rate: ${e instanceof Error ? e.message : String(e)} (data source: VERIFICATION.md files)`);
      return null;
    }
  }

  _collectTestCoverage(): RawMetricValue {
    try {
      const entries = this.stateManager.getRepomapEntries();
      const testFiles = entries.filter(e => /\.(test|spec)\./.test(e.path));
      const sourceFiles = entries.filter(e => /\.(ts|tsx)$/.test(e.path) && !/\.(test|spec)\./.test(e.path));
      if (sourceFiles.length === 0) return null;
      return Math.min(1, Math.max(0, testFiles.length / sourceFiles.length));
    } catch (e) {
      this.warnings.push(`Test Coverage: ${e instanceof Error ? e.message : String(e)} (data source: repomap)`);
      return null;
    }
  }

  _collectEstimationAccuracy(): RawMetricValue {
    try {
      const accuracy = this.stateManager.getEstimationAccuracy();
      if (accuracy === null) {
        this.warnings.push('Estimation Accuracy: table missing or insufficient data (requires Phase 19)');
      }
      return accuracy;
    } catch (e) {
      this.warnings.push(`Estimation Accuracy: ${e instanceof Error ? e.message : String(e)} (data source: estimation_calibration)`);
      return null;
    }
  }

  _collectTodoThroughput(): RawMetricValue {
    try {
      const doneDir = join(this.projectRoot, '.planning', 'todos', 'done');
      const pendingDir = join(this.projectRoot, '.planning', 'todos', 'pending');

      let doneCount = 0;
      let pendingCount = 0;

      if (existsSync(doneDir)) {
        doneCount = readdirSync(doneDir).filter(f => f.endsWith('.md')).length;
      }
      if (existsSync(pendingDir)) {
        pendingCount = readdirSync(pendingDir).filter(f => f.endsWith('.md')).length;
      }

      const total = doneCount + pendingCount;
      if (total === 0) return null;
      return Math.min(1, Math.max(0, doneCount / total));
    } catch (e) {
      this.warnings.push(`Todo Throughput: ${e instanceof Error ? e.message : String(e)} (data source: .planning/todos/)`);
      return null;
    }
  }

  _collectBudgetUtilization(): RawMetricValue {
    try {
      const totalCost = this.stateManager.getTotalTokenCost();

      const configPath = join(this.projectRoot, 'specnode.config.json');
      if (!existsSync(configPath)) {
        this.warnings.push('Budget Utilization: No budget_usd configured in specnode.config.json (data source: specnode.config.json)');
        return null;
      }

      const config = JSON.parse(readFileSync(configPath, 'utf-8'));
      const budgetUsd = config.budget_usd;

      if (!budgetUsd || typeof budgetUsd !== 'number' || budgetUsd <= 0) {
        this.warnings.push('Budget Utilization: No budget_usd configured in specnode.config.json (data source: specnode.config.json)');
        return null;
      }

      if (totalCost === null || totalCost === 0) return 0;
      return Math.min(1, totalCost / budgetUsd);
    } catch (e) {
      this.warnings.push(`Budget Utilization: ${e instanceof Error ? e.message : String(e)} (data source: specnode.config.json)`);
      return null;
    }
  }

  _collectStaleCount(): RawMetricValue {
    try {
      const result = RoadmapParser.parseFile(join(this.projectRoot, '.planning', 'ROADMAP.md'));
      const phases = result.phases;

      const completedNumbers = new Set(phases.filter(p => p.completed).map(p => p.number));
      let staleCount = 0;

      for (const phase of phases) {
        if (phase.completed) continue;
        // A phase is stale if all its dependencies are completed (or it has no deps)
        const allDepsCompleted = phase.dependsOn.length === 0 || phase.dependsOn.every(d => completedNumbers.has(d));
        if (allDepsCompleted) staleCount++;
      }

      return Math.max(0, staleCount);
    } catch (e) {
      this.warnings.push(`Stale Count: ${e instanceof Error ? e.message : String(e)} (data source: ROADMAP.md)`);
      return null;
    }
  }

  _collectPlanToShipTime(): RawMetricValue {
    try {
      const result = RoadmapParser.parseFile(join(this.projectRoot, '.planning', 'ROADMAP.md'));
      const completedPhases = result.phases.filter(p => p.completed);
      if (completedPhases.length === 0) return null;

      const baseDirs = [
        join(this.projectRoot, '.planning', 'milestones'),
        join(this.projectRoot, '.planning', 'archive'),
        join(this.projectRoot, '.planning', 'phases'),
      ];

      const durations: number[] = [];

      for (const baseDir of baseDirs) {
        if (!existsSync(baseDir)) continue;

        let subdirs: string[];
        try {
          subdirs = readdirSync(baseDir, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => d.name);
        } catch {
          continue;
        }

        for (const subdir of subdirs) {
          const subdirPath = join(baseDir, subdir);
          try {
            const files = readdirSync(subdirPath);
            const planFiles = files.filter(f => f.endsWith('PLAN.md') || f.match(/\d+-\d+-PLAN\.md/));
            const summaryFiles = files.filter(f => f.endsWith('SUMMARY.md'));

            if (planFiles.length === 0 || summaryFiles.length === 0) continue;

            // Earliest PLAN mtime
            let earliestPlan = Infinity;
            for (const pf of planFiles) {
              const mtime = statSync(join(subdirPath, pf)).mtimeMs;
              if (mtime < earliestPlan) earliestPlan = mtime;
            }

            // Latest SUMMARY mtime
            let latestSummary = 0;
            for (const sf of summaryFiles) {
              const mtime = statSync(join(subdirPath, sf)).mtimeMs;
              if (mtime > latestSummary) latestSummary = mtime;
            }

            if (earliestPlan < Infinity && latestSummary > 0) {
              const durationDays = (latestSummary - earliestPlan) / (1000 * 60 * 60 * 24);
              durations.push(Math.max(0, durationDays));
            }
          } catch {
            continue;
          }
        }
      }

      if (durations.length === 0) return null;
      const avg = durations.reduce((sum, d) => sum + d, 0) / durations.length;
      return Math.max(0, avg);
    } catch (e) {
      this.warnings.push(`Plan-to-Ship Time: ${e instanceof Error ? e.message : String(e)} (data source: PLAN.md/SUMMARY.md files)`);
      return null;
    }
  }

  _collectUnplannedAdditions(): RawMetricValue {
    try {
      const baseDirs = [
        join(this.projectRoot, '.planning', 'milestones'),
        join(this.projectRoot, '.planning', 'archive'),
        join(this.projectRoot, '.planning', 'phases'),
      ];

      let totalUnplanned = 0;
      let foundAnySummary = false;

      for (const baseDir of baseDirs) {
        if (!existsSync(baseDir)) continue;

        let subdirs: string[];
        try {
          subdirs = readdirSync(baseDir, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => d.name);
        } catch {
          continue;
        }

        for (const subdir of subdirs) {
          const subdirPath = join(baseDir, subdir);
          let files: string[];
          try {
            files = readdirSync(subdirPath).filter(f => f.endsWith('SUMMARY.md'));
          } catch {
            continue;
          }

          for (const file of files) {
            foundAnySummary = true;
            const filePath = join(subdirPath, file);
            try {
              const content = readFileSync(filePath, 'utf-8');
              const match = content.match(/UNPLANNED_ADDITIONS:\s*(.+)/);
              if (match) {
                const value = match[1].trim();
                if (/^none$/i.test(value)) {
                  // "None" = 0 unplanned additions
                } else if (/^\d+$/.test(value)) {
                  totalUnplanned += parseInt(value, 10);
                } else {
                  // Comma-separated list
                  const items = value.split(',').map(s => s.trim()).filter(s => s.length > 0);
                  totalUnplanned += items.length;
                }
              }
            } catch {
              continue;
            }
          }
        }
      }

      if (!foundAnySummary) return null;
      return Math.max(0, totalUnplanned);
    } catch (e) {
      this.warnings.push(`Unplanned Additions: ${e instanceof Error ? e.message : String(e)} (data source: SUMMARY.md files)`);
      return null;
    }
  }

  _collectRetryRate(): RawMetricValue {
    try {
      const stats = this.stateManager.getDagRetryStats();
      if (stats === null) return null;
      return Math.min(1, Math.max(0, stats.retried / stats.total));
    } catch (e) {
      this.warnings.push(`Retry Rate: ${e instanceof Error ? e.message : String(e)} (data source: dag_nodes)`);
      return null;
    }
  }

  _collectProviderStatus(): RawMetricValue {
    try {
      const configPath = join(this.projectRoot, 'specnode.config.json');
      if (!existsSync(configPath)) return null;

      const config = JSON.parse(readFileSync(configPath, 'utf-8'));
      const tiers = config.tiers;
      if (!tiers || typeof tiers !== 'object') return null;

      // Collect unique providers across all tiers
      const providerSet = new Set<string>();
      for (const tierKey of Object.keys(tiers)) {
        const tierProviders = tiers[tierKey];
        if (Array.isArray(tierProviders)) {
          for (const p of tierProviders) {
            if (p.provider) providerSet.add(p.provider);
          }
        }
      }

      if (providerSet.size === 0) return null;

      // Map providers to their env var names
      const envVarMap: Record<string, string> = {
        openai: 'OPENAI_API_KEY',
        anthropic: 'ANTHROPIC_API_KEY',
        google: 'GOOGLE_GENERATIVE_AI_API_KEY',
        groq: 'GROQ_API_KEY',
        ollama: 'OLLAMA_API_KEY', // local, may not need key
      };

      let withKeys = 0;
      for (const provider of providerSet) {
        const envVar = envVarMap[provider];
        if (provider === 'ollama') {
          // Ollama is local, always "available"
          withKeys++;
        } else if (envVar && process.env[envVar]) {
          withKeys++;
        }
      }

      return Math.min(1, Math.max(0, withKeys / providerSet.size));
    } catch (e) {
      this.warnings.push(`Provider Status: ${e instanceof Error ? e.message : String(e)} (data source: specnode.config.json)`);
      return null;
    }
  }
}
