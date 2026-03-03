// src/cli/commands/bug-hunt.ts — sn bug-hunt CLI command

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { StateManager } from '../../core/StateManager.js';
import { BugHunter } from '../../core/quality/BugHunter.js';
import { findProjectRoot, readMilestone, findDbPath } from '../../core/quality/helpers.js';
import type { ScanResult } from '../../core/quality/types.js';

export default function bugHunt(program: Command): void {
  program
    .command('bug-hunt')
    .description('Scan VERIFICATION.md files for untracked bugs')
    .option('--milestone <milestone>', 'Scan specific milestone (default: current from STATE.md)')
    .option('--phase <number>', 'Scan single phase only', parseInt)
    .option('--rescan', 'Force full rescan ignoring resolved markers')
    .option('--report', 'Report mode — show findings without creating bugs')
    .option('--severity <severity>', 'Minimum severity filter (critical|major|minor|cosmetic)')
    .action(async (options) => {
      let stateManager: StateManager | null = null;

      try {
        const projectRoot = findProjectRoot();
        if (!projectRoot) {
          console.error(chalk.red('No SpecNode project found. Run sn project new first.'));
          process.exit(1);
        }

        const milestone = options.milestone || readMilestone(projectRoot);

        const dbPath = findDbPath(projectRoot);
        if (!dbPath) {
          console.error(chalk.red('No database found. Run sn project new first.'));
          process.exit(1);
        }

        stateManager = new StateManager(dbPath);
        stateManager.initialize();

        const scanner = new BugHunter(projectRoot, stateManager);

        if (options.report) {
          console.log(chalk.cyan('Report mode — no bugs will be created'));
        }

        console.log(chalk.bold(`Scanning milestone ${milestone}...`));

        const results = await scanner.scanMilestone(milestone, {
          phase: options.phase,
          severity: options.severity,
          rescan: options.rescan,
          reportOnly: options.report,
        });

        // Display results table
        const table = new Table({
          head: ['Phase', 'Slug', 'New', 'Existing', 'Resolved', 'Skipped'],
          colWidths: [8, 30, 6, 10, 10, 9],
        });

        let totalNew = 0;
        let totalExisting = 0;
        let totalResolved = 0;

        for (const r of results) {
          totalNew += r.new_bugs;
          totalExisting += r.existing;
          totalResolved += r.resolved;

          const newCol = r.new_bugs > 0 ? chalk.yellow(String(r.new_bugs)) : chalk.dim('0');
          const existingCol = r.existing > 0 ? String(r.existing) : chalk.dim('0');
          const resolvedCol = r.resolved > 0 ? String(r.resolved) : chalk.dim('0');
          const skippedCol = r.skipped > 0 ? String(r.skipped) : chalk.dim('0');

          table.push([String(r.phase), r.slug, newCol, existingCol, resolvedCol, skippedCol]);
        }

        console.log(table.toString());
        console.log(
          chalk.green(
            `Summary: ${totalNew} new bugs filed, ${totalExisting} already tracked, ${totalResolved} resolved.`,
          ),
        );

        if (options.report && totalNew > 0) {
          console.log(chalk.cyan('Run without --report to create bug files.'));
        }
      } catch (err) {
        console.error(chalk.red(`Bug hunt failed: ${(err as Error).message}`));
        process.exit(1);
      } finally {
        if (stateManager) stateManager.close();
      }
    });
}
