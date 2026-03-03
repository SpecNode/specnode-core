import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { StateManager } from '../../core/StateManager.js';
import { ReportDataCollector } from '../../core/report/ReportDataCollector.js';
import { ReportGenerator } from '../../core/report/ReportGenerator.js';
import { ReportRenderer } from '../../core/report/ReportRenderer.js';
import type { ReportOptions } from '../../core/report/types.js';

export default function report(program: Command): void {
  program
    .command('report')
    .description('Progress report — audience-specific project summaries')
    .option('--audience <mode>', 'Audience mode: developer, lead, stakeholder', 'developer')
    .option('--output <format>', 'Output format: terminal, markdown', 'terminal')
    .option('--json', 'Output machine-readable JSON (overrides --output and --audience)')
    .option('--period <duration>', 'Activity period filter, e.g. 30d, 7d')
    .option('--since <date>', 'Activity filter from date, e.g. 2026-02-01')
    .option('--milestone <version>', 'Filter to specific milestone, e.g. v2.2')
    .option('--compare <milestones>', 'Compare two milestones, e.g. v1.0,v2.0')
    .action(async (options) => {
      await handleReport(options);
    });
}

async function handleReport(options: {
  audience?: string;
  output?: string;
  json?: boolean;
  period?: string;
  since?: string;
  milestone?: string;
  compare?: string;
}): Promise<void> {
  const projectRoot = process.cwd();

  // Validate --audience
  const validAudiences = ['developer', 'lead', 'stakeholder'];
  if (options.audience && !validAudiences.includes(options.audience)) {
    console.log(chalk.red(`Error: --audience must be one of: ${validAudiences.join(', ')}`));
    process.exit(1);
  }

  // Validate mutual exclusivity
  if (options.period && options.since) {
    console.log(chalk.red('Error: --period and --since are mutually exclusive.'));
    process.exit(1);
  }

  // Parse --compare
  let compare: [string, string] | undefined;
  if (options.compare) {
    const parts = options.compare.split(',').map((s: string) => s.trim());
    if (parts.length !== 2) {
      console.log(chalk.red('Error: --compare requires exactly two comma-separated milestone versions (e.g. v1.0,v2.0)'));
      process.exit(1);
    }
    compare = parts as [string, string];
  }

  // Determine format
  const format = options.json ? 'json' : (options.output || 'terminal');

  // Check database exists
  const dbPath = join(projectRoot, '.specnode', 'state.db');
  if (!existsSync(dbPath)) {
    console.log(chalk.red('No SpecNode project found. Run `sn init` first.'));
    process.exit(1);
  }

  const stateManager = new StateManager(dbPath);
  try {
    stateManager.initialize();

    const reportOptions: ReportOptions = {
      audience: (options.audience || 'developer') as 'developer' | 'lead' | 'stakeholder',
      format: format as 'terminal' | 'markdown' | 'json',
      period: options.period,
      since: options.since,
      milestone: options.milestone,
      compare,
      projectRoot,
    };

    // Step 1: Collect data
    const collector = new ReportDataCollector(stateManager, projectRoot);
    const data = collector.collect(reportOptions);

    // Step 2: JSON output (bypass audience filtering)
    if (format === 'json') {
      console.log(ReportRenderer.renderJson(data));
      return;
    }

    // Step 3: Generate audience-specific content
    const content = ReportGenerator.generate(data, reportOptions);

    // Step 4: Render output
    if (format === 'markdown') {
      const markdown = ReportRenderer.renderMarkdown(content);
      const reportPath = join(projectRoot, '.planning', 'REPORT.md');
      writeFileSync(reportPath, markdown, 'utf-8');
      console.log(chalk.green(`Report written to ${reportPath}`));
    } else {
      console.log(ReportRenderer.renderTerminal(content));
    }

    // Print warnings
    if (data.warnings.length > 0) {
      console.log('');
      console.log(chalk.yellow('Warnings:'));
      data.warnings.forEach(w => console.log(chalk.dim(`  - ${w}`)));
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.log(chalk.red(`Report error: ${msg}`));
    process.exit(1);
  } finally {
    stateManager.close();
  }
}
