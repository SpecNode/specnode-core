/**
 * sn todo — Todo lifecycle management.
 *
 * Subcommands:
 *   sn todo check                          — List all todos and their status
 *   sn todo add <description>              — Capture a raw idea/brief
 *   sn todo assess <id> [--force --reason]  — INVEST quality gate + feasibility check
 *   sn todo edit <id>                       — Refine/adjust a todo based on assessment
 *   sn todo research <id>                   — Research feasibility and impact before planning
 *   sn todo delete <id>                     — Remove a todo
 *   sn todo plan <id>                       — Graduate a todo into a phase (exits todo domain)
 *
 * Lifecycle:
 *   add → assess → edit (optional) → research (optional) → plan → PHASE DOMAIN
 *
 * Once `sn todo plan` runs, the todo graduates to a phase.
 * From that point, `sn plan` / `sn run` / `sn status` take over.
 */

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import path from 'path';
import { StateManager } from '../../core/StateManager.js';
import { LLMRouter } from '../../core/connectivity/LLMRouter.js';
import { AssessmentEngine, INVEST_WEIGHTS, type AssessmentResult, type TaskDefinition } from '../../core/execution/AssessmentEngine.js';

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

interface ParsedArtifact {
  path?: string;
  contains?: string;
}

interface ParsedPlanData {
  truths: string[];
  artifacts: ParsedArtifact[];
  filesModified: string[];
  phaseGoal?: string;
}

