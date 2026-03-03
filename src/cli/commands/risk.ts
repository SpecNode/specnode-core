// src/cli/commands/risk.ts — sn risk CLI command for pre-phase risk assessment

import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { RiskCollector } from '../../core/risk/RiskCollector.js';
import { RiskScorer } from '../../core/risk/RiskScorer.js';
import { RiskRenderer } from '../../core/risk/RiskRenderer.js';
import { RoadmapParser } from '../../core/explorer/RoadmapParser.js';
import { StateManager } from '../../core/StateManager.js';

export default function risk(program: Command): void {
  program
    .command('risk [phase]')
    .description('Pre-phase risk assessment — compute risk score and generate RISK-ASSESSMENT.md')
    .option('--all', 'Rank all unstarted phases by risk score')
    .option('--json', 'Output as JSON')
    .action(async (phase: string | undefined, opts: { all?: boolean; json?: boolean }) => {
      await handleRisk(phase, opts);
    });
}

export async function handleRisk(
  phase: string | undefined,
  opts: { all?: boolean; json?: boolean },
): Promise<void> {
  // Guard: require phase or --all
  if (!phase && !opts.all) {
    console.log('Usage: sn risk <phase-number> or sn risk --all');
    return;
  }

  // Guard: ROADMAP.md must exist
  const roadmapPath = join(process.cwd(), '.planning/ROADMAP.md');
  if (!existsSync(roadmapPath)) {
    console.error(chalk.red("ROADMAP.md not found. Run 'sn project new' first."));
    process.exit(1);
  }

  if (opts.all) {
    // --all mode: rank all unstarted phases
    const result = RoadmapParser.parseFile(roadmapPath);
    const unstartedPhases = result.phases.filter(p => !p.completed);

    const collector = new RiskCollector(process.cwd());
    const assessments: import('../../core/risk/types.js').RiskAssessment[] = [];

    for (const phase of unstartedPhases) {
      try {
        const { inputs } = collector.collect(phase.number);
        const assessment = RiskScorer.compute(inputs);
        assessments.push(assessment);
      } catch (err) {
        console.error(
          chalk.dim(`Warning: skipped phase ${phase.number}: ${err instanceof Error ? err.message : String(err)}`),
        );
      }
    }

    // Output
    if (opts.json) {
      console.log(RiskRenderer.renderAllJson(assessments));
    } else {
      console.log(RiskRenderer.renderAllTerminal(assessments));
    }

    // [H:C4-3] Persist each assessment to DB (non-fatal)
    try {
      const dbPath = join(process.cwd(), '.specnode', 'state.db');
      if (existsSync(dbPath)) {
        const sm = new StateManager(dbPath);
        sm.initialize();
        for (const a of assessments) {
          sm.saveRiskAssessment({
            phase_number: a.phaseNumber,
            phase_slug: a.phaseSlug,
            composite_score: a.compositeScore,
            composite_rating: a.compositeRating,
            dimensions_json: JSON.stringify(a.dimensions),
            gate_status: a.gateStatus,
            mitigations_json: JSON.stringify(a.mitigations),
            assessed_at: a.assessedAt,
          });
        }
        sm.close();
      }
    } catch (err) {
      console.error(
        chalk.dim(`Warning: failed to persist risk assessment: ${err instanceof Error ? err.message : String(err)}`),
      );
    }
  } else {
    // Single phase mode
    const phaseNumber = parseFloat(phase!);
    if (isNaN(phaseNumber)) {
      console.error(chalk.red(`Invalid phase number: ${phase}`));
      process.exit(1);
    }

    const collector = new RiskCollector(process.cwd());

    let inputs: import('../../core/risk/types.js').RiskInputs;
    let warnings: string[];
    try {
      const result = collector.collect(phaseNumber);
      inputs = result.inputs;
      warnings = result.warnings;
    } catch (err) {
      console.error(chalk.red(`Risk collection failed: ${err instanceof Error ? err.message : String(err)}`));
      process.exit(1);
      return; // TypeScript flow
    }

    const assessment = RiskScorer.compute(inputs);

    // [H:C4-4] Generate RISK-ASSESSMENT.md
    const phasesDir = join(process.cwd(), '.planning', 'phases');
    if (existsSync(phasesDir)) {
      const dirs = readdirSync(phasesDir).filter(d => d.startsWith(`${phaseNumber}-`));
      if (dirs.length > 0) {
        const phaseDir = join(phasesDir, dirs[0]);
        writeFileSync(join(phaseDir, 'RISK-ASSESSMENT.md'), RiskRenderer.generateArtifact(assessment));
      } else {
        console.log(chalk.dim(`Phase directory not found for phase ${phaseNumber}`));
      }
    }

    // Output
    if (opts.json) {
      console.log(RiskRenderer.renderJson(assessment));
    } else {
      console.log(RiskRenderer.renderTerminal(assessment));
    }

    // Persist to DB (non-fatal)
    try {
      const dbPath = join(process.cwd(), '.specnode', 'state.db');
      if (existsSync(dbPath)) {
        const sm = new StateManager(dbPath);
        sm.initialize();
        sm.saveRiskAssessment({
          phase_number: assessment.phaseNumber,
          phase_slug: assessment.phaseSlug,
          composite_score: assessment.compositeScore,
          composite_rating: assessment.compositeRating,
          dimensions_json: JSON.stringify(assessment.dimensions),
          gate_status: assessment.gateStatus,
          mitigations_json: JSON.stringify(assessment.mitigations),
          assessed_at: assessment.assessedAt,
        });
        sm.close();
      }
    } catch (err) {
      console.error(
        chalk.dim(`Warning: failed to persist risk assessment: ${err instanceof Error ? err.message : String(err)}`),
      );
    }

    // Print warnings
    for (const w of warnings) {
      console.log(chalk.dim(`  Risk warning: ${w}`));
    }
  }
}
