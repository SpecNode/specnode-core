/**
 * sn plan — Requirement-to-DAG planning command.
 *
 * Discovery flow (hybrid):
 *   1. Auto-discovers requirements from .planning/REQUIREMENTS.md (parse by ID).
 *   2. Prompts user via enquirer to select a requirement OR enter freeform text.
 *   3. Supports piped input: echo "Add login form" | sn plan
 *
 * Generation flow:
 *   1. Invokes PlanEngine.generate(requirement, phaseId).
 *   2. Displays ADR proposals — user confirms/rejects each.
 *   3. Displays constraint violations — user overrides or revises.
 *   4. Displays the plan tree (box-drawing chars, color-coded by node_type).
 *   5. Interactive review loop: lock, skip, toggle type, edit command.
 *   6. Manual command fallback for nodes with empty command fields.
 *
 * Tree format:
 *   Wave 1: [node-01, node-02]  Wave 2: [node-03]
 *   ├─ [test] node-01: Write tests  (npm test)
 *   ├─ [test] node-02: Write more tests  (jest)
 *   └─ [impl] node-03: Implement feature  (tsc --noEmit)
 */

import { Command } from 'commander';
import React from 'react';
import chalk from 'chalk';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { join } from 'path';
import { globbySync } from 'globby';
import { StateManager } from '../../../core/StateManager.js';
import { MapperEngine } from '../../../core/mapper/MapperEngine.js';
import { MemoryManager } from '../../../core/memory/MemoryManager.js';
import { PlanEngine } from '../../../core/planner/PlanEngine.js';
import { ADREngine } from '../../../core/memory/ADREngine.js';
import { ConstraintChecker } from '../../../core/memory/ConstraintChecker.js';
import { LLMRouter } from '../../../core/connectivity/LLMRouter.js';
import { VectorStore } from '../../../core/memory/VectorStore.js';
import { LessonInjector } from '../../../core/learning/LessonInjector.js';
import { ConfigManager } from '../../../core/connectivity/ConfigManager.js';
import { MCPClientManager } from '../../../core/connectivity/mcp/MCPClientManager.js';
import { ScoreArbitrator } from '../../../core/planner/review/ScoreArbitrator.js';
import { Critic } from '../../../core/planner/review/Critic.js';
import { PeerReviewOrchestrator } from '../../../core/planner/review/PeerReviewOrchestrator.js';
import { ReviewDashboard, renderReviewDashboard } from '../../../core/planner/ui/ReviewDashboard.js';
import { UnderspecifiedContextError } from '../../../core/planner/ContextParser.js';
import { getWaves } from '../../../core/planner/toposort.js';
import type { PlanNodeSchema } from '../../../core/planner/schema.js';
import type { PlanResult } from '../../../core/planner/PlanEngine.js';
import type { ADRProposal } from '../../../core/memory/ADREngine.js';
import type { Violation } from '../../../core/memory/ConstraintChecker.js';
import { LifecycleManager } from '../../../core/lifecycle/LifecycleManager.js';
import type { CritiqueIssue, PeerReviewResult, ReviewIteration } from '../../../core/planner/review/types.js';
import { RiskCollector } from '../../../core/risk/RiskCollector.js';
import { RiskScorer } from '../../../core/risk/RiskScorer.js';
import { RiskRenderer } from '../../../core/risk/RiskRenderer.js';

// ---------------------------------------------------------------------------
// DB / project helpers
// ---------------------------------------------------------------------------

function findDbPath(): string | null {
  const dbPath = join(process.cwd(), '.specnode', 'state.db');
  return existsSync(dbPath) ? dbPath : null;
}

// ---------------------------------------------------------------------------
// Context file discovery
// ---------------------------------------------------------------------------

/**
 * Discovers the most recently modified *-CONTEXT.md file under .planning/phases/.
 * If phaseId is provided, it first looks only inside that phase directory.
 * Returns the absolute path to the file, or null if no CONTEXT.md files exist.
 */
export function discoverContextFile(phaseId?: string): string | null {
  if (phaseId) {
    const phaseScoped = globbySync(`.planning/phases/${phaseId}/*-CONTEXT.md`, {
      cwd: process.cwd(),
      absolute: true,
    });
    if (phaseScoped.length > 0) {
      phaseScoped.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
      return phaseScoped[0];
    }
  }

  const contextFiles = globbySync('.planning/phases/**/*-CONTEXT.md', { cwd: process.cwd(), absolute: true });
  if (contextFiles.length === 0) return null;
  contextFiles.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return contextFiles[0];
}

// ---------------------------------------------------------------------------
// Requirements discovery
// ---------------------------------------------------------------------------

interface RequirementEntry {
  id: string;
  text: string;
}

/**
 * Parse .planning/REQUIREMENTS.md for requirement rows.
 * Looks for table rows: | ID | Requirement | ...
 */
function discoverRequirements(): RequirementEntry[] {
  const reqPath = join(process.cwd(), '.planning', 'REQUIREMENTS.md');
  if (!existsSync(reqPath)) return [];

  const raw = readFileSync(reqPath, 'utf-8');
  const entries: RequirementEntry[] = [];

  for (const line of raw.split('\n')) {
    // Match table rows like: | PLAN-01 | Execution Plan Generation | ...
    const match = line.match(/^\|\s*([A-Z]+-\d+)\s*\|\s*([^|]+)\|/);
    if (match) {
      entries.push({
        id: match[1].trim(),
        text: match[2].trim(),
      });
    }
  }

  return entries;
}

