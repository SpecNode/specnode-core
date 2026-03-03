/**
 * sn roadmap — Roadmap management.
 *
 * Subcommands:
 *   sn roadmap add        — Add a phase to the end of the current milestone
 *   sn roadmap insert     — Insert an urgent phase between existing phases
 *   sn roadmap remove     — Remove a future phase and renumber
 *   sn roadmap view       — View the current roadmap
 *   sn roadmap reorder    — Reorder phases in the roadmap
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export default function roadmap(program: Command): void {
  const roadmapCmd = program
    .command('roadmap')
    .description('Roadmap management — add, insert, remove, view, reorder');

  roadmapCmd
    .command('add')
    .description('Add a phase to the end of the current milestone')
    .action(() => {
      console.log(chalk.yellow('sn roadmap add — not yet implemented. Coming in a future phase.'));
    });

  roadmapCmd
    .command('insert')
    .description('Insert an urgent phase between existing phases')
    .action(() => {
      console.log(chalk.yellow('sn roadmap insert — not yet implemented. Coming in a future phase.'));
    });

  roadmapCmd
    .command('remove')
    .argument('<phase>', 'Phase number to remove')
    .description('Remove a future phase and renumber')
    .action(() => {
      console.log(chalk.yellow('sn roadmap remove — not yet implemented. Coming in a future phase.'));
    });

  roadmapCmd
    .command('view')
    .description('View the current roadmap')
    .action(() => {
      console.log(chalk.yellow('sn roadmap view — not yet implemented. Coming in a future phase.'));
    });

  roadmapCmd
    .command('reorder')
    .description('Reorder phases in the roadmap')
    .action(() => {
      console.log(chalk.yellow('sn roadmap reorder — not yet implemented. Coming in a future phase.'));
    });

  roadmapCmd
    .command('migrate')
    .description('Normalize dependency fields in ROADMAP.md to structured format')
    .option('--dry-run', 'Show changes without writing to file')
    .option('--path <path>', 'Path to ROADMAP.md', '.planning/ROADMAP.md')
    .action(async (options: { dryRun?: boolean; path: string }) => {
      const filePath = resolve(options.path);

      let content: string;
      try {
        content = readFileSync(filePath, 'utf-8');
      } catch {
        console.log(chalk.red(`ROADMAP.md not found at ${filePath}`));
        return;
      }

      const result = normalizeDependencyLines(content);

      if (result.changes.length === 0) {
        console.log(chalk.green(`Checked ${result.phasesProcessed} phases — all dependencies already in structured format.`));
        return;
      }

      for (const change of result.changes) {
        if (change.before === '(missing)') {
          console.log(chalk.yellow(`  Line ${change.line}: (inserted) -> "${change.after}"`));
        } else {
          console.log(chalk.yellow(`  Line ${change.line}: "${change.before.trim()}" -> "${change.after.trim()}"`));
        }
      }

      console.log('');
      console.log(`${result.phasesChanged} phases migrated, ${result.phasesProcessed - result.phasesChanged} unchanged`);

      if (options.dryRun) {
        console.log(chalk.blue('\n--dry-run: No files modified.'));
        return;
      }

      // Write back
      writeFileSync(filePath, result.content, 'utf-8');
      console.log(chalk.green(`\nFile updated: ${filePath}`));

      // Post-migration validation with specific error reporting
      try {
        const { DependencyGraph } = await import('../../core/graph/DependencyGraph.js');
        DependencyGraph.fromRoadmap(filePath);
        console.log(chalk.green('Post-migration graph validation passed.'));
      } catch (err: any) {
        console.log(chalk.yellow(`Post-migration graph validation failed: ${err.message}`));
        console.log(chalk.yellow(`  File was written to ${filePath} but the dependency structure has issues.`));
        console.log(chalk.yellow(`  Run 'sn roadmap migrate --dry-run' to preview the normalized state.`));
      }
    });
}

/**
 * Normalize dependency fields in ROADMAP.md content to structured format.
 * Exported for direct testing — the migrate subcommand calls this internally.
 */
