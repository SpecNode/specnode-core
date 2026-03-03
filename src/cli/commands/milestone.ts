/**
 * sn milestone — Milestone lifecycle management.
 *
 * Subcommands:
 *   sn milestone new       — Start a new milestone cycle
 *   sn milestone audit     — Audit milestone completion against original intent
 *   sn milestone gaps      — Plan phases to close gaps identified by audit
 *   sn milestone complete  — Archive completed milestone and prepare for next
 *   sn milestone cleanup   — Archive accumulated phase directories
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { computeMilestoneWaves, assignPhaseModels } from './milestone/yolo.js';
import { formatWaveResult } from './wave.js';

export default function milestone(program: Command): void {
  const milestoneCmd = program
    .command('milestone')
    .description('Milestone lifecycle — new, audit, gaps, complete, cleanup');

  milestoneCmd
    .command('new')
    .description('Start a new milestone cycle')
    .option('--yolo', 'Skip all prompts — auto-generate and auto-approve')
    .action((options: { yolo?: boolean }) => {
      if (options.yolo) {
        console.log(chalk.cyan('sn milestone new --yolo — autonomous milestone creation.'));
        console.log(chalk.gray('Run via: /sn:milestone-new --yolo'));
      } else {
        console.log(chalk.yellow('sn milestone new — not yet implemented. Coming in a future phase.'));
        console.log(chalk.gray('Run via: /sn:milestone-new'));
      }
    });

  milestoneCmd
    .command('audit')
    .description('Audit milestone completion against original intent')
    .action(() => {
      console.log(chalk.yellow('sn milestone audit — not yet implemented. Coming in a future phase.'));
    });

  milestoneCmd
    .command('gaps')
    .description('Plan phases to close gaps identified by audit')
    .action(() => {
      console.log(chalk.yellow('sn milestone gaps — not yet implemented. Coming in a future phase.'));
    });

  milestoneCmd
    .command('complete')
    .description('Archive completed milestone and prepare for next version')
    .action(() => {
      console.log(chalk.yellow('sn milestone complete — not yet implemented. Coming in a future phase.'));
    });

  milestoneCmd
    .command('cleanup')
    .description('Archive accumulated phase directories from completed milestones')
    .action(() => {
      console.log(chalk.yellow('sn milestone cleanup — not yet implemented. Coming in a future phase.'));
    });

  milestoneCmd
    .command('yolo')
    .description('Execute all unshipped phases in dependency order with parallel waves')
    .option('--dry-run', 'Display wave plan and model dispatch without executing')
    .option('--auto-approve', 'Skip human checkpoints between waves')
    .option('--model <model>', 'Override model for all phases')
    .option('--from-wave <number>', 'Resume from a specific wave number', parseInt)
    .option('--roadmap <path>', 'Path to ROADMAP.md', '.planning/ROADMAP.md')
    .action(async (options: {
      dryRun?: boolean;
      autoApprove?: boolean;
      model?: string;
      fromWave?: number;
      roadmap: string;
    }) => {
      const roadmapPath = resolve(process.cwd(), options.roadmap);
      if (!existsSync(roadmapPath)) {
        console.log(chalk.red(`ROADMAP.md not found at ${roadmapPath}`));
        return;
      }

      // [H:C3-6] Validate --from-wave bounds
      if (options.fromWave !== undefined && isNaN(options.fromWave)) {
        console.log(chalk.red('--from-wave must be a valid number.'));
        return;
      }

      try {
        const result = computeMilestoneWaves(roadmapPath);
        if (result.totalPhases === 0) {
          console.log(chalk.green('All phases are shipped! Nothing to execute.'));
          return;
        }

        // [H:C3-5] Validate --from-wave is within bounds
        if (options.fromWave !== undefined && options.fromWave >= result.totalWaves) {
          console.log(chalk.red(`--from-wave=${options.fromWave} is out of bounds. Only ${result.totalWaves} waves exist (0-${result.totalWaves - 1}).`));
          return;
        }

        // Display wave plan
        console.log(formatWaveResult(result));
        console.log('');

        // Display model dispatch table
        const allPhases = result.waves.flatMap(w => w.phases.map(p => ({ number: p.number, name: p.name })));
        const assignments = assignPhaseModels(allPhases, options.model);
        console.log(chalk.bold('Model Dispatch:'));
        for (const a of assignments) {
          console.log(`  Phase ${a.phaseNumber}: ${a.phaseName} → ${a.model} (${a.suitability})`);
        }
        console.log('');

        if (options.dryRun) {
          console.log(chalk.dim('Dry run complete. Run without --dry-run to execute.'));
          return;
        }

        // Non-dry-run: delegate to workflow (LLM orchestration)
        console.log(chalk.cyan('sn milestone yolo — Milestone YOLO Orchestrator active.'));
        console.log(chalk.gray('Orchestration is handled by the yolo-milestone workflow.'));
        console.log(chalk.gray(`Run via: /sn:milestone-yolo${options.autoApprove ? ' --auto-approve' : ''}${options.model ? ` --model ${options.model}` : ''}${options.fromWave !== undefined ? ` --from-wave=${options.fromWave}` : ''}`));
      } catch (error: any) {
        console.log(chalk.red(error.message));
      }
    });
}
