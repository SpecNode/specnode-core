import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { StateManager } from '../../core/StateManager.js';
import { MetricsCollector } from '../../core/pulse/MetricsCollector.js';
import { PulseCalculator } from '../../core/pulse/PulseCalculator.js';
import { PulseRenderer } from '../../core/pulse/PulseRenderer.js';

export default function pulse(program: Command): void {
  program
    .command('pulse')
    .description('Project health dashboard — composite score, metrics, and trends')
    .option('--trend', 'Show sparkline trends from historical data')
    .option('--json', 'Output machine-readable JSON')
    .option('--no-save', 'Do not persist health snapshot')
    .option('--history <N>', 'Show last N historical snapshots', parseInt)
    .action(async (options) => {
      await handlePulse(options);
    });
}

async function handlePulse(options: {
  trend?: boolean;
  json?: boolean;
  save?: boolean; // Commander inverts --no-save to save=false
  history?: number;
}): Promise<void> {
  const projectRoot = process.cwd();
  const dbPath = join(projectRoot, '.specnode', 'state.db');

  // Guard: check database exists
  if (!existsSync(dbPath)) {
    console.error(chalk.red('No SpecNode project found. Run `sn init` first.'));
    process.exit(1);
  }

  const stateManager = new StateManager(dbPath);
  try {
    stateManager.initialize();

    // History mode: display past snapshots and exit
    if (options.history !== undefined) {
      const limit = options.history > 0 ? options.history : 10;
      const snapshots = stateManager.getHealthSnapshots(limit);
      console.log(PulseRenderer.renderHistory(snapshots, limit));
      return;
    }

    // Read current state for phase number and milestone
    const { phaseNumber, milestone } = readCurrentState(projectRoot);

    // Step 1: Collect metrics
    const collector = new MetricsCollector(stateManager, projectRoot);
    const { metrics: rawMetrics, warnings } = collector.collect();

    // Step 2: Compute composite score
    const snapshot = PulseCalculator.compute(rawMetrics, phaseNumber, milestone);

    // Step 3: Persist snapshot (unless --no-save)
    // Per CONTEXT.md Q62: save after compute, before render
    let snapshotId: number | null = null;
    if (options.save !== false) {
      snapshotId = stateManager.insertHealthSnapshot({
        phase_number: snapshot.phaseNumber,
        milestone: snapshot.milestone,
        composite_score: snapshot.compositeScore,
        rating_band: snapshot.ratingBand,
        metrics_json: JSON.stringify({
          version: 1,
          metrics: snapshot.metrics.map(m => ({
            id: m.id,
            name: m.name,
            rawValue: m.rawValue,
            normalizedScore: m.normalizedScore,
            weight: m.weight,
            weightedScore: m.weightedScore,
          })),
        }),
        captured_at: snapshot.capturedAt,
      });
    }

    // Step 4: Render output
    if (options.json) {
      console.log(PulseRenderer.renderJson(snapshot, snapshotId));
    } else {
      // Fetch historical snapshots for trend display
      let historicalSnapshots: any[] = [];
      if (options.trend) {
        historicalSnapshots = stateManager.getHealthSnapshots(10);
      }

      console.log(PulseRenderer.renderTerminal(snapshot, {
        trend: options.trend,
        historicalSnapshots,
        warnings,
      }));
    }
  } catch (error) {
    // Catch unhandled errors from MetricsCollector/PulseCalculator/PulseRenderer
    // and provide a user-friendly message instead of raw stack trace
    const msg = error instanceof Error ? error.message : String(error);
    console.error(chalk.red(`Pulse dashboard error: ${msg}`));
    process.exit(1);
  } finally {
    stateManager.close();
  }
}

/**
 * Read current phase number and milestone from STATE.md.
 * Falls back to null/unknown if STATE.md is missing or unreadable.
 */
function readCurrentState(projectRoot: string): { phaseNumber: number | null; milestone: string } {
  try {
    const statePath = join(projectRoot, '.planning', 'STATE.md');
    if (!existsSync(statePath)) {
      return { phaseNumber: null, milestone: 'unknown' };
    }
    const content = readFileSync(statePath, 'utf-8');

    // Extract active_phase from YAML frontmatter
    const phaseMatch = content.match(/active_phase:\s*(\d+)/);
    const phaseNumber = phaseMatch ? parseInt(phaseMatch[1], 10) : null;

    // Extract milestone from YAML frontmatter
    const milestoneMatch = content.match(/milestone:\s*(\S+)/);
    const milestone = milestoneMatch ? milestoneMatch[1] : 'unknown';

    return { phaseNumber, milestone };
  } catch {
    return { phaseNumber: null, milestone: 'unknown' };
  }
}
