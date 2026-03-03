/**
 * sn lessons — Browse and filter phase lessons.
 *
 * Usage:
 *   sn lessons                           # List all lessons (recent first)
 *   sn lessons --phase 14                # Filter by phase number
 *   sn lessons --category process        # Filter by category
 *   sn lessons --severity critical       # Filter by severity
 *   sn lessons --calibration             # Show estimation accuracy trends
 *   sn lessons --json                    # JSON output
 */

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { existsSync } from 'fs';
import { join } from 'path';
import { StateManager } from '../../core/StateManager.js';
import type { PhaseLesson, EstimationCalibration } from '../../core/StateManager.js';

function findDbPath(): string | null {
  const dbPath = join(process.cwd(), '.specnode', 'state.db');
  return existsSync(dbPath) ? dbPath : null;
}

function displayLessonsTable(lessons: PhaseLesson[]): void {
  const table = new Table({
    head: [
      chalk.cyan('Phase'),
      chalk.cyan('Category'),
      chalk.cyan('Severity'),
      chalk.cyan('Lesson'),
    ],
    colWidths: [8, 12, 12, 60],
    wordWrap: true,
  });

  for (const lesson of lessons) {
    const severityColor = lesson.severity === 'critical'
      ? chalk.red(lesson.severity)
      : lesson.severity === 'important'
        ? chalk.yellow(lesson.severity)
        : chalk.gray(lesson.severity);

    table.push([
      String(lesson.phase_number),
      lesson.category,
      severityColor,
      lesson.title.length > 57 ? lesson.title.slice(0, 57) + '...' : lesson.title,
    ]);
  }

  console.log(`\n${chalk.bold('Phase Lessons')} (${lessons.length} total)\n`);
  console.log(table.toString());
}

function displayCalibration(sm: StateManager, json: boolean): void {
  const calibrations = sm.getCalibration();

  if (calibrations.length === 0) {
    console.log(chalk.yellow(
      'No calibration data found. Calibration is recorded at phase completion.'
    ));
    return;
  }

  if (json) {
    console.log(JSON.stringify(calibrations, null, 2));
    return;
  }

  // Group by phase number
  const byPhase = new Map<number, EstimationCalibration[]>();
  for (const cal of calibrations) {
    const existing = byPhase.get(cal.phase_number) || [];
    existing.push(cal);
    byPhase.set(cal.phase_number, existing);
  }

  const table = new Table({
    head: [
      chalk.cyan('Phase'),
      chalk.cyan('Plans (P/A)'),
      chalk.cyan('Files (P/A)'),
      chalk.cyan('Budget (P/A)'),
      chalk.cyan('Duration (P/A)'),
      chalk.cyan('Avg Accuracy'),
    ],
    colWidths: [8, 14, 14, 14, 14, 14],
  });

  for (const [phaseNum, cals] of byPhase) {
    const row: string[] = [String(phaseNum)];
    let totalAccuracy = 0;
    let dimCount = 0;
    for (const dim of ['plans', 'files', 'budget', 'duration'] as const) {
      const cal = cals.find(c => c.dimension === dim);
      if (cal) {
        row.push(`${cal.predicted}/${cal.actual}`);
        totalAccuracy += Math.min(cal.accuracy, 1.0);
        dimCount++;
      } else {
        row.push('\u2014');
      }
    }
    const avgAccuracy = dimCount > 0 ? (totalAccuracy / dimCount) : 0;
    const accuracyStr = avgAccuracy.toFixed(2);
    const accuracyColor = avgAccuracy >= 0.9
      ? chalk.green(accuracyStr)
      : avgAccuracy >= 0.7
        ? chalk.yellow(accuracyStr)
        : chalk.red(accuracyStr);
    row.push(accuracyColor);
    table.push(row);
  }

  console.log(`\n${chalk.bold('Estimation Calibration')}\n`);
  console.log(table.toString());
}

export default function lessons(program: Command): void {
  program
    .command('lessons')
    .description('Browse and filter phase lessons')
    .option('--phase <number>', 'Filter by phase number', parseInt)
    .option('--category <category>', 'Filter by category (process, technical, estimation)')
    .option('--severity <severity>', 'Filter by severity (critical, important, minor)')
    .option('--calibration', 'Show estimation calibration trends')
    .option('--json', 'Output as JSON')
    .action(async (opts) => {
      const dbPath = findDbPath();
      if (!dbPath) {
        console.log(chalk.yellow('No SpecNode project found. Run `sn project init` first.'));
        return;
      }

      const sm = new StateManager(dbPath);
      sm.initialize();

      if (opts.calibration) {
        displayCalibration(sm, opts.json);
        return;
      }

      const filters: { phase?: number; category?: string; severity?: string } = {};
      if (opts.phase) filters.phase = opts.phase;
      if (opts.category) filters.category = opts.category;
      if (opts.severity) filters.severity = opts.severity;

      const lessonsList = sm.getLessonsFiltered(filters);

      if (lessonsList.length === 0) {
        console.log(chalk.yellow(
          'No lessons found. Run `sn phase transition <N>` to generate lessons from a completed phase.'
        ));
        return;
      }

      if (opts.json) {
        console.log(JSON.stringify(lessonsList, null, 2));
        return;
      }

      displayLessonsTable(lessonsList);
    });
}