// ---------------------------------------------------------------------------
// Tree rendering
// ---------------------------------------------------------------------------

/**
 * Wraps text to fit within a given width, prefixing continuation lines with indent spaces.
 * Uses greedy line-breaking: splits on spaces, accumulates words until width exceeded.
 */
function wrapRationale(text: string, indent: number): string {
  const width = (process.stdout.columns || 80) - indent;
  if (width <= 0 || text.length <= width) return text;
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (current && (current.length + 1 + word.length) > width) {
      lines.push(current);
      current = word;
    } else {
      current = current ? current + ' ' + word : word;
    }
  }
  if (current) lines.push(current);
  const pad = ' '.repeat(indent);
  return lines.join('\n' + pad);
}

/**
 * Color-code a node by its type.
 */
function nodeTypeColor(type: PlanNodeSchema['node_type']): string {
  switch (type) {
    case 'test': return chalk.green('[test]');
    case 'implementation': return chalk.blue('[impl]');
    case 'manual_confirmation': return chalk.yellow('[manual]');
    case 'mcp_tool': return chalk.magenta('[mcp]');
  }
}

/**
 * Render nodes as a tree using box-drawing characters.
 * Shows wave grouping header, then each node with type and command.
 * When compact=false (default), renders rationale blocks below each node that has an abstract.
 * When validationErrors is provided, failing nodes are rendered in red with error diagnostics.
 *
 * Example:
 *   Wave 1: [node-01, node-02]  Wave 2: [node-03]
 *   ├─ [test] node-01: Write tests  (npm test)
 *      └─ ℹ This node establishes the test harness for the feature.
 *   └─ [impl] node-03: Implement feature  (tsc --noEmit)
 */
