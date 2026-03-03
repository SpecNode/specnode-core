/**
 * sn project map — Repository mapping command with interactive planner, token budget
 * enforcement, and multiple output modes.
 *
 * Modes:
 *   default  — sync, show budget status, print text map, show top-file table
 *   -i       — interactive enquirer MultiSelect planner with token counts
 *   --summary — aggregate statistics (total files, total tokens, last sync)
 *   --json   — structured JSON output of all repomap entries
 *   --sync   — run incremental sync and report completion only
 *
 * Budget thresholds (relative to user-supplied --budget, default 50k):
 *   <= budget        → green (healthy)
 *   budget–1.5x budget → yellow warning (soft limit exceeded)
 *   > 1.5x budget    → red hard halt (must prune before proceeding)
 */

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { existsSync } from 'fs';
import { join } from 'path';
import { StateManager } from '../../../core/StateManager.js';
import { MapperEngine } from '../../../core/mapper/MapperEngine.js';
import type { RepomapEntry } from '../../../core/mapper/types.js';

// ---------------------------------------------------------------------------
// Token budget defaults
// ---------------------------------------------------------------------------

const DEFAULT_BUDGET = 50_000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Locate the .specnode/state.db by checking cwd.
 * Returns null if not found (project not initialized).
 */
function findDbPath(): string | null {
  const dbPath = join(process.cwd(), '.specnode', 'state.db');
  return existsSync(dbPath) ? dbPath : null;
}

/**
 * Print a colored token budget status line.
 * Uses the user-supplied budget as the denominator and threshold baseline.
 */
function printBudgetStatus(total: number, budget: number): void {
  const softLimit = budget;
  const hardLimit = Math.ceil(budget * 1.5);
  if (total <= softLimit) {
    console.log(chalk.green(`Token budget: ${total.toLocaleString()} / ${softLimit.toLocaleString()}`));
  } else if (total <= hardLimit) {
    console.log(
      chalk.yellow(`WARNING: Token budget exceeded (${total.toLocaleString()} / ${softLimit.toLocaleString()}). Consider pruning.`)
    );
  } else {
    console.log(
      chalk.red(`HARD LIMIT EXCEEDED: ${total.toLocaleString()} / ${softLimit.toLocaleString()} tokens.`)
    );
    console.log(chalk.yellow(`  Run: sn project map -i  to interactively prune your context`));
  }
}

/**
 * Build and print a summary table of the top N files by connectivity score.
 */
function printSummaryTable(entries: RepomapEntry[], topN = 20): void {
  const top = entries.slice(0, topN);

  const table = new Table({
    head: [
      chalk.white('File'),
      chalk.white('Tokens'),
      chalk.white('Symbols'),
      chalk.white('Connectivity'),
    ],
    colWidths: [52, 10, 10, 14],
    wordWrap: true,
  });

  for (const entry of top) {
    table.push([
      entry.relativePath,
      String(entry.tokens),
      String(entry.symbols.length),
      String(entry.connectivityScore),
    ]);
  }

  console.log('\n' + table.toString());
}

/**
 * Print aggregate summary statistics (total files, total tokens, last sync).
 * Used for --summary mode instead of the per-file table.
 */
function printAggregateSummary(entries: RepomapEntry[], engine: MapperEngine, budget: number): void {
  const totalFiles = entries.length;
  const totalTokens = engine.getTotalTokens();
  const lastSyncAt = engine.getLastSyncAt();
  const lastSyncStr = lastSyncAt
    ? new Date(lastSyncAt).toLocaleString()
    : 'Never';

  console.log('');
  console.log(chalk.bold('Repository Summary:'));
  console.log(`  Total files:  ${totalFiles.toLocaleString()}`);
  console.log(`  Total tokens: ${totalTokens.toLocaleString()}`);
  console.log(`  Last sync:    ${lastSyncStr}`);
  console.log('');
  printBudgetStatus(totalTokens, budget);
}

