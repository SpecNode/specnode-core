// src/cli/commands/next.ts — sn next CLI command for priority scoring

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { join } from 'path';
import { existsSync } from 'fs';
import { PriorityScorer } from '../../core/scoring/PriorityScorer.js';
import { TodoFileReader } from '../../core/scoring/TodoFileReader.js';
import { RoadmapParser } from '../../core/explorer/RoadmapParser.js';
import type { RoadmapParseResult } from '../../core/explorer/RoadmapParser.js';
import { StateManager } from '../../core/StateManager.js';
import type { PhaseScoringInput } from '../../core/scoring/types.js';

export default function next(program: Command): void {
  program
    .command('next')
    .description('Show ranked priority queue of todos and unstarted phases')
    .option('--all', 'Show all items (default shows top 10)')
    .option('--explain <feature>', 'Show detailed score breakdown for a feature number')
    .option('--json', 'Output as JSON')
    .action(async (opts: { all?: boolean; explain?: string; json?: boolean }) => {
      await runNext(opts);
    });
}

export async function runNext(opts: { all?: boolean; explain?: string; json?: boolean }): Promise<void> {
  // 1. Resolve paths
  const todosDir = join(process.cwd(), '.planning/todos/pending');
  const doneDir = join(process.cwd(), '.planning/todos/done');
  const roadmapPath = join(process.cwd(), '.planning/ROADMAP.md');
  const configPath = join(process.cwd(), 'specnode.config.json');
  const dbDir = join(process.cwd(), '.specnode');

  // 2. Parse roadmap (degraded mode if missing)
  let roadmapResult: RoadmapParseResult = { phases: [], warnings: [] };
  if (existsSync(roadmapPath)) {
    roadmapResult = RoadmapParser.parseFile(roadmapPath);
  } else {
    console.error(
      chalk.yellow('Warning: ROADMAP.md not found — phase ranking disabled. Scoring todos only.'),
    );
  }

  // 3. Load config
  const config = TodoFileReader.loadConfig(configPath);

  // 4. Read inputs
  const todoReader = new TodoFileReader(todosDir, doneDir);
  const todos = todoReader.readPendingTodos();
  const graduatedFeatures = todoReader.getGraduatedFeatureNumbers();

  // Build phase scoring inputs
  const completedPhaseNumbers = new Set(
    roadmapResult.phases.filter((p) => p.completed).map((p) => p.number),
  );
  const phaseInputs: PhaseScoringInput[] = roadmapResult.phases
    .filter((p) => !p.completed)
    .map((p) => ({
      phaseNumber: p.number,
      name: p.name,
      slug: p.featureSlug,
      goal: p.goal,
      dependsOn: p.dependsOn,
      allDependenciesMet: p.dependsOn.every((d) => completedPhaseNumbers.has(d)),
      successCriteriaCount: p.successCriteria.length,
      featureNumber: p.featureNumber,
      milestone: p.milestone,
      downstreamCount: roadmapResult.phases.filter((other) =>
        other.dependsOn.includes(p.number),
      ).length,
    }));

  // Enrich todos with dependency data from roadmap phases
  const featureToPhase = new Map<number, number[]>();
  for (const phase of roadmapResult.phases) {
    if (phase.featureNumber) {
      const existing = featureToPhase.get(phase.featureNumber) || [];
      existing.push(phase.number);
      featureToPhase.set(phase.featureNumber, existing);
    }
  }
  for (const todo of todos) {
    const phaseNums = featureToPhase.get(todo.featureNumber) || [];
    if (phaseNums.length > 0) {
      const phase = roadmapResult.phases.find((p) => p.featureNumber === todo.featureNumber);
      if (phase) {
        todo.hasDependencies = phase.dependsOn.length > 0;
        todo.dependencyPhaseNumbers = phase.dependsOn;
        todo.allDependenciesMet = phase.dependsOn.every((d) => completedPhaseNumbers.has(d));
      }
    }
  }

  // Check for empty inputs
  if (todos.length === 0 && phaseInputs.length === 0) {
    console.log(chalk.gray('No pending todos or unstarted phases found. Nothing to rank.'));
    return;
  }

  // 5. Score
  const scorer = new PriorityScorer(config);
  const results = scorer.scoreAll(todos, phaseInputs, completedPhaseNumbers, graduatedFeatures);

  // 6. Persist scores
  try {
    const dbPath = join(dbDir, 'state.db');
    const sm = new StateManager(dbPath);
    sm.initialize();
    const scoredAt = Date.now();
    sm.savePriorityScores(
      results.map((r) => ({
        featureNumber: r.featureNumber,
        itemType: r.type,
        compositeScore: r.compositeScore,
        impactScore: r.dimensions.find((d) => d.dimension === 'impact')?.rawScore ?? 0,
        effortScore: r.dimensions.find((d) => d.dimension === 'effort')?.rawScore ?? 0,
        readinessScore: r.dimensions.find((d) => d.dimension === 'readiness')?.rawScore ?? 0,
        riskScore: r.dimensions.find((d) => d.dimension === 'risk')?.rawScore ?? 0,
        recommendation: r.recommendation,
        scoringInputs: JSON.stringify(r.dimensions.flatMap((d) => d.factors)),
        scoredAt,
      })),
    );
    sm.close();
  } catch (e) {
    console.error(
      chalk.yellow(`Warning: Could not persist scores: ${(e as Error).message}`),
    );
  }

  // 7. Handle --explain mode
  if (opts.explain) {
    const featureNum = parseInt(opts.explain, 10);
    if (isNaN(featureNum)) {
      console.error(chalk.red('--explain requires a feature number'));
      process.exitCode = 1;
      return;
    }
    const item = results.find((r) => r.featureNumber === featureNum);
    if (!item) {
      console.error(
        chalk.red(`Feature #${featureNum} not found in pending todos or unstarted phases.`),
      );
      process.exitCode = 1;
      return;
    }
    console.log(scorer.explainItem(item));
    return;
  }

  // 8. Handle --json mode
  if (opts.json) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }

  // 9. Default terminal output
  const displayItems = opts.all ? results : results.slice(0, 10);

  const table = new Table({
    head: ['#', 'Score', 'Type', 'Feature', 'Title', 'Top Factor'],
    colWidths: [4, 7, 7, 9, 40, 22],
    style: { head: ['cyan'] },
  });

  displayItems.forEach((item, idx) => {
    table.push([
      String(idx + 1),
      String(Math.round(item.compositeScore)),
      item.type,
      `#${item.featureNumber}`,
      item.title.length > 38 ? item.title.slice(0, 35) + '...' : item.title,
      item.dimensions.find((d) => d.dimension === item.topDimension)?.factors[0]?.name || '-',
    ]);
  });

  console.log(table.toString());

  if (results.length > 0) {
    const top = results[0];
    const nextCmd =
      top.type === 'phase'
        ? `sn phase discuss ${top.featureNumber}`
        : `sn todo assess ${top.featureNumber}`;
    console.log(
      `\n${chalk.bold('Next:')} ${chalk.cyan(nextCmd)} (${top.title} — Score: ${Math.round(top.compositeScore)}/100)`,
    );
  }

  console.log(
    chalk.gray(
      `Showing ${displayItems.length} of ${results.length} items. Use --all for full list, --explain <#> for details.`,
    ),
  );
}
