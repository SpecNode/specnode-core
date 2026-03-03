/**
 * sn status — Phase lifecycle status dashboard.
 *
 * Shows lifecycle mode for all phases with color-coded state,
 * next-step guidance, and optional JSON/skipped/backfill views.
 */

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { join } from 'path';
import { existsSync, readFileSync } from 'fs';
import { StateManager } from '../../core/StateManager.js';
import { LifecycleManager } from '../../core/lifecycle/LifecycleManager.js';
import { RoadmapParser } from '../../core/explorer/RoadmapParser.js';
import { ModuleRegistry } from '../../core/extensions/ModuleRegistry.js';
import {
  LIFECYCLE_MODES,
  MODE_DISPLAY_NAMES,
  MODE_NEXT_STEPS,
  type LifecycleMode,
} from '../../core/lifecycle/types.js';

export default function status(program: Command): void {
  program
    .command('status')
    .description('Show phase lifecycle state for all phases')
    .option('--json', 'Output machine-readable JSON to stdout')
    .option('--skipped', 'Show all force-bypass records')
    .option('--backfill', 'Retroactive backfill from existing artifacts')
    .option('--set-mode <spec>', 'Manual mode correction: "<phase> <mode> <reason>"')
    .action(async (options: {
      json?: boolean;
      skipped?: boolean;
      backfill?: boolean;
      setMode?: string;
    }) => {
      const dbPath = join(process.cwd(), '.specnode', 'state.db');
      if (!existsSync(dbPath)) {
        console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
        process.exit(1);
      }

      const sm = new StateManager(dbPath);
      sm.initialize();
      const lm = new LifecycleManager(sm);

      try {
        // --- --set-mode handler ---
        if (options.setMode) {
          const parts = options.setMode.split(' ');
          if (parts.length < 3) {
            console.error(chalk.red('Usage: sn status --set-mode "<phase> <mode> <reason>"'));
            console.error(chalk.gray('Example: sn status --set-mode "5 VERIFIED manually verified in v1.0"'));
            sm.close();
            process.exit(1);
          }
          const phaseNum = parseInt(parts[0], 10);
          const mode = parts[1].toUpperCase() as LifecycleMode;
          const reason = parts.slice(2).join(' ');

          if (isNaN(phaseNum)) {
            console.error(chalk.red(`Invalid phase number: ${parts[0]}`));
            sm.close();
            process.exit(1);
          }
          if (!LIFECYCLE_MODES.includes(mode)) {
            console.error(chalk.red(`Invalid mode: ${parts[1]}. Valid modes: ${LIFECYCLE_MODES.join(', ')}`));
            sm.close();
            process.exit(1);
          }

          sm.upsertLifecycleTransition({
            phase_number: phaseNum,
            mode,
            triggered_by: `manual-set: ${reason}`,
          });
          console.log(chalk.green(`Phase ${phaseNum} set to ${mode}. Reason: ${reason}`));
          sm.close();
          return;
        }

        // --- --backfill handler (delegates to Plan 03's backfill function) ---
        if (options.backfill) {
          // Import backfill function dynamically (created in Plan 03)
          try {
            const { runBackfill } = await import('../../core/lifecycle/backfill.js');
            const result = await runBackfill(sm, process.cwd());
            console.log(chalk.green(`Backfill complete: ${result.phasesProcessed} phases processed, ${result.transitionsCreated} transitions recorded.`));
          } catch {
            console.error(chalk.red('Backfill module not available. This feature is added in Plan 03.'));
          }
          sm.close();
          return;
        }

        // --- --skipped handler ---
        if (options.skipped) {
          const skipped = lm.getSkippedModes();
          if (skipped.length === 0) {
            console.log(chalk.green('No force-bypass records found. All gates followed.'));
            sm.close();
            return;
          }

          const table = new Table({
            head: ['Phase', 'Skipped Mode', 'Command', 'Reason', 'Date'],
            colWidths: [8, 18, 20, 30, 22],
          });

          for (const record of skipped) {
            table.push([
              String(record.phase_number),
              record.skipped_mode,
              record.command,
              record.reason.length > 28 ? record.reason.substring(0, 25) + '...' : record.reason,
              record.skipped_at,
            ]);
          }

          console.log(chalk.bold('\nForce-Bypass Log'));
          console.log(table.toString());
          console.log('');
          sm.close();
          return;
        }

        // --- Default: show lifecycle status ---
        // Parse roadmap for phase metadata
        const roadmapPath = join(process.cwd(), '.planning', 'ROADMAP.md');
        let roadmapPhases: Array<{ number: number; name: string; completed: boolean; milestone: string }> = [];

        if (existsSync(roadmapPath)) {
          try {
            const parsed = RoadmapParser.parseFile(roadmapPath);
            roadmapPhases = parsed.phases.map(p => ({
              number: p.number,
              name: p.name,
              completed: p.completed,
              milestone: p.milestone || 'v2.2',
            }));
          } catch {
            // Fallback: use lifecycle data only
          }
        }

        // Get all current modes
        const currentModes = lm.getAllCurrentModes();
        const modeMap = new Map(currentModes.map(m => [m.phase_number, m.mode as LifecycleMode]));

        // Merge roadmap phases with lifecycle data
        const allPhases = new Map<number, { name: string; mode: LifecycleMode | null; completed: boolean }>();

        for (const rp of roadmapPhases) {
          allPhases.set(rp.number, {
            name: rp.name,
            mode: modeMap.get(rp.number) ?? null,
            completed: rp.completed,
          });
        }

        // Add any phases from lifecycle that aren't in roadmap
        for (const [phaseNum, mode] of modeMap) {
          if (!allPhases.has(phaseNum)) {
            allPhases.set(phaseNum, {
              name: `Phase ${phaseNum}`,
              mode,
              completed: mode === 'RETROSPECTED',
            });
          }
        }

        // --- JSON output ---
        if (options.json) {
          // Parse STATE.md frontmatter for milestone info
          const statePath = join(process.cwd(), '.planning', 'STATE.md');
          let milestone = 'unknown';
          let milestoneStatus = 'unknown';
          let lastActivity = '';
          if (existsSync(statePath)) {
            const stateContent = readFileSync(statePath, 'utf-8');
            const fmMatch = stateContent.match(/^---\n([\s\S]*?)\n---/);
            if (fmMatch) {
              const fm = fmMatch[1];
              const mMatch = fm.match(/milestone:\s*(.+)/);
              if (mMatch) milestone = mMatch[1].trim().replace(/^["']|["']$/g, '');
              const sMatch = fm.match(/status:\s*"?([^"\n]+)"?/);
              if (sMatch) milestoneStatus = sMatch[1].trim();
              const uMatch = fm.match(/last_updated:\s*"?([^"\n]+)"?/);
              if (uMatch) lastActivity = uMatch[1].trim();
            }
          }

          const phasesArray = Array.from(allPhases.entries())
            .sort(([a], [b]) => a - b)
            .map(([num, data]) => ({
              phase: num,
              name: data.name,
              mode: data.mode,
              completed: data.completed,
              nextStep: data.mode ? MODE_NEXT_STEPS[data.mode].replace('{N}', String(num)) : 'Run `sn phase plan ' + num + '` to start',
            }));

          const completedCount = phasesArray.filter(p => p.completed).length;

          // Get lesson and test counts from DB
          const lessonCount = (sm.getDb().prepare('SELECT COUNT(*) as c FROM phase_lessons').get() as { c: number }).c;
          const bugCount = (sm.getDb().prepare("SELECT COUNT(*) as c FROM bugs WHERE status = 'open'").get() as { c: number }).c;

          const jsonOutput = {
            version: 2,
            milestone,
            milestone_status: milestoneStatus,
            last_activity: lastActivity,
            phases_total: phasesArray.length,
            phases_completed: completedCount,
            lessons_total: lessonCount,
            open_bugs: bugCount,
            skipped_count: lm.getSkippedModes().length,
            phases: phasesArray,
            loadedModules: ModuleRegistry.getInstance().getModules().map(m => ({
              name: m.name,
              displayName: m.displayName,
              tier: m.tier,
              version: m.version,
              status: m.status,
              ...(m.error ? { error: m.error } : {}),
            })),
          };
          console.log(JSON.stringify(jsonOutput, null, 2));
          sm.close();
          return;
        }

        // --- Terminal table output ---
        if (allPhases.size === 0) {
          console.log(chalk.yellow('No phase lifecycle data found. Run `sn status --backfill` to populate from existing artifacts.'));
          sm.close();
          return;
        }

        const table = new Table({
          head: ['Phase', 'Name', 'Mode', 'Progress', 'Next Step'],
          colWidths: [8, 28, 16, 42, 38],
        });

        const sortedPhases = Array.from(allPhases.entries()).sort(([a], [b]) => a - b);

        for (const [phaseNum, data] of sortedPhases) {
          const mode = data.mode;
          const modeIndex = mode ? LIFECYCLE_MODES.indexOf(mode) : -1;

          // Color-coded mode display
          let modeDisplay: string;
          if (!mode) {
            modeDisplay = chalk.gray('--');
          } else if (mode === 'RETROSPECTED') {
            modeDisplay = chalk.green(MODE_DISPLAY_NAMES[mode]);
          } else {
            modeDisplay = chalk.yellow(MODE_DISPLAY_NAMES[mode]);
          }

          // Progress bar: filled blocks for completed modes, empty for remaining
          const progressBar = LIFECYCLE_MODES.map((m, i) => {
            if (i <= modeIndex) return chalk.green('\u2588');
            return chalk.gray('\u2591');
          }).join('');
          const progressText = `${progressBar} ${mode ? `${modeIndex + 1}/${LIFECYCLE_MODES.length}` : '0/7'}`;

          // Next step guidance
          const nextStep = mode
            ? MODE_NEXT_STEPS[mode].replace('{N}', String(phaseNum))
            : `Run \`sn phase plan ${phaseNum}\` to start`;

          table.push([
            String(phaseNum),
            data.name.length > 26 ? data.name.substring(0, 23) + '...' : data.name,
            modeDisplay,
            progressText,
            nextStep.length > 36 ? nextStep.substring(0, 33) + '...' : nextStep,
          ]);
        }

        console.log(chalk.bold('\nPhase Lifecycle Status'));
        console.log(table.toString());

        const skippedCount = lm.getSkippedModes().length;
        if (skippedCount > 0) {
          console.log(chalk.yellow(`${skippedCount} force-bypass record(s). Run \`sn status --skipped\` to view.`));
        }
        console.log('');
      } finally {
        sm.close();
      }
    });
}