// ---------------------------------------------------------------------------
// Interactive planner
// ---------------------------------------------------------------------------

async function runInteractivePlanner(
  engine: MapperEngine,
  hardLimit: number
): Promise<void> {
  const entries = engine.getEntries();

  if (entries.length === 0) {
    console.log(chalk.yellow('No files in repomap. Run sn project map first.'));
    return;
  }

  // Build a lookup map for token counts by relative path
  const tokensByPath = new Map<string, number>();
  for (const entry of entries) {
    tokensByPath.set(entry.relativePath, entry.tokens);
  }

  // enquirer v2.4.1 uses CommonJS. Use dynamic import with fallback.
  let MultiSelect: new (options: Record<string, unknown>) => { run(): Promise<string[]> };
  try {
    const enquirer = await import('enquirer');
    // Try named export first, then default.default
    const EnquirerClass = (enquirer as unknown as Record<string, unknown>).MultiSelect
      ?? ((enquirer.default as unknown as Record<string, unknown>).MultiSelect);
    MultiSelect = EnquirerClass as typeof MultiSelect;
  } catch {
    console.error(chalk.red('Failed to load enquirer. Please ensure it is installed: npm install enquirer'));
    process.exit(1);
  }

  const choices = entries.map(entry => ({
    name: entry.relativePath,
    value: entry.relativePath,
    hint: chalk.dim(`${entry.tokens} tokens`),
  }));

  let selectedPaths: string[];

  try {
    const prompt = new MultiSelect({
      name: 'files',
      message: 'Select files to include in context map:',
      limit: 25,
      choices,
      // Pre-select all files (user deselects to prune)
      initial: choices.map(c => c.name),
      // footer() uses regular function for `this` binding (research pitfall 6).
      // Fallback: compute sum from selected after submission if `this.selected` fails.
      footer() {
        try {
          // enquirer's MultiSelect exposes `this.selected` as the selected choices array
          const self = this as unknown as { selected?: Array<{ name: string }> };
          const selected = self.selected ?? [];
          const total = selected.reduce((sum: number, choice: { name: string }) => {
            return sum + (tokensByPath.get(choice.name) ?? 0);
          }, 0);
          const color = total >= DEFAULT_BUDGET ? chalk.yellow : chalk.green;
          return color(`  Running total: ${total.toLocaleString()} tokens`);
        } catch {
          // Silent fallback — show nothing in footer if state isn't accessible
          return '';
        }
      },
    });

    selectedPaths = await prompt.run();
  } catch (err) {
    // User cancelled (Ctrl+C)
    if (err instanceof Error && err.message.includes('cancelled')) {
      console.log(chalk.dim('\nCancelled.'));
    } else if (err !== '') {
      // enquirer throws empty string on ESC
      console.log(chalk.dim('\nCancelled.'));
    }
    return;
  }

  // Compute token total for selected files
  const totalTokens = selectedPaths.reduce((sum, p) => sum + (tokensByPath.get(p) ?? 0), 0);

  // Show budget status for selection
  console.log('');
  if (totalTokens > hardLimit) {
    console.log(
      chalk.red(`HARD LIMIT EXCEEDED: ${totalTokens.toLocaleString()} tokens selected (limit: ${hardLimit.toLocaleString()}).`)
    );
    console.log(chalk.red('Please deselect more files before proceeding.'));
    return;
  } else if (totalTokens > DEFAULT_BUDGET) {
    console.log(chalk.yellow(`WARNING: ${totalTokens.toLocaleString()} tokens selected (soft limit: ${DEFAULT_BUDGET.toLocaleString()}).`));
  } else {
    console.log(chalk.green(`Selected: ${totalTokens.toLocaleString()} tokens`));
  }

  // Filter entries to selected set and render map text
  const selectedSet = new Set(selectedPaths);
  const selectedEntries = entries.filter(e => selectedSet.has(e.relativePath));

  // Print summary table for selected files
  console.log('');
  printSummaryTable(selectedEntries, selectedEntries.length);

  // Render the text map for selected entries (bypass budget limit for explicit selection)
  const mapLines: string[] = [];
  for (const entry of selectedEntries) {
    mapLines.push(entry.relativePath);
    if (entry.symbols.length > 0) {
      for (const sym of entry.symbols) {
        mapLines.push(`  ${sym.kind} ${sym.name}`);
      }
    } else {
      mapLines.push('  (structural only)');
    }
    mapLines.push('');
  }

  if (mapLines.length > 0) {
    console.log('\n' + chalk.bold('Context Map (selected files):'));
    console.log(mapLines.join('\n').trimEnd());
  }
}