function renderTree(
  nodes: PlanNodeSchema[],
  waves: string[][],
  skippedIds: Set<string>,
  compact: boolean = false,
  validationErrors?: Map<string, string[]>,
): string {
  const lines: string[] = [];

  // Wave grouping header
  const waveHeader = waves
    .map((wave, i) => `Wave ${i + 1}: [${wave.join(', ')}]`)
    .join('  ');
  lines.push(chalk.bold(waveHeader));
  lines.push('');

  // Build node map for fast lookup
  const nodeMap = new Map<string, PlanNodeSchema>();
  for (const n of nodes) nodeMap.set(n.id, n);

  // Render in topological wave order
  const allInOrder: string[] = [];
  for (const wave of waves) {
    for (const id of wave) allInOrder.push(id);
  }

  for (let i = 0; i < allInOrder.length; i++) {
    const id = allInOrder[i];
    const node = nodeMap.get(id);
    if (!node) continue;

    const isLast = i === allInOrder.length - 1;
    const prefix = isLast ? '└─' : '├─';
    const typeLabel = nodeTypeColor(node.node_type);

    let commandPart = '';
    if (node.command) {
      commandPart = chalk.dim(`  (${node.command})`);
    } else {
      commandPart = chalk.red('  ⚠ no command');
    }

    let line = `${prefix} ${typeLabel} ${node.id}: ${node.title}${commandPart}`;
    if (skippedIds.has(id)) {
      line = chalk.strikethrough(chalk.dim(line)) + chalk.yellow(' [SKIPPED]');
    }

    lines.push(line);

    // Validation error diagnostics: if this node has errors, render them in red
    const nodeErrors = validationErrors?.get(node.id);
    if (nodeErrors && nodeErrors.length > 0) {
      // Render the abstract line in red instead of dim (overrides rationale block below)
      if (node.abstract && node.abstract.trim().length > 0) {
        lines.push(chalk.red('   └─ ℹ ' + wrapRationale(node.abstract, 8)));
      }
      // Append error diagnostics
      for (const errorText of nodeErrors) {
        lines.push(chalk.red('[!] ERROR: ') + chalk.dim(errorText));
      }
    } else if (!compact && node.abstract && node.abstract.trim().length > 0) {
      // Rationale block: show abstract below node when not in compact mode (no errors)
      lines.push(chalk.dim('   └─ ℹ ' + wrapRationale(node.abstract, 8)));
    }
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Enquirer helpers (CJS dynamic import)
// ---------------------------------------------------------------------------

type EnquirerSelect = new (opts: Record<string, unknown>) => { run(): Promise<string> };
type EnquirerInput = new (opts: Record<string, unknown>) => { run(): Promise<string> };
type EnquirerConfirm = new (opts: Record<string, unknown>) => { run(): Promise<boolean> };
type EnquirerMultiSelect = new (opts: Record<string, unknown>) => { run(): Promise<string[]> };

async function getEnquirer(): Promise<{
  Select: EnquirerSelect;
  Input: EnquirerInput;
  Confirm: EnquirerConfirm;
  MultiSelect: EnquirerMultiSelect;
}> {
  const mod = await import('enquirer');
  const E = (mod as unknown as Record<string, unknown>);
  const D = (mod.default as unknown as Record<string, unknown>);

  const resolve = (name: string) => (E[name] ?? D[name]) as unknown;

  return {
    Select: resolve('Select') as EnquirerSelect,
    Input: resolve('Input') as EnquirerInput,
    Confirm: resolve('Confirm') as EnquirerConfirm,
    MultiSelect: resolve('MultiSelect') as EnquirerMultiSelect,
  };
}

// ---------------------------------------------------------------------------
// ADR proposal display
// ---------------------------------------------------------------------------

async function reviewADRProposals(
  proposals: ADRProposal[],
  memoryManager: MemoryManager
): Promise<boolean> {
  if (proposals.length === 0) return true;

  const { Confirm } = await getEnquirer();

  console.log('\n' + chalk.bold.yellow('=== Architectural Decision Proposals ==='));
  console.log(chalk.dim(`${proposals.length} new architectural decision(s) detected during planning.\n`));

  for (const proposal of proposals) {
    console.log(chalk.bold(`ADR Proposal: ${proposal.title}`));
    console.log(chalk.dim(`Source: ${proposal.sourceNodeId}`));

    if (proposal.conflict) {
      console.log(chalk.red(`  CONFLICT with existing ADR [${proposal.conflict.adrId}]: ${proposal.conflict.adrTitle}`));
      console.log(chalk.red(`  Reason: ${proposal.conflict.reason}`));
    }

    console.log('\n' + chalk.dim(proposal.content.slice(0, 300)) + (proposal.content.length > 300 ? '...' : ''));

    const confirm = new Confirm({
      name: 'save',
      message: `Save this ADR to memory?`,
      initial: true,
    });

    let save = true;
    try {
      save = await confirm.run();
    } catch {
      save = false;
    }

    if (save) {
      try {
        await memoryManager.createADR(proposal.title, proposal.content);
        console.log(chalk.green('  Saved.'));
      } catch (err) {
        console.log(chalk.yellow(`  Could not save: ${err instanceof Error ? err.message : String(err)}`));
      }
    } else {
      console.log(chalk.dim('  Skipped.'));
    }
    console.log('');
  }

  return true;
}

// ---------------------------------------------------------------------------
// Constraint violation display
// ---------------------------------------------------------------------------

async function reviewConstraintViolations(
  violations: Violation[],
  stateManager: StateManager
): Promise<'proceed' | 'revise'> {
  if (violations.length === 0) return 'proceed';

  const { Select } = await getEnquirer();

  console.log('\n' + chalk.bold.red('=== Constraint Violations ==='));
  console.log(chalk.dim(`${violations.length} blocking constraint violation(s) detected.\n`));

  for (const v of violations) {
    console.log(chalk.red(`VIOLATION: Node "${v.nodeId}" conflicts with ADR "${v.adrTitle}"`));
    console.log(chalk.dim(`  ADR ID: ${v.adrId}`));
    console.log(chalk.dim(`  Reason: ${v.reason}`));
    console.log(chalk.dim(`  Severity: ${v.severity}`));
    console.log('');
  }

  const action = new Select({
    name: 'action',
    message: 'How would you like to proceed?',
    choices: [
      { name: 'override', message: 'Override all violations and proceed (logged to action ledger)' },
      { name: 'revise', message: 'Revise the plan (re-run generation)' },
    ],
  });

  let choice: string;
  try {
    choice = await action.run();
  } catch {
    console.log(chalk.dim('\nCancelled.'));
    process.exit(0);
  }

  if (choice === 'override') {
    for (const v of violations) {
      stateManager.logAction('adr_override', `User overrode violation: ${v.reason}`, undefined, {
        adrId: v.adrId,
        adrTitle: v.adrTitle,
        severity: v.severity,
        nodeRef: v.nodeId,
      });
    }
    console.log(chalk.yellow('All violations overridden and logged.'));
    return 'proceed';
  }

  return 'revise';
}

// ---------------------------------------------------------------------------
// Manual command fallback
// ---------------------------------------------------------------------------

async function resolveManualCommands(nodes: PlanNodeSchema[]): Promise<PlanNodeSchema[]> {
  const { Input } = await getEnquirer();
  const result: PlanNodeSchema[] = [];

  for (const node of nodes) {
    if (node.node_type === 'manual_confirmation') {
      result.push(node);
      continue;
    }

    if (!node.command || node.command.trim() === '') {
      console.log(
        '\n' + chalk.yellow(`WARNING Node "${node.title}" has no validation command.`)
      );
      console.log(chalk.dim('Enter one manually or press Enter to flag for later.'));

      const input = new Input({
        name: 'command',
        message: `Validation command for "${node.id}":`,
        initial: '',
      });

      let cmd = '';
      try {
        cmd = await input.run();
      } catch {
        cmd = '';
      }

      if (cmd.trim()) {
        result.push({ ...node, command: cmd.trim() });
      } else {
        result.push({ ...node, command: `STUB: validation command needed for ${node.title}` });
        console.log(chalk.dim('  Flagged with TODO marker.'));
      }
    } else {
      result.push(node);
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Interactive review loop
// ---------------------------------------------------------------------------

async function interactiveReviewLoop(
  nodes: PlanNodeSchema[],
  waves: string[][],
  stateManager: StateManager,
  planEngine: PlanEngine,
  planResult: PlanResult,
  compact: boolean,
  validationErrors?: Map<string, string[]>,
): Promise<'locked' | 'cancelled' | 'regenerate'> {
  const { Select, Input, MultiSelect } = await getEnquirer();

  const skippedIds = new Set<string>();

  // Mutable copy of validation errors so HITL can clear them on accept/edit
  let activeErrors: Map<string, string[]> | undefined = validationErrors
    ? new Map(validationErrors)
    : undefined;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    // Re-render tree after each modification (pass activeErrors for Red Tree display)
    console.log('\n' + chalk.bold('=== Plan Tree ==='));
    console.log(renderTree(nodes, waves, skippedIds, compact, activeErrors));
    console.log('');

    // HITL menu when there are validation errors
    if (activeErrors && activeErrors.size > 0) {
      console.log(chalk.bold.red('=== Validation Failures Detected ==='));
      console.log(chalk.dim(`${activeErrors.size} node(s) failed abstract validation.\n`));

      const hitlAction = new Select({
        name: 'action',
        message: 'HITL action:',
        choices: [
          { name: 'accept', message: '[A]ccept anyway — lock with validation warnings' },
          { name: 'regenerate', message: '[R]e-generate — full LLM retry' },
          { name: 'edit', message: '[E]dit abstracts — fix manually in editor' },
          { name: 'cancel', message: 'Cancel' },
        ],
      });

      let hitlChoice: string;
      try {
        hitlChoice = await hitlAction.run();
      } catch {
        console.log(chalk.dim('\nCancelled.'));
        return 'cancelled';
      }

      if (hitlChoice === 'accept') {
        // Clear errors and fall through to normal lock flow
        activeErrors = undefined;
        console.log(chalk.yellow('Proceeding with validation warnings.'));
        continue;
      }

      if (hitlChoice === 'regenerate') {
        return 'regenerate';
      }

      if (hitlChoice === 'edit') {
        // Edit each node with errors
        for (const [nodeId, nodeErrs] of activeErrors) {
          const nodeIdx = nodes.findIndex(n => n.id === nodeId);
          if (nodeIdx === -1) continue;
          const node = nodes[nodeIdx];

          console.log(chalk.yellow(`\nEditing abstract for ${nodeId}:`));
          console.log(chalk.dim(`Current abstract: ${node.abstract ?? '(empty)'}`));
          console.log(chalk.dim(`Errors: ${nodeErrs.join(', ')}`));

          let edited: string;
          try {
            const enquirer = await import('enquirer');
            const response = await enquirer.default.prompt({
              type: 'editor',
              name: 'abstract',
              message: `Edit abstract for ${node.id}:`,
              initial: node.abstract ?? '',
            } as Parameters<typeof enquirer.default.prompt>[0]);
            edited = (response as { abstract: string }).abstract;
          } catch {
            // Editor cancelled — skip this node
            console.log(chalk.dim('  Edit cancelled for this node.'));
            continue;
          }

          // Re-validate the edited node
          const { StrictValidator } = await import('../../../core/planner/StrictValidator.js');
          const validator = new StrictValidator();
          const updatedNode = { ...node, abstract: edited };
          const results = validator.validate([updatedNode]);
          const result = results[0];

          if (result && result.passed) {
            nodes[nodeIdx] = updatedNode;
            activeErrors.delete(nodeId);
            console.log(chalk.green(`  Abstract for ${nodeId} accepted.`));
          } else {
            // Update errors with new validation results
            const newErrors = result ? result.errors : ['Validation failed'];
            activeErrors.set(nodeId, newErrors);
            console.log(chalk.red(`  Abstract still has errors: ${newErrors.join(', ')}`));
          }
        }
        // Loop back to HITL menu
        continue;
      }

      if (hitlChoice === 'cancel') {
        console.log(chalk.dim('\nPlan discarded.'));
        return 'cancelled';
      }

      continue;
    }

    // Standard review menu (no validation errors active)
    const action = new Select({
      name: 'action',
      message: 'Review action:',
      choices: [
        { name: 'lock', message: 'Lock plan (commit to database)' },
        { name: 'skip', message: 'Skip node(s)' },
        { name: 'toggle', message: 'Toggle node type' },
        { name: 'edit', message: 'Edit command' },
        { name: 'cancel', message: 'Cancel (discard plan)' },
      ],
    });

    let choice: string;
    try {
      choice = await action.run();
    } catch {
      console.log(chalk.dim('\nCancelled.'));
      return 'cancelled';
    }

    if (choice === 'lock') {
      // Apply skips to result before persisting
      const activeNodes = nodes.filter(n => !skippedIds.has(n.id));
      const activeWaves = waves.map(wave => wave.filter(id => !skippedIds.has(id))).filter(w => w.length > 0);

      // Apply skip filter to planResult so persist() only commits active nodes
      planResult.nodes = activeNodes;

      planResult.persist();
      console.log('\n' + chalk.green.bold('Plan locked and committed to database.'));
      console.log(chalk.dim(`  ${activeNodes.length} nodes committed, ${skippedIds.size} skipped.`));
      return 'locked';
    }

    if (choice === 'skip') {
      const allNodeIds = nodes.map(n => ({ name: n.id, message: `${n.id}: ${n.title}` }));
      const skipSelect = new MultiSelect({
        name: 'skipNodes',
        message: 'Select nodes to skip (Space to toggle, Enter to confirm):',
        choices: allNodeIds,
        initial: nodes.filter(n => skippedIds.has(n.id)).map(n => n.id),
      });

      let selected: string[];
      try {
        selected = await skipSelect.run();
      } catch {
        continue;
      }

      // Update skipped set: replace with new selection
      for (const id of skippedIds) skippedIds.delete(id);
      for (const id of selected) skippedIds.add(id);

      const skippedList = selected.length > 0 ? selected.join(', ') : '(none)';
      console.log(chalk.dim(`  Skipped: ${skippedList}`));
    }

    if (choice === 'toggle') {
      const nodeChoices = nodes.map(n => ({ name: n.id, message: `${n.id}: ${n.title} [${n.node_type}]` }));
      const nodeSelect = new Select({
        name: 'nodeId',
        message: 'Select node to toggle type:',
        choices: nodeChoices,
      });

      let nodeId: string;
      try {
        nodeId = await nodeSelect.run();
      } catch {
        continue;
      }

      const nodeIdx = nodes.findIndex(n => n.id === nodeId);
      if (nodeIdx === -1) continue;

      const types: PlanNodeSchema['node_type'][] = ['test', 'implementation', 'manual_confirmation'];
      const currentType = nodes[nodeIdx].node_type;
      const nextType = types[(types.indexOf(currentType) + 1) % types.length];

      nodes[nodeIdx] = { ...nodes[nodeIdx], node_type: nextType };
      console.log(chalk.dim(`  ${nodeId} type changed: ${currentType} → ${nextType}`));
    }

    if (choice === 'edit') {
      const nodeChoices = nodes.map(n => ({ name: n.id, message: `${n.id}: ${n.title}  (${n.command || 'no command'})` }));
      const nodeSelect = new Select({
        name: 'nodeId',
        message: 'Select node to edit command:',
        choices: nodeChoices,
      });

      let nodeId: string;
      try {
        nodeId = await nodeSelect.run();
      } catch {
        continue;
      }

      const nodeIdx = nodes.findIndex(n => n.id === nodeId);
      if (nodeIdx === -1) continue;

      const input = new Input({
        name: 'command',
        message: `New validation command for "${nodeId}":`,
        initial: nodes[nodeIdx].command || '',
      });

      let newCmd = '';
      try {
        newCmd = await input.run();
      } catch {
        continue;
      }

      if (newCmd.trim()) {
        nodes[nodeIdx] = { ...nodes[nodeIdx], command: newCmd.trim() };
        console.log(chalk.dim(`  Command updated.`));
      }
    }

    if (choice === 'cancel') {
      const confirm = new Select({
        name: 'confirm',
        message: 'Discard this plan?',
        choices: [
          { name: 'yes', message: 'Yes, discard' },
          { name: 'no', message: 'No, continue reviewing' },
        ],
      });

      let confirmChoice: string;
      try {
        confirmChoice = await confirm.run();
      } catch {
        continue;
      }

      if (confirmChoice === 'yes') {
        console.log(chalk.dim('\nPlan discarded.'));
        return 'cancelled';
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Read requirement from stdin (pipe support)
// ---------------------------------------------------------------------------

async function readStdin(): Promise<string | null> {
  if (process.stdin.isTTY) return null;

  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf-8');
    process.stdin.on('data', chunk => { data += chunk; });
    process.stdin.on('end', () => resolve(data.trim() || null));
    process.stdin.on('error', () => resolve(null));
    setTimeout(() => resolve(data.trim() || null), 1000); // 1s timeout
  });
}

// ---------------------------------------------------------------------------
// Command registration
// ---------------------------------------------------------------------------

export function registerPlan(phaseCmd: Command): void {
  phaseCmd
    .command('plan')
    .description('Generate an interactive DAG plan from a requirement')
    .option('--phase <phaseId>', 'Phase ID to associate the plan with', 'default')
    .option('--freeform <text>', 'Requirement text (skip interactive discovery)')
    .option('-c, --compact', 'Hide node abstracts in tree view', false)
    .option('--force', 'Force bypass lifecycle gate check')
    .option('--reason <reason>', 'Reason for force bypass (required with --force)')
    .action(async (options: { phase: string; freeform?: string; compact: boolean; force?: boolean; reason?: string }) => {
      // Ensure DB exists
      const dbPath = findDbPath();
      if (!dbPath) {
        console.error(chalk.red('No SpecNode project found. Run "sn project init" first.'));
        process.exit(1);
      }

      const sm = new StateManager(dbPath);
      sm.initialize();

      // --- Lifecycle gate check (Phase 24) ---
      try {
        const lifecycleManager = new LifecycleManager(sm);
        const phaseNumberForGate = parseInt(options.phase, 10);
        if (!isNaN(phaseNumberForGate) && options.phase !== 'default') {
          const gateResult = lifecycleManager.checkGate(phaseNumberForGate, 'phase-plan', {
            force: options.force,
            reason: options.reason,
          });
          if (!gateResult.allowed) {
            console.error(chalk.red(gateResult.message));
            sm.close();
            process.exit(1);
          }
          if (gateResult.autoInitialized) {
            console.log(chalk.gray(`Lifecycle: Auto-initialized Phase ${phaseNumberForGate} at SCOPED.`));
          }
          if (gateResult.message.includes('Force bypass')) {
            console.log(chalk.yellow(gateResult.message));
          }
        }
      } catch (err) {
        // Lifecycle check is advisory during rollout — warn but don't block
        console.log(chalk.yellow(`Lifecycle gate check skipped: ${err instanceof Error ? err.message : String(err)}`));
      }

      const adrsDir = join(process.cwd(), '.specnode', 'adrs');
      const mapperEngine = new MapperEngine(sm, process.cwd());
      const memoryManager = new MemoryManager(sm, adrsDir);
      const llmRouter = new LLMRouter();
      const adrEngine = new ADREngine(memoryManager, llmRouter);
      const constraintChecker = new ConstraintChecker(memoryManager, llmRouter);

      // Initialize VectorStore for historical context injection (Phase 11)
      const vectorDir = join(process.cwd(), '.specnode', 'vector');
      const vectorStore = new VectorStore({ vectorDir, stateManager: sm, llmRouter });
      await vectorStore.initialize();

      const lessonInjector = new LessonInjector(sm);
      const planEngine = new PlanEngine(llmRouter, mapperEngine, sm, memoryManager, adrEngine, vectorStore, lessonInjector);

      // Sync ADRs from disk
      try {
        await memoryManager.sync();
      } catch {
        // Non-fatal — continue without disk ADRs
      }

      // ---------------------------------------------------------------------------
      // Step 1: Discover requirement
      // ---------------------------------------------------------------------------

      let requirement: string | null = options.freeform ?? null;

      // Try piped input
      if (!requirement) {
        requirement = await readStdin();
      }

      // Interactive discovery
      if (!requirement) {
        const { Select, Input } = await getEnquirer();

        const requirements = discoverRequirements();

        const choices: Array<{ name: string; message: string }> = [
          { name: '__freeform__', message: 'Enter freeform requirement...' },
        ];

        for (const req of requirements) {
          choices.push({ name: req.id, message: `${req.id}: ${req.text}` });
        }

        const selectPrompt = new Select({
          name: 'requirement',
          message: 'Select a requirement to plan:',
          choices,
        });

        let selected: string;
        try {
          selected = await selectPrompt.run();
        } catch {
          console.log(chalk.dim('\nCancelled.'));
          sm.close();
          return;
        }

        if (selected === '__freeform__') {
          const input = new Input({
            name: 'requirement',
            message: 'Describe the requirement:',
          });

          try {
            requirement = await input.run();
          } catch {
            console.log(chalk.dim('\nCancelled.'));
            sm.close();
            return;
          }
        } else {
          const found = requirements.find(r => r.id === selected);
          requirement = found ? `${found.id}: ${found.text}` : selected;
        }
      }

      if (!requirement || !requirement.trim()) {
        console.error(chalk.red('No requirement provided.'));
        sm.close();
        process.exit(1);
      }

      console.log('\n' + chalk.bold('Planning: ') + requirement);

      // ---------------------------------------------------------------------------
      // Step 1.5: Discover CONTEXT.md
      // ---------------------------------------------------------------------------

      const contextPath = discoverContextFile(options.phase);
      let contextContent: string | undefined;

      if (contextPath) {
        contextContent = readFileSync(contextPath, 'utf-8');
        console.log(chalk.dim(`  Using context: ${contextPath}`));
      }
      // If not found, contextContent stays undefined — PlanEngine will throw UnderspecifiedContextError.

      // ---------------------------------------------------------------------------
      // Step 1.6: MCP bootstrap
      // ---------------------------------------------------------------------------
      // Initialize MCP clients before planning so PlanEngine.generate() can inject
      // available tools into the LLM prompt and produce mcp_tool nodes.
      const configManager = new ConfigManager(process.cwd());
      const mcpServers = configManager.getMcpServers();
      const mcpManager = MCPClientManager.getInstance();

      if (Object.keys(mcpServers).length > 0) {
        try {
          await mcpManager.connectAll(mcpServers);
        } catch (mcpErr) {
          // Non-fatal at startup — warn but continue.
          // PlanEngine will see empty tool list; no mcp_tool nodes generated.
          console.error(chalk.yellow(
            `[MCP] Warning: failed to connect to one or more MCP servers: ` +
            `${mcpErr instanceof Error ? mcpErr.message : String(mcpErr)}`
          ));
        }
      }

      // ---------------------------------------------------------------------------
      // Risk Gate — pre-planning risk assessment (Phase 22)
      // ---------------------------------------------------------------------------
      try {
        const projectRoot = process.cwd();
        const riskCollector = new RiskCollector(projectRoot);
        const phaseNumber = parseFloat(options.phase);

        if (!isNaN(phaseNumber)) {
          const { inputs, warnings: riskWarnings } = riskCollector.collect(phaseNumber);
          const assessment = RiskScorer.compute(inputs);

          // Generate RISK-ASSESSMENT.md artifact (always, regardless of pass/block)
          const phasesDir = join(projectRoot, '.planning', 'phases');
          if (existsSync(phasesDir)) {
            const dirs = readdirSync(phasesDir).filter(d => d.startsWith(`${phaseNumber}-`));
            if (dirs.length > 0) {
              const phaseDir = join(phasesDir, dirs[0]);
              writeFileSync(join(phaseDir, 'RISK-ASSESSMENT.md'), RiskRenderer.generateArtifact(assessment));
            }
          }

          // Persist risk assessment to DB (non-fatal)
          try {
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
          } catch {
            // Non-fatal — score persistence failure shouldn't block planning
          }

          // Display risk gate result
          console.log(RiskRenderer.renderGateMessage(assessment));

          // Gate check: block if score >= threshold unless --force --reason
          if (assessment.gateStatus === 'BLOCKED') {
            if (options.force && options.reason) {
              console.log(chalk.yellow(`Risk gate bypassed: "${options.reason}"`));
              // Persist bypass
              try {
                sm.saveRiskBypass({
                  phase_number: assessment.phaseNumber,
                  composite_score: assessment.compositeScore,
                  reason: options.reason,
                  bypassed_at: new Date().toISOString(),
                });
              } catch {
                // Non-fatal
              }
            } else if (options.force && !options.reason) {
              console.error(chalk.red('--force requires --reason. Usage: sn phase plan <N> --force --reason "your justification"'));
              // [H:C3-1] Clean up MCP before exit
              try { await mcpManager.disconnectAll(); } catch { /* ignore */ }
              sm.close();
              process.exit(1);
            } else {
              // Blocked — exit
              // [H:C3-1][H:C3-2] Clean up MCP before exit
              try { await mcpManager.disconnectAll(); } catch { /* ignore */ }
              sm.close();
              process.exit(1);
            }
          }

          // Print risk warnings if any
          for (const w of riskWarnings) {
            console.log(chalk.dim(`  Risk warning: ${w}`));
          }
        }
      } catch (riskError: any) {
        // Fail-open: risk gate errors warn but don't block planning
        console.log(chalk.yellow(`Risk gate warning: ${riskError?.message ?? 'unknown error'}. Proceeding without risk check.`));
      }

      // ---------------------------------------------------------------------------
      // Steps 2-6: Generate-review cycle (re-runs on [R]e-generate from HITL menu)
      // ---------------------------------------------------------------------------

      let outcome: 'locked' | 'cancelled' | 'regenerate' = 'regenerate';
      let planResult: PlanResult | undefined;

      while (outcome === 'regenerate') {
        // Step 2: Generate plan
        console.log(chalk.dim('Calling LLM (Tier 3) for plan generation...'));

        try {
          planResult = await planEngine.generate(requirement, options.phase, contextContent);
        } catch (err) {
          if (err instanceof UnderspecifiedContextError) {
            console.error(chalk.red('\n  Context validation failed:\n'));
            console.error(chalk.red(`  ${err.message}`));

            // Offer to generate a template CONTEXT.md
            const { Select } = await getEnquirer();
            let action = 'exit';
            try {
              action = await new Select({
                name: 'action',
                message: 'Generate a CONTEXT.md template?',
                choices: [
                  { name: 'generate', message: 'Yes — write a template file I can fill in' },
                  { name: 'exit', message: 'No — I will create it manually' },
                ],
              }).run();
            } catch {
              action = 'exit';
            }

            if (action === 'generate') {
              const phaseId = options.phase;
              const templatePath = join(process.cwd(), '.planning', 'phases', phaseId, `${phaseId.split('-')[0]}-CONTEXT.md`);
              const template = [
                '## Why',
                '[Explain the motivation — what problem does this phase solve and why now?]',
                '',
                '## How',
                '[Describe the technical approach — what patterns, libraries, or strategies will be used?]',
                '',
                '## To-Dos',
                '[List the concrete deliverables — what must be built, changed, or validated?]',
              ].join('\n');
              writeFileSync(templatePath, template, 'utf-8');
              console.log(chalk.green(`\n  Template written to: ${templatePath}`));
              console.log(chalk.dim('  Fill in the sections (10+ words each), then re-run sn phase plan.'));
            }

            await mcpManager.disconnectAll();
            sm.close();
            process.exit(1);
          }
          console.error(chalk.red(`Plan generation failed: ${err instanceof Error ? err.message : String(err)}`));
          await mcpManager.disconnectAll();
          sm.close();
          process.exit(1);
        }

        // Show warnings (Nyquist stubs, etc.)
        if (planResult.warnings.length > 0) {
          console.log('\n' + chalk.yellow('Warnings:'));
          for (const w of planResult.warnings) {
            console.log(chalk.yellow(`  ${w}`));
          }
        }

        // ---------------------------------------------------------------------------
        // Step 2.5: Peer Review (Architect-Critic loop)
        // ---------------------------------------------------------------------------
        {
          const costBreaker = llmRouter.getCostBreaker();
          const arbitrator = new ScoreArbitrator(configManager);
          const critic = new Critic(llmRouter, memoryManager, arbitrator);
          const orchestrator = new PeerReviewOrchestrator({
            critic,
            arbitrator,
            planEngine,
            configManager,
            costBreaker,
          });

          let dashboardState = {
            currentRound: 0,
            maxRounds: configManager.getPeerReviewConfig().max_rounds,
            currentScore: null as number | null,
            completedIterations: [] as ReviewIteration[],
            latestIssues: [] as CritiqueIssue[],
            budget: {
              spent: costBreaker.getSpentUsd(),
              limit: costBreaker.getBudgetUsd(),
            },
            status: 'Starting peer review...',
            termination: undefined as PeerReviewResult['termination'] | undefined,
          };

          const dashboard = renderReviewDashboard(dashboardState);

          orchestrator.on('review:iteration', (event: {
            round: number;
            score: number;
            critique: ReviewIteration['critique'];
            costUsd: number;
            totalRounds: number;
          }) => {
            const nextIteration: ReviewIteration = {
              round: event.round,
              plan: [],
              critique: event.critique,
              score: event.score,
              costUsd: event.costUsd,
            };

            dashboardState = {
              ...dashboardState,
              currentRound: event.round,
              maxRounds: event.totalRounds,
              currentScore: event.score,
              completedIterations: [...dashboardState.completedIterations, nextIteration],
              latestIssues: event.critique.issues,
              budget: {
                spent: costBreaker.getSpentUsd(),
                limit: costBreaker.getBudgetUsd(),
              },
              status: `Round ${event.round}: score ${event.score.toFixed(3)}${event.score >= 0.95 ? ' - converged' : ' - refining'}`,
            };

            dashboard.rerender(React.createElement(ReviewDashboard, dashboardState));
          });

          orchestrator.on('review:convergence', (event: PeerReviewResult) => {
            dashboardState = {
              ...dashboardState,
              termination: event.termination,
              status: `Converged with ${event.termination} after ${event.history.length} rounds`,
              budget: {
                spent: costBreaker.getSpentUsd(),
                limit: costBreaker.getBudgetUsd(),
              },
            };
            dashboard.rerender(React.createElement(ReviewDashboard, dashboardState));
          });

          let reviewResult: PeerReviewResult;
          try {
            reviewResult = await orchestrator.runLoop(
              planResult.nodes,
              requirement,
              options.phase,
              contextContent
            );
          } finally {
            dashboard.unmount();
          }

          planResult.nodes = reviewResult.bestPlan;
          planResult.waves = getWaves(reviewResult.bestPlan);

          console.log('\n' + chalk.bold('=== Peer Review Complete ==='));
          console.log(chalk.dim(`  Termination: ${reviewResult.termination}`));
          console.log(chalk.dim(`  Rounds: ${reviewResult.history.length}`));
          console.log(chalk.dim(`  Best Score: ${reviewResult.bestScore.toFixed(3)}`));
          console.log(chalk.dim(`  Cost: $${reviewResult.totalCostUsd.toFixed(4)}`));
          if (reviewResult.errorMessage) {
            console.log(chalk.red(`  Error: ${reviewResult.errorMessage}`));
          }

          try {
            sm.ensurePhaseExists(options.phase);
            sm.updatePhaseReview(
              options.phase,
              reviewResult.bestScore,
              JSON.stringify({
                termination: reviewResult.termination,
                rounds: reviewResult.history.length,
                totalCostUsd: reviewResult.totalCostUsd,
                scores: reviewResult.history.map((h) => h.score),
                errorMessage: reviewResult.errorMessage ?? null,
              })
            );
          } catch {
            // Non-fatal: review metadata persistence is supplemental.
          }
        }

        // Step 3: ADR proposals
        let adrProposals: ADRProposal[] = [];
        try {
          adrProposals = await adrEngine.propose(planResult.nodes);
        } catch {
          // Non-fatal
        }

        if (adrProposals.length > 0) {
          await reviewADRProposals(adrProposals, memoryManager);
        }

        // Step 4: Constraint violations
        let constraintAction: 'proceed' | 'revise' = 'proceed';
        try {
          const checkResult = await constraintChecker.check(planResult.nodes);
          if (!checkResult.passed) {
            constraintAction = await reviewConstraintViolations(checkResult.violations, sm);
          }
        } catch {
          // Non-fatal — proceed without constraint checking
        }

        if (constraintAction === 'revise') {
          console.log(chalk.dim('\nRe-planning... please re-run sn phase plan to start over.'));
          await mcpManager.disconnectAll();
          sm.close();
          return;
        }

        // Step 5: Manual command fallback
        let nodes = planResult.nodes;
        nodes = await resolveManualCommands(nodes);

        // Step 6: Interactive review loop (pass validationErrors for HITL Red Tree)
        outcome = await interactiveReviewLoop(
          nodes, planResult.waves, sm, planEngine, planResult,
          options.compact, planResult.validationErrors,
        );

        if (outcome === 'regenerate') {
          console.log(chalk.dim('\nRe-generating plan...'));
        }
      }

      if (outcome === 'cancelled') {
        console.log(chalk.dim('Plan discarded. No changes made.'));
      }

      await mcpManager.disconnectAll();
      sm.close();
    });
}