interface AssessmentRecord {
  planId: string;
  result: AssessmentResult;
  statusLabel: 'pass' | 'blocked' | 'audit_required' | 'overridden';
  reportPath: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function findDbPath(): string | null {
  const dbPath = path.join(process.cwd(), '.specnode', 'state.db');
  return existsSync(dbPath) ? dbPath : null;
}

export function resolvePhaseDir(phase: string): string {
  const phasesRoot = path.join(process.cwd(), '.planning', 'phases');
  const phaseDir = readdirSync(phasesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .find((name) => new RegExp(`^${phase}-`).test(name));

  if (!phaseDir) {
    throw new Error(`Phase directory not found for phase ${phase}.`);
  }
  return path.join(phasesRoot, phaseDir);
}

function parseInlineList(rawValue: string): string[] {
  const match = rawValue.match(/\[(.*)\]/);
  if (!match) {
    return [];
  }
  return match[1]
    .split(',')
    .map((entry) => entry.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

function parseObjective(markdown: string): string | undefined {
  const match = markdown.match(/<objective>\s*([\s\S]*?)\s*<\/objective>/i);
  if (!match) {
    return undefined;
  }
  return match[1].replace(/\s+/g, ' ').trim();
}

export function parsePlanMarkdown(markdown: string): ParsedPlanData {
  const frontmatterMatch = markdown.match(/^---\s*[\r\n]+([\s\S]*?)[\r\n]+---/);
  if (!frontmatterMatch) {
    throw new Error('Plan file missing YAML frontmatter.');
  }
  const frontmatter = frontmatterMatch[1];
  const lines = frontmatter.split(/\r?\n/);

  const truths: string[] = [];
  const artifacts: ParsedArtifact[] = [];
  let filesModified: string[] = [];

  let mode: '' | 'truths' | 'artifacts' = '';
  let currentArtifact: ParsedArtifact | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (line.startsWith('files_modified:')) {
      filesModified = parseInlineList(line);
      mode = '';
      continue;
    }

    if (line === 'truths:') {
      mode = 'truths';
      continue;
    }

    if (line === 'artifacts:') {
      mode = 'artifacts';
      continue;
    }

    if (mode === 'truths' && line.startsWith('- ')) {
      truths.push(line.slice(2).trim().replace(/^['"]|['"]$/g, ''));
      continue;
    }

    if (mode === 'artifacts') {
      if (line.startsWith('- path:')) {
        if (currentArtifact) {
          artifacts.push(currentArtifact);
        }
        currentArtifact = { path: line.replace('- path:', '').trim().replace(/^['"]|['"]$/g, '') };
        continue;
      }
      if (line.startsWith('path:')) {
        if (!currentArtifact) {
          currentArtifact = {};
        }
        currentArtifact.path = line.replace('path:', '').trim().replace(/^['"]|['"]$/g, '');
        continue;
      }
      if (line.startsWith('contains:')) {
        if (!currentArtifact) {
          currentArtifact = {};
        }
        currentArtifact.contains = line.replace('contains:', '').trim().replace(/^['"]|['"]$/g, '');
        continue;
      }
    }
  }

  if (currentArtifact) {
    artifacts.push(currentArtifact);
  }

  return {
    truths,
    artifacts,
    filesModified,
    phaseGoal: parseObjective(markdown),
  };
}

export function buildTaskDefinition(parsed: ParsedPlanData): TaskDefinition {
  const artifactPaths = parsed.artifacts
    .map((artifact) => artifact.path)
    .filter((value): value is string => Boolean(value));
  const artifactContains = parsed.artifacts
    .map((artifact) => artifact.contains)
    .filter((value): value is string => Boolean(value));

  return {
    abstract: parsed.truths.join(' '),
    command: artifactPaths.join(', '),
    expectedOutput: artifactContains.join('; '),
    files: parsed.filesModified,
    phaseGoal: parsed.phaseGoal,
  };
}

function formatReportTimestamp(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}-${min}-${ss}`;
}

function statusText(status: AssessmentRecord['statusLabel']): string {
  if (status === 'overridden') return 'OVERRIDDEN';
  if (status === 'audit_required') return 'AUDIT_REQUIRED';
  if (status === 'blocked') return 'BLOCKED';
  return 'PASS';
}

function statusColor(status: AssessmentRecord['statusLabel']): string {
  if (status === 'overridden') return chalk.cyan('OVERRIDDEN');
  if (status === 'audit_required') return chalk.yellow('AUDIT_REQUIRED');
  if (status === 'blocked') return chalk.red('BLOCKED');
  return chalk.green('PASS');
}

export function formatAssessmentReport(
  phase: string,
  planId: string,
  result: AssessmentResult,
  status: AssessmentRecord['statusLabel'],
  date: Date,
): string {
  const rows: Array<[string, number, number, number]> = [
    ['Independent', result.investScores.independent, INVEST_WEIGHTS.independent, (result.investScores.independent / 10) * INVEST_WEIGHTS.independent],
    ['Negotiable', result.investScores.negotiable, INVEST_WEIGHTS.negotiable, (result.investScores.negotiable / 10) * INVEST_WEIGHTS.negotiable],
    ['Valuable', result.investScores.valuable, INVEST_WEIGHTS.valuable, (result.investScores.valuable / 10) * INVEST_WEIGHTS.valuable],
    ['Estimable', result.investScores.estimable, INVEST_WEIGHTS.estimable, (result.investScores.estimable / 10) * INVEST_WEIGHTS.estimable],
    ['Small', result.investScores.small, INVEST_WEIGHTS.small, (result.investScores.small / 10) * INVEST_WEIGHTS.small],
    ['Testable', result.investScores.testable, INVEST_WEIGHTS.testable, (result.investScores.testable / 10) * INVEST_WEIGHTS.testable],
  ];

  const dateLine = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
  const staticFailures = result.staticCheckFailures.length > 0
    ? result.staticCheckFailures.map((failure) => `- ${failure}`).join('\n')
    : '- None';
  const divergence = result.investScores.divergence_detected
    ? `detected — ${result.investScores.divergence_reason ?? 'no reason provided'}`
    : 'none — no mismatch detected';
  const suggestions = result.investScores.suggestions.length > 0
    ? result.investScores.suggestions.map((suggestion, index) => `${index + 1}. ${suggestion}`).join('\n')
    : '1. None';

  return [
    `# Assessment Report — Phase ${phase}, Plan ${planId}`,
    `**Date:** ${dateLine}`,
    `**Overall Score:** ${result.score.toFixed(2)} / 1.00 [${statusText(status)}]`,
    '',
    '## INVEST Scores',
    '| Criterion    | Score | Weight | Weighted |',
    '|-------------|-------|--------|----------|',
    ...rows.map(([criterion, score, weight, weighted]) =>
      `| ${criterion} | ${score.toFixed(2)} | ${weight.toFixed(2)} | ${weighted.toFixed(2)} |`
    ),
    '',
    '## Technical Debt',
    `- Complexity: ${result.debtMetrics.complexityScore === null ? 'null' : result.debtMetrics.complexityScore.toFixed(2)} (avg branching nodes)`,
    `- Churn (30d): ${result.debtMetrics.churnCount === null ? 'null' : result.debtMetrics.churnCount} commits`,
    `- Test Coverage: ${(result.debtMetrics.testCoverage * 100).toFixed(0)}% (heuristic)`,
    `- Debt Ratio: ${result.debtMetrics.debtRatio.toFixed(2)}`,
    '',
    '## Static Check Failures',
    staticFailures,
    '',
    '## Divergence',
    divergence,
    '',
    '## Suggestions',
    suggestions,
    '',
  ].join('\n');
}

async function promptOverrideReason(): Promise<string> {
  const enquirer = await import('enquirer');
  const response = await enquirer.default.prompt({
    type: 'input',
    name: 'reason',
    message: 'Override reason:',
  } as Parameters<typeof enquirer.default.prompt>[0]);
  const reason = (response as { reason?: string }).reason?.trim() ?? '';
  return reason;
}

function parsePlanId(planPath: string): string {
  const base = path.basename(planPath);
  const match = base.match(/^\d{2}-(\d{2})-PLAN\.md$/);
  if (match) {
    return match[1];
  }
  return base;
}

function writeAssessmentReport(
  phase: string,
  planId: string,
  result: AssessmentResult,
  status: AssessmentRecord['statusLabel']
): string {
  const date = new Date();
  const reportContent = formatAssessmentReport(phase, planId, result, status, date);
  const reportsDir = path.join(process.cwd(), '.planning', 'assessments');
  mkdirSync(reportsDir, { recursive: true });
  const filename = `ASSESSMENT-REPORT-${formatReportTimestamp(date)}-${phase}-${planId}.md`;
  const reportPath = path.join(reportsDir, filename);
  writeFileSync(reportPath, reportContent, 'utf-8');
  return reportPath;
}

function printTable(records: AssessmentRecord[]): void {
  const table = new Table({
    head: ['Plan', 'Score', 'I', 'N', 'V', 'E', 'S', 'T', 'Debt', 'Status'],
  });

  for (const record of records) {
    const { result } = record;
    table.push([
      record.planId,
      result.score.toFixed(2),
      result.investScores.independent.toFixed(1),
      result.investScores.negotiable.toFixed(1),
      result.investScores.valuable.toFixed(1),
      result.investScores.estimable.toFixed(1),
      result.investScores.small.toFixed(1),
      result.investScores.testable.toFixed(1),
      result.debtMetrics.debtRatio.toFixed(2),
      statusColor(record.statusLabel),
    ]);
  }

  console.log(table.toString());
}

// ---------------------------------------------------------------------------
// Subcommand: assess
// ---------------------------------------------------------------------------

function registerAssess(todoCmd: Command): void {
  todoCmd
    .command('assess')
    .description('INVEST quality gate — score todo feasibility, detect conflicts, check expectations')
    .argument('<phase>', 'Phase number to assess')
    .argument('[plan]', 'Specific plan ID (omit for all plans in phase)')
    .option('--force', 'Override a blocked assessment')
    .option('--reason <reason>', 'Reason for force override')
    .action(async (phase: string, plan: string | undefined, options: { force?: boolean; reason?: string }) => {
      if (!/^\d+$/.test(phase)) {
        throw new Error('Phase argument must be numeric, e.g. "14".');
      }

      const phaseDir = resolvePhaseDir(phase);
      const allPlans = readdirSync(phaseDir)
        .filter((name) => /^\d{2}-\d{2}-PLAN\.md$/.test(name))
        .sort();
      if (allPlans.length === 0) {
        throw new Error(`No PLAN files found in ${phaseDir}`);
      }

      const targetPlans = plan
        ? allPlans.filter((name) => name.includes(`-${String(plan).padStart(2, '0')}-PLAN.md`))
        : allPlans;

      if (targetPlans.length === 0) {
        throw new Error(`No matching plan files found for plan ${plan}.`);
      }

      const dbPath = findDbPath();
      if (!dbPath) {
        throw new Error('No SpecNode project found. Run "sn project init" first.');
      }

      const stateManager = new StateManager(dbPath);
      stateManager.initialize();
      const llmRouter = new LLMRouter();
      const assessmentEngine = new AssessmentEngine(stateManager, llmRouter, process.cwd());
      const records: AssessmentRecord[] = [];

      try {
        for (const planName of targetPlans) {
          const planPath = path.join(phaseDir, planName);
          const planId = parsePlanId(planPath);
          const markdown = readFileSync(planPath, 'utf-8');
          const taskDef = buildTaskDefinition(parsePlanMarkdown(markdown));
          const result = await assessmentEngine.assessTask(taskDef);

          let statusLabel: AssessmentRecord['statusLabel'] = result.status;
          if (result.status === 'blocked' && options.force) {
            let reason = options.reason?.trim();
            if (!reason) {
              reason = await promptOverrideReason();
            }
            if (!reason) {
              throw new Error(`Override for plan ${planId} requires a reason.`);
            }

            stateManager.updateAssessmentStatus(result.hash, 'overridden', reason);
            stateManager.logAction(
              'info',
              `Assessment override for phase ${phase} plan ${planId}`,
              undefined,
              { hash: result.hash, phase, plan: planId, reason },
            );
            console.log(`Assessment for ${planId} overridden. Reason: ${reason}`);
            statusLabel = 'overridden';
          }

          const reportPath = writeAssessmentReport(phase, planId, result, statusLabel);
          records.push({ planId, result, statusLabel, reportPath });
        }
      } finally {
        stateManager.close();
      }

      printTable(records);
      for (const record of records) {
        console.log(chalk.dim(`report: ${record.reportPath}`));
      }
    });
}

// ---------------------------------------------------------------------------
// Stub subcommands (future implementation)
// ---------------------------------------------------------------------------

function registerAdd(todoCmd: Command): void {
  todoCmd
    .command('add')
    .description('Capture a raw idea or brief as a todo')
    .argument('<description>', 'Short description of the todo')
    .action((_description: string) => {
      console.log(chalk.yellow('sn todo add — not yet implemented. Coming in a future phase.'));
    });
}

function registerCheck(todoCmd: Command): void {
  todoCmd
    .command('check')
    .description('List all todos and their status')
    .action(() => {
      console.log(chalk.yellow('sn todo check — not yet implemented. Coming in a future phase.'));
    });
}

function registerEdit(todoCmd: Command): void {
  todoCmd
    .command('edit')
    .description('Refine or adjust a todo based on assessment feedback')
    .argument('<id>', 'Todo ID to edit')
    .action((_id: string) => {
      console.log(chalk.yellow('sn todo edit — not yet implemented. Coming in a future phase.'));
    });
}

function registerResearch(todoCmd: Command): void {
  todoCmd
    .command('research')
    .description('Research feasibility and impact of a todo before planning')
    .argument('<id>', 'Todo ID to research')
    .action((_id: string) => {
      console.log(chalk.yellow('sn todo research — not yet implemented. Coming in a future phase.'));
    });
}

function registerRemove(todoCmd: Command): void {
  todoCmd
    .command('remove')
    .description('Remove a todo from the backlog')
    .argument('<id>', 'Todo ID to remove')
    .action((_id: string) => {
      console.log(chalk.yellow('sn todo remove — not yet implemented. Coming in a future phase.'));
    });
}

function registerPlan(todoCmd: Command): void {
  todoCmd
    .command('plan')
    .description('Graduate a todo into a phase — exits todo domain, enters phase domain')
    .argument('<id>', 'Todo ID to graduate')
    .action((_id: string) => {
      console.log(chalk.yellow('sn todo plan — not yet implemented. Coming in a future phase.'));
    });
}

// ---------------------------------------------------------------------------
// Command registration
// ---------------------------------------------------------------------------

export default function todo(program: Command): void {
  const todoCmd = program
    .command('todo')
    .description('Todo lifecycle — add, assess, edit, research, remove, check, plan');

  registerCheck(todoCmd);
  registerAdd(todoCmd);
  registerAssess(todoCmd);
  registerEdit(todoCmd);
  registerResearch(todoCmd);
  registerRemove(todoCmd);
  registerPlan(todoCmd);
}