// ---------------------------------------------------------------------------
// Command registration
// ---------------------------------------------------------------------------

export function registerMap(projectCmd: Command): void {
  projectCmd
    .command('map')
    .description('Scan and display a compressed representation of the codebase')
    .option('--sync', 'Force a full re-sync even if cache is fresh')
    .option('--budget <tokens>', 'Set the token budget for map output (default: 50000)', '50000')
    .option('-i, --interactive', 'Launch the interactive planner UI for file selection')
    .option('--json', 'Output the map as JSON (for programmatic use)')
    .option('--summary', 'Show aggregate statistics (total files, total tokens, last sync) without the full map')
    .action(async (options: {
      sync?: boolean;
      budget: string;
      interactive?: boolean;
      json?: boolean;
      summary?: boolean;
    }) => {
      const dbPath = findDbPath();
      if (!dbPath) {
        console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
        process.exit(1);
      }

      const sm = new StateManager(dbPath);
      sm.initialize();
      const engine = new MapperEngine(sm, process.cwd());

      // Parse budget option — defaults to DEFAULT_BUDGET (50k) when not supplied or invalid
      const parsedBudget = parseInt(options.budget, 10);
      const budget = isNaN(parsedBudget) ? DEFAULT_BUDGET : parsedBudget;
      const hardLimit = Math.ceil(budget * 1.5);

      try {
        // --json mode: no sync output noise, just JSON
        if (options.json) {
          await engine.sync();
          const entries = engine.getEntries();
          console.log(JSON.stringify(entries, null, 2));
          return;
        }

        // --interactive / -i mode
        if (options.interactive) {
          console.log(chalk.dim('Scanning repository...'));
          const stats = await engine.sync();
          console.log(
            chalk.dim(
              `Scanned ${stats.scanned} files, updated ${stats.updated}, removed ${stats.removed}`
            )
          );
          await runInteractivePlanner(engine, hardLimit);
          return;
        }

        // All other modes: always sync first
        console.log(chalk.dim('Scanning repository...'));
        const stats = await engine.sync();
        console.log(
          chalk.dim(
            `Scanned ${stats.scanned} files, updated ${stats.updated}, removed ${stats.removed}`
          )
        );

        // --sync mode: exit after reporting sync stats (no budget/map/table output)
        if (options.sync) {
          return;
        }

        // --summary mode: aggregate statistics only (no per-file table, no text map)
        if (options.summary) {
          const entries = engine.getEntries();
          printAggregateSummary(entries, engine, budget);
          return;
        }

        // Default mode: budget status + text map + summary table
        const totalTokens = engine.getTotalTokens();
        printBudgetStatus(totalTokens, budget);

        if (totalTokens > hardLimit) {
          console.log(
            chalk.red('\nHard limit exceeded. Map output suppressed.')
          );
          console.log(chalk.yellow('Run: sn project map -i  to interactively prune your context'));
          return;
        }

        const mapText = engine.getMap(budget);
        if (mapText) {
          console.log('\n' + chalk.bold('Repository Map:'));
          console.log(mapText);
        } else {
          console.log(chalk.dim('\n(No files in map)'));
        }

        // Summary table: top 20 by connectivity
        const entries = engine.getEntries();
        printSummaryTable(entries);
      } finally {
        sm.close();
      }
    });
}