export function normalizeDependencyLines(content: string): {
  content: string;
  changes: { line: number; before: string; after: string }[];
  phasesProcessed: number;
  phasesChanged: number;
} {
  const lines = content.split('\n');
  const changes: { line: number; before: string; after: string }[] = [];
  let phasesProcessed = 0;
  let phasesChanged = 0;

  // Track whether we're inside a phase detail section
  let inPhaseSection = false;
  let currentPhaseNumber: string | null = null;
  let hasDepField = false;
  let goalLineIndex = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Detect phase detail section headers
    const phaseMatch = line.match(/^### Phase (\d+(?:\.\d+)?): /);
    if (phaseMatch) {
      // If we were in a previous phase section that had no dep field, insert one
      if (inPhaseSection && !hasDepField && goalLineIndex >= 0) {
        const insertLine = `**Depends on:** None`;
        lines.splice(goalLineIndex + 1, 0, insertLine);
        changes.push({
          line: goalLineIndex + 2,
          before: '(missing)',
          after: insertLine,
        });
        phasesChanged++;
        // Adjust loop counter since we inserted a line
        i++;
      }

      inPhaseSection = true;
      currentPhaseNumber = phaseMatch[1];
      hasDepField = false;
      goalLineIndex = -1;
      phasesProcessed++;
      continue;
    }

    // Track goal line for potential dep field insertion
    // Handle both **Goal**: and **Goal:** formats
    if (inPhaseSection && /^\s*\*\*Goal\*?\*?:/.test(line)) {
      goalLineIndex = i;
    }

    // Exit phase section on next heading or separator
    if (inPhaseSection && (line.startsWith('## ') || line.startsWith('---'))) {
      // Handle missing dep field for last phase section before heading
      if (!hasDepField && goalLineIndex >= 0) {
        const insertLine = `**Depends on:** None`;
        lines.splice(goalLineIndex + 1, 0, insertLine);
        changes.push({
          line: goalLineIndex + 2,
          before: '(missing)',
          after: insertLine,
        });
        phasesChanged++;
        i++;
      }
      inPhaseSection = false;
      currentPhaseNumber = null;
    }

    // Detect and normalize dependency lines
    const depMatch = line.match(/^(\s*)\*\*Depends on\*?\*?:\*{0,2}\s*(.*)/);
    if (depMatch && inPhaseSection) {
      hasDepField = true;
      const indent = depMatch[1];
      const value = depMatch[2].trim();

      // Determine the normalized value
      let normalized: string;

      if (!value || /^none$/i.test(value)) {
        normalized = `${indent}**Depends on:** None`;
      } else if (/^v\d+\.\d+\s/i.test(value)) {
        // Baseline reference like "v2.2 shipped" -> None
        normalized = `${indent}**Depends on:** None`;
      } else {
        // Extract all phase numbers (handle both "Phase N" and bare "N")
        const nums: number[] = [];
        const numMatches = value.matchAll(/(?:Phase\s+)?(\d+(?:\.\d+)?)/gi);
        for (const m of numMatches) {
          nums.push(parseFloat(m[1]));
        }

        if (nums.length > 0) {
          // Remove duplicates and sort
          const unique = [...new Set(nums)].sort((a, b) => a - b);
          normalized = `${indent}**Depends on:** ${unique.join(', ')}`;
        } else {
          // Could not parse — leave as-is
          continue;
        }
      }

      if (normalized !== lines[i]) {
        changes.push({
          line: i + 1,
          before: lines[i],
          after: normalized,
        });
        lines[i] = normalized;
        phasesChanged++;
      }
    }
  }

  // Handle last phase section if it has no dep field
  if (inPhaseSection && !hasDepField && goalLineIndex >= 0) {
    const insertLine = `**Depends on:** None`;
    lines.splice(goalLineIndex + 1, 0, insertLine);
    changes.push({
      line: goalLineIndex + 2,
      before: '(missing)',
      after: insertLine,
    });
    phasesChanged++;
  }

  return {
    content: lines.join('\n'),
    changes,
    phasesProcessed,
    phasesChanged,
  };
}
