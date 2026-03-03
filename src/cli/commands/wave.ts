/**
 * sn wave — Wave computation and visualization.
 *
 * Options:
 *   sn wave --dry-run     — Display wave groups without executing
 *   sn wave --path <path> — Path to ROADMAP.md (default: .planning/ROADMAP.md)
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { DependencyGraph } from '../../core/graph/DependencyGraph.js';
import { WaveEngine } from '../../core/graph/WaveEngine.js';
import type { WaveResult, Wave, WavePhase } from '../../core/graph/types.js';
import { computeMilestoneWaves } from './milestone/yolo.js';

/**
 * Format a WaveResult into a human-readable display string.
 * Exported for direct unit testing.
 *
 * @param result - The WaveResult from WaveEngine.computeWaves().
 * @returns A formatted string with wave groups, critical path, and metrics.
 */
export function formatWaveResult(result: WaveResult): string {
  if (result.totalPhases === 0) {
    return 'No phases found in roadmap.';
  }

  const lines: string[] = [];

  lines.push(chalk.bold('Wave Plan'));
  lines.push(chalk.bold('========='));
  lines.push('');

  // Calculate global max phase line width for aligned brackets [H:07-1]
  let maxPhaseLineWidth = 0;
  for (const wave of result.waves) {
    for (const phase of wave.phases) {
      const phaseText = `  Phase ${phase.number}: ${phase.name}${phase.isOnCriticalPath ? ' *' : ''}`;
      if (phaseText.length > maxPhaseLineWidth) {
        maxPhaseLineWidth = phaseText.length;
      }
    }
  }
  const padWidth = maxPhaseLineWidth + 2;

  // Render each wave
  for (const wave of result.waves) {
    const count = wave.phases.length;
    const waveHeader = count > 1
      ? `Wave ${wave.index + 1} (${count} phases — parallel):`
      : `Wave ${wave.index + 1} (${count} phase):`;
    lines.push(chalk.bold(waveHeader));

    for (const phase of wave.phases) {
      const phaseText = `  Phase ${phase.number}: ${phase.name}${phase.isOnCriticalPath ? ' *' : ''}`;
      const padded = phaseText.padEnd(padWidth);
      const depText = phase.dependsOn.length === 0
        ? '[depends on: none]'
        : `[depends on: ${phase.dependsOn.join(', ')}]`;
      lines.push(`${padded}${depText}`);
    }

    lines.push('');
  }

  // Summary
  lines.push(chalk.dim('---'));
  lines.push(`Total: ${result.totalPhases} phases, ${result.totalWaves} waves`);

  // Critical path
  const cpLine = `Critical path: ${result.criticalPath.join(' -> ')} (${result.criticalPath.length} waves)`;
  lines.push(chalk.cyan(cpLine));

  // Max parallelism — identify which waves achieve it
  const maxWaves: number[] = [];
  for (const wave of result.waves) {
    if (wave.phases.length === result.maxParallelism) {
      maxWaves.push(wave.index + 1);
    }
  }
  lines.push(`Max parallelism: ${result.maxParallelism} (Wave ${maxWaves.join(', Wave ')})`);

  // Speedup
  if (result.totalWaves > 0) {
    const speedup = (result.totalPhases / result.totalWaves).toFixed(2);
    lines.push(`Speedup: ${speedup}x vs sequential (${result.totalPhases} phases / ${result.totalWaves} waves)`);
  }

  return lines.join('\n');
}

export default function wave(program: Command): void {
  program
    .command('wave')
    .description('Wave computation — visualize parallel execution groups')
    .option('--dry-run', 'Display wave groups without executing')
    .option('--path <roadmap>', 'Path to ROADMAP.md', '.planning/ROADMAP.md')
    .action(async (options: { dryRun?: boolean; path: string }) => {
      if (!options.dryRun) {
        console.log(chalk.yellow('Wave execution requires the Milestone YOLO Orchestrator (Phase 31). Use --dry-run to preview wave groups.'));
        return;
      }

      try {
        // Resolve roadmap path relative to cwd [H:09-1]
        const resolvedPath = resolve(process.cwd(), options.path);

        // Check file exists
        if (!existsSync(resolvedPath)) {
          console.log(chalk.red(`ROADMAP.md not found at ${resolvedPath}`));
          return;
        }

        // Compute waves with shipped phases filtered out [Phase 31]
        const result = computeMilestoneWaves(resolvedPath);

        // Display
        console.log(formatWaveResult(result));
      } catch (error: any) {
        console.log(chalk.red(error.message));
      }
    });
}
