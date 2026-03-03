/**
 * sn phase — Phase lifecycle management.
 *
 * Subcommands:
 *   sn phase plan <phase>         — Generate an interactive DAG plan
 *   sn phase execute [--phase]    — Execute the locked DAG plan
 *   sn phase discuss <phase>      — Adaptive questioning before planning
 *   sn phase assumptions <phase>  — Surface assumptions about a phase approach
 *   sn phase research <phase>     — Research how to implement a phase
 *   sn phase assess <phase>       — Red-team audit a phase's plans
 *   sn phase freeze <phase>       — Freeze a plan into a deterministic spec
 *   sn phase verify <phase>       — Validate built features through UAT
 *   sn phase transition <phase>  — Mark phase SHIPPED and advance to next
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { registerPlan } from './phase/plan.js';
import { registerExecute } from './phase/execute.js';

export default function phase(program: Command): void {
  const phaseCmd = program
    .command('phase')
    .description('Phase lifecycle — plan, execute, verify');

  registerPlan(phaseCmd);
  registerExecute(phaseCmd);

  // Stubs
  phaseCmd
    .command('discuss')
    .argument('<phase>', 'Phase number')
    .description('Adaptive questioning before planning')
    .action(() => {
      console.log(chalk.yellow('sn phase discuss — not yet implemented. Coming in a future phase.'));
    });

  phaseCmd
    .command('assumptions')
    .argument('<phase>', 'Phase number')
    .description('Surface assumptions about a phase approach')
    .action(() => {
      console.log(chalk.yellow('sn phase assumptions — not yet implemented. Coming in a future phase.'));
    });

  phaseCmd
    .command('research')
    .argument('<phase>', 'Phase number')
    .description('Research how to implement a phase')
    .action(() => {
      console.log(chalk.yellow('sn phase research — not yet implemented. Coming in a future phase.'));
    });

  phaseCmd
    .command('assess')
    .argument('<phase>', 'Phase number')
    .description('Red-team audit a phase\'s plans')
    .action(() => {
      console.log(chalk.yellow('sn phase assess — not yet implemented. Coming in a future phase.'));
    });

  phaseCmd
    .command('freeze')
    .argument('<phase>', 'Phase number')
    .description('Freeze a plan into a deterministic spec')
    .action(() => {
      console.log(chalk.yellow('sn phase freeze — not yet implemented. Coming in a future phase.'));
    });

  phaseCmd
    .command('verify')
    .argument('<phase>', 'Phase number')
    .description('Validate built features through UAT')
    .action(() => {
      console.log(chalk.yellow('sn phase verify — not yet implemented. Coming in a future phase.'));
    });

  phaseCmd
    .command('transition')
    .argument('<phase>', 'Phase number')
    .description('Mark phase SHIPPED and advance to next')
    .action(async (phaseArg: string) => {
      const phaseNumber = parseInt(phaseArg, 10);
      if (isNaN(phaseNumber)) {
        console.log(chalk.red('Error: Phase number must be a valid integer.'));
        return;
      }

      const { existsSync, readdirSync, readFileSync } = await import('fs');
      const { join } = await import('path');

      // Locate phase directory
      const phasesDir = join(process.cwd(), '.planning', 'phases');
      let phaseDir: string | null = null;
      let slug = 'unknown';

      if (existsSync(phasesDir)) {
        const dirs = readdirSync(phasesDir, { withFileTypes: true })
          .filter(d => d.isDirectory() && d.name.startsWith(`${phaseNumber}-`));
        if (dirs.length > 0) {
          phaseDir = join(phasesDir, dirs[0].name);
          slug = dirs[0].name.replace(`${phaseNumber}-`, '');
        }
      }

      // Check archive directories
      if (!phaseDir) {
        const archiveDir = join(process.cwd(), '.planning', 'archive');
        if (existsSync(archiveDir)) {
          const milestones = readdirSync(archiveDir, { withFileTypes: true })
            .filter(d => d.isDirectory());
          for (const ms of milestones) {
            const msDir = join(archiveDir, ms.name);
            const dirs = readdirSync(msDir, { withFileTypes: true })
              .filter(d => d.isDirectory() && d.name.startsWith(`${phaseNumber}-`));
            if (dirs.length > 0) {
              phaseDir = join(msDir, dirs[0].name);
              slug = dirs[0].name.replace(`${phaseNumber}-`, '');
              break;
            }
          }
        }
      }

      if (!phaseDir) {
        console.log(chalk.red(`Error: Phase ${phaseNumber} directory not found.`));
        return;
      }

      // Generate lessons
      console.log(chalk.cyan(`Generating lessons for Phase ${phaseNumber}...`));
      try {
        const dbPath = join(process.cwd(), '.specnode', 'state.db');
        if (!existsSync(dbPath)) {
          console.log(chalk.yellow('No database found — skipping lesson generation.'));
          return;
        }

        const { StateManager } = await import('../../core/StateManager.js');
        const { LLMRouter } = await import('../../core/connectivity/LLMRouter.js');
        const { LessonExtractor } = await import('../../core/learning/LessonExtractor.js');

        const sm = new StateManager(dbPath);
        sm.initialize();
        const llmRouter = new LLMRouter();
        const extractor = new LessonExtractor(sm, llmRouter);

        const result = await extractor.generateLessons(phaseNumber, phaseDir, slug);
        console.log(chalk.green(`Done. ${result.lessons.length} lessons extracted from Phase ${phaseNumber}.`));
        console.log(chalk.gray(`LESSONS.md written to: ${result.lessonsFilePath}`));

        // Record estimation calibration (predicted vs actual)
        try {
          const planFiles = readdirSync(phaseDir).filter(f => /^\d+-\d+-PLAN\.md$/.test(f));
          const summaryPath = join(phaseDir, `${phaseNumber}-SUMMARY.md`);
          const summaryContent = existsSync(summaryPath) ? readFileSync(summaryPath, 'utf-8') : '';

          // Predicted: unique files from plan frontmatter
          const predictedFiles = new Set<string>();
          for (const pf of planFiles) {
            const content = readFileSync(join(phaseDir, pf), 'utf-8');
            const fmMatch = content.match(/files_modified:\s*\n((?:\s+-\s+.+\n)*)/);
            if (fmMatch) {
              fmMatch[1].split('\n').filter(l => l.trim().startsWith('-')).forEach(l => predictedFiles.add(l.trim().replace(/^-\s*/, '')));
            }
          }

          // Actual: total from summary
          const totalMatch = summaryContent.match(/\*\*Total\*\*\s*\|\s*\*\*(\d+)\s*files?\*\*/i);
          const actualFiles = totalMatch ? parseInt(totalMatch[1], 10) : 0;

          await extractor.recordCalibration(
            phaseNumber,
            slug,
            { plans: planFiles.length, files: predictedFiles.size, budget: 0, duration: 0 },
            { plans: planFiles.length, files: actualFiles || predictedFiles.size, budget: 0, duration: 0 }
          );
          console.log(chalk.gray(`Calibration recorded: ${planFiles.length} plans, ${predictedFiles.size} predicted / ${actualFiles || predictedFiles.size} actual files.`));
        } catch {
          // Calibration recording is advisory — non-blocking
        }
      } catch (err) {
        // Lesson generation is advisory — warn but don't block
        console.log(chalk.yellow(
          `Warning: Lesson generation failed — ${err instanceof Error ? err.message : String(err)}`
        ));
        console.log(chalk.yellow('Phase transition continues. You can retry with `sn phase transition` later.'));
      }

      // Record lifecycle transition to RETROSPECTED (Phase 24)
      try {
        const { StateManager: SM } = await import('../../core/StateManager.js');
        const { LifecycleManager } = await import('../../core/lifecycle/LifecycleManager.js');
        const lcDbPath = join(process.cwd(), '.specnode', 'state.db');
        const lcSm = new SM(lcDbPath);
        lcSm.initialize();
        const lifecycleManager = new LifecycleManager(lcSm);
        const transitionResult = lifecycleManager.recordTransition(
          phaseNumber,
          'RETROSPECTED',
          'sn-phase-transition',
          { slug, lessonsGenerated: true }
        );
        if (transitionResult.success) {
          console.log(chalk.green(`Lifecycle: Phase ${phaseNumber} marked as RETROSPECTED.`));
        } else {
          console.log(chalk.yellow(`Lifecycle: ${transitionResult.message}`));
        }
        lcSm.close();
      } catch (err) {
        // Lifecycle recording is advisory — warn but don't block
        console.log(chalk.yellow(
          `Warning: Lifecycle transition recording failed — ${err instanceof Error ? err.message : String(err)}`
        ));
      }

      // Auto-memory extraction (Phase 36 — INFRA-07)
      try {
        const summaryPath = join(phaseDir!, `${phaseNumber}-SUMMARY.md`);
        if (existsSync(summaryPath)) {
          const { extractPhaseMemory } = await import('../../core/archive/AutoMemory.js');
          const memoryDir = join(process.cwd(), '.planning', 'memory');
          if (existsSync(memoryDir)) {
            const summaryText = readFileSync(summaryPath, 'utf-8');
            const memResult = extractPhaseMemory(memoryDir, phaseNumber, slug, summaryText);
            if (memResult.decisions_extracted > 0 || memResult.lessons_extracted > 0) {
              console.log(chalk.gray(
                `Auto-memory: ${memResult.decisions_extracted} decisions, ${memResult.lessons_extracted} lessons extracted.`
              ));
            }
          }
        }
      } catch {
        // Auto-memory is advisory — non-blocking
      }

      console.log(chalk.green(`\nPhase ${phaseNumber} (${slug}) transition complete.`));
    });
}
