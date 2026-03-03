/**
 * sn query — State Query API for agent self-service queries.
 *
 * Subcommands:
 *   sn query phases              — List all phases with status, milestone, and completion date
 *   sn query lessons             — List lessons with optional filters
 *   sn query files --phase N     — List files created/modified by a specific phase
 *   sn query archive             — Query the phase archive index
 *
 * Phase 36 — INFRA-06: State Query API
 */

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { join } from 'path';
import { existsSync } from 'fs';
import { StateManager } from '../../core/StateManager.js';

function getStateManager(): StateManager | null {
  const dbPath = join(process.cwd(), '.specnode', 'state.db');
  if (!existsSync(dbPath)) {
    console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
    return null;
  }
  const sm = new StateManager(dbPath);
  sm.initialize();
  return sm;
}

export default function query(program: Command): void {
  const queryCmd = program
    .command('query')
    .description('Query StateManager data for agent self-service');

  // --- sn query phases ---
  queryCmd
    .command('phases')
    .description('List all phases with status, milestone, and completion date')
    .option('--json', 'Output as JSON')
    .option('--milestone <milestone>', 'Filter by milestone (e.g., v2.3)')
    .action((options: { json?: boolean; milestone?: string }) => {
      const sm = getStateManager();
      if (!sm) return;

      try {
        const modes = sm.getAllCurrentModes();
        const modeMap = new Map(modes.map(m => [m.phase_number, m]));
        const archive = sm.getPhaseArchive(options.milestone);

        // Merge lifecycle data with archive data
        const phases: Array<{
          phase: number;
          slug: string;
          milestone: string;
          mode: string;
          shipped_date: string | null;
          test_count: number;
          files_changed: number;
          verification_status: string;
        }> = [];

        for (const entry of archive) {
          const lifecycle = modeMap.get(entry.phase_number);
          phases.push({
            phase: entry.phase_number,
            slug: entry.slug,
            milestone: entry.milestone,
            mode: lifecycle?.mode ?? 'RETROSPECTED',
            shipped_date: entry.shipped_date,
            test_count: entry.test_count,
            files_changed: entry.files_changed,
            verification_status: entry.verification_status,
          });
        }

        // Add phases from lifecycle that aren't in archive
        for (const [phaseNum, lifecycle] of modeMap) {
          if (!phases.find(p => p.phase === phaseNum)) {
            phases.push({
              phase: phaseNum,
              slug: '',
              milestone: options.milestone ?? 'current',
              mode: lifecycle.mode,
              shipped_date: lifecycle.mode === 'RETROSPECTED' ? lifecycle.transitioned_at : null,
              test_count: 0,
              files_changed: 0,
              verification_status: 'unknown',
            });
          }
        }

        phases.sort((a, b) => a.phase - b.phase);

        if (options.json) {
          console.log(JSON.stringify(phases, null, 2));
          return;
        }

        if (phases.length === 0) {
          console.log(chalk.yellow('No phase data found. Run `sn query archive --reindex` to populate.'));
          return;
        }

        const table = new Table({
          head: ['Phase', 'Slug', 'Milestone', 'Mode', 'Shipped', 'Tests', 'Files'],
          colWidths: [8, 25, 10, 16, 24, 8, 8],
        });

        for (const p of phases) {
          table.push([
            String(p.phase),
            p.slug.length > 23 ? p.slug.substring(0, 20) + '...' : p.slug,
            p.milestone,
            p.mode === 'RETROSPECTED' ? chalk.green(p.mode) : chalk.yellow(p.mode),
            p.shipped_date ?? chalk.gray('--'),
            String(p.test_count),
            String(p.files_changed),
          ]);
        }

        console.log(chalk.bold('\nPhase Query Results'));
        console.log(table.toString());
        console.log('');
      } finally {
        sm.close();
      }
    });

  // --- sn query lessons ---
  queryCmd
    .command('lessons')
    .description('List lessons with optional filters')
    .option('--json', 'Output as JSON')
    .option('--phase <phase>', 'Filter by phase number')
    .option('--category <category>', 'Filter by category (process, technical, estimation)')
    .option('--severity <severity>', 'Filter by severity (critical, important, minor)')
    .action((options: { json?: boolean; phase?: string; category?: string; severity?: string }) => {
      const sm = getStateManager();
      if (!sm) return;

      try {
        const filters: { phase?: number; category?: string; severity?: string } = {};
        if (options.phase) filters.phase = parseInt(options.phase, 10);
        if (options.category) filters.category = options.category;
        if (options.severity) filters.severity = options.severity;

        const lessons = sm.getLessonsFiltered(filters);

        if (options.json) {
          console.log(JSON.stringify(lessons, null, 2));
          return;
        }

        if (lessons.length === 0) {
          console.log(chalk.yellow('No lessons found matching filters.'));
          return;
        }

        const table = new Table({
          head: ['Phase', 'Category', 'Severity', 'Title'],
          colWidths: [8, 14, 12, 60],
        });

        for (const l of lessons) {
          const sevColor = l.severity === 'critical' ? chalk.red : l.severity === 'important' ? chalk.yellow : chalk.gray;
          table.push([
            String(l.phase_number),
            l.category,
            sevColor(l.severity),
            l.title.length > 58 ? l.title.substring(0, 55) + '...' : l.title,
          ]);
        }

        console.log(chalk.bold(`\nLessons (${lessons.length} found)`));
        console.log(table.toString());
        console.log('');
      } finally {
        sm.close();
      }
    });

  // --- sn query files ---
  queryCmd
    .command('files')
    .description('List files created/modified by a specific phase')
    .requiredOption('--phase <phase>', 'Phase number')
    .option('--json', 'Output as JSON')
    .action((options: { phase: string; json?: boolean }) => {
      const sm = getStateManager();
      if (!sm) return;

      try {
        const phaseNumber = parseInt(options.phase, 10);
        if (isNaN(phaseNumber)) {
          console.error(chalk.red('Invalid phase number.'));
          return;
        }

        // Get files from phase_archive summary_json
        const archiveEntry = sm.getPhaseArchiveEntry(phaseNumber);

        // Also try to find files from wave_summaries
        const waveSummaries = sm.getWaveSummaries(`phase-${phaseNumber}`);
        const waveFiles: string[] = [];
        for (const ws of waveSummaries) {
          if (ws.files_changed) {
            try {
              const files = JSON.parse(ws.files_changed) as string[];
              waveFiles.push(...files);
            } catch { /* ignore */ }
          }
        }

        // Deduplicate
        const allFiles = [...new Set(waveFiles)].sort();

        const result = {
          phase: phaseNumber,
          slug: archiveEntry?.slug ?? 'unknown',
          milestone: archiveEntry?.milestone ?? 'unknown',
          files_count: archiveEntry?.files_changed ?? allFiles.length,
          files: allFiles,
        };

        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
          return;
        }

        console.log(chalk.bold(`\nFiles for Phase ${phaseNumber} (${result.slug})`));
        console.log(chalk.gray(`Milestone: ${result.milestone} | Total: ${result.files_count} files`));

        if (allFiles.length > 0) {
          console.log('');
          for (const f of allFiles) {
            console.log(`  ${f}`);
          }
        } else {
          console.log(chalk.yellow('\nNo detailed file list available. Run `sn query archive --reindex` to populate archive data.'));
        }
        console.log('');
      } finally {
        sm.close();
      }
    });

  // --- sn query archive ---
  queryCmd
    .command('archive')
    .description('Query the phase archive index')
    .option('--json', 'Output as JSON')
    .option('--milestone <milestone>', 'Filter by milestone')
    .option('--reindex', 'Re-index all archived milestones')
    .action(async (options: { json?: boolean; milestone?: string; reindex?: boolean }) => {
      const sm = getStateManager();
      if (!sm) return;

      try {
        if (options.reindex) {
          const { indexAllArchives } = await import('../../core/archive/ArchiveIndexer.js');
          const result = indexAllArchives(sm, process.cwd());
          console.log(chalk.green(
            `Indexed ${result.total_indexed} phases across ${result.milestones_processed} milestones.`
          ));
          if (result.errors.length > 0) {
            console.log(chalk.yellow(`Warnings: ${result.errors.length}`));
            for (const err of result.errors) {
              console.log(chalk.gray(`  ${err}`));
            }
          }
          console.log('');
        }

        const archive = sm.getPhaseArchive(options.milestone);

        if (options.json) {
          console.log(JSON.stringify(archive, null, 2));
          return;
        }

        if (archive.length === 0) {
          console.log(chalk.yellow('No archive data found. Run `sn query archive --reindex` to populate.'));
          return;
        }

        const table = new Table({
          head: ['Phase', 'Slug', 'Milestone', 'Shipped', 'Tests', 'Files', 'Verdict', 'BOM'],
          colWidths: [8, 22, 10, 24, 8, 8, 22, 7],
        });

        for (const entry of archive) {
          const verdictColor = entry.verification_status.includes('PASS') ? chalk.green :
            entry.verification_status === 'unknown' ? chalk.gray : chalk.yellow;
          table.push([
            String(entry.phase_number),
            entry.slug.length > 20 ? entry.slug.substring(0, 17) + '...' : entry.slug,
            entry.milestone,
            entry.shipped_date ?? chalk.gray('--'),
            String(entry.test_count),
            String(entry.files_changed),
            verdictColor(entry.verification_status.length > 20 ? entry.verification_status.substring(0, 17) + '...' : entry.verification_status),
            `${entry.bom_compliance}%`,
          ]);
        }

        console.log(chalk.bold('\nPhase Archive'));
        console.log(table.toString());
        console.log(chalk.gray(`${archive.length} phases indexed`));
        console.log('');
      } finally {
        sm.close();
      }
    });
}
