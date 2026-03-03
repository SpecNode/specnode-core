// src/cli/commands/bug.ts — sn bug CLI command with 11 subcommands

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import yaml from 'js-yaml';
import { StateManager } from '../../core/StateManager.js';
import { BugResolver } from '../../core/quality/BugResolver.js';
import { BugMetrics } from '../../core/quality/BugMetrics.js';
import type { Bug, BugSeverity, BugCategory, BugStatus, BugPriority } from '../../core/quality/types.js';
import { SEVERITY_PRIORITY_MAP, BUG_SEVERITY_ORDER, VALID_BUG_SEVERITIES, VALID_BUG_CATEGORIES, VALID_BUG_STATUSES } from '../../core/quality/types.js';
import { generateBugSlug, findProjectRoot, readMilestone, findDbPath } from '../../core/quality/helpers.js';

function getContext(): { projectRoot: string; dbPath: string } {
  const projectRoot = findProjectRoot();
  if (!projectRoot) {
    console.error(chalk.red('No SpecNode project found. Run sn project new first.'));
    process.exit(1);
  }
  const dbPath = findDbPath(projectRoot);
  if (!dbPath) {
    console.error(chalk.red('No database found. Run sn project new first.'));
    process.exit(1);
  }
  return { projectRoot, dbPath };
}

function initStateManager(dbPath: string): StateManager {
  const sm = new StateManager(dbPath);
  sm.initialize();
  return sm;
}

export default function bug(program: Command): void {
  const bugCmd = program
    .command('bug')
    .description('Bug tracking and resolution');

  registerList(bugCmd);
  registerShow(bugCmd);
  registerAdd(bugCmd);
  registerUpdate(bugCmd);
  registerResolve(bugCmd);
  registerClose(bugCmd);
  registerStats(bugCmd);
  registerSearch(bugCmd);
  registerTriage(bugCmd);
  registerLink(bugCmd);
  registerTrend(bugCmd);
}

function registerList(bugCmd: Command): void {
  bugCmd
    .command('list')
    .description('List open bugs')
    .option('--resolved', 'Include resolved bugs')
    .option('--category <category>', 'Filter by category')
    .option('--severity <severity>', 'Filter by severity')
    .option('--milestone <milestone>', 'Filter by milestone')
    .option('--json', 'JSON output')
    .action(async (options) => {
      const { projectRoot, dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const filters: any = {};
        if (!options.resolved) filters.status = 'open' as BugStatus;
        if (options.category) filters.category = options.category;
        if (options.severity) filters.severity = options.severity;
        if (options.milestone) filters.milestone = options.milestone;

        const bugs = sm.listBugs(filters);
        const metrics = new BugMetrics(sm);

        if (options.json) {
          console.log(JSON.stringify(bugs, null, 2));
        } else {
          console.log(metrics.renderBugList(bugs));
        }
      } finally {
        sm.close();
      }
    });
}

function registerShow(bugCmd: Command): void {
  bugCmd
    .command('show <id>')
    .description('Show bug details')
    .action(async (id: string) => {
      const { dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const bug = sm.getBug(id);
        if (!bug) {
          console.error(chalk.red(`Bug ${id} not found. Run 'sn bug list' to see open bugs.`));
          process.exit(1);
        }
        const timeline = sm.getBugTimeline(id);
        const metrics = new BugMetrics(sm);
        console.log(metrics.renderBugDetail(bug, timeline));
      } finally {
        sm.close();
      }
    });
}

function registerAdd(bugCmd: Command): void {
  bugCmd
    .command('add')
    .description('Create a new bug manually')
    .requiredOption('--title <title>', 'Bug title')
    .requiredOption('--severity <severity>', 'Bug severity (critical|major|minor|cosmetic)')
    .option('--category <category>', 'Bug category', 'integration')
    .option('--phase <number>', 'Source phase number', parseInt)
    .option('--description <description>', 'Bug description', '')
    .action(async (options) => {
      // Input validation [H:C4-7]
      if (!(VALID_BUG_SEVERITIES as readonly string[]).includes(options.severity)) {
        console.error(chalk.red('Invalid severity: must be critical|major|minor|cosmetic'));
        process.exit(1);
      }
      if (!(VALID_BUG_CATEGORIES as readonly string[]).includes(options.category)) {
        console.error(chalk.red('Invalid category: must be integration|test-gap|spec-ambiguity|regression|edge-case|estimation|tooling|performance'));
        process.exit(1);
      }

      const { projectRoot, dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const bugId = sm.getNextBugId();
        const milestone = readMilestone(projectRoot);
        const slug = generateBugSlug(options.title);
        const now = Date.now();
        const isoNow = new Date(now).toISOString();
        const severity = options.severity as BugSeverity;
        const category = options.category as BugCategory;

        // Create bug file
        const bugsOpenDir = join(projectRoot, '.planning', 'bugs', 'open');
        mkdirSync(bugsOpenDir, { recursive: true });

        const frontmatter: Record<string, any> = {
          id: bugId,
          title: options.title,
          severity,
          priority: SEVERITY_PRIORITY_MAP[severity],
          category,
          status: 'open',
          source_phase: options.phase || null,
          source_criterion: null,
          source_file: null,
          affects: [],
          milestone,
          created_at: isoNow,
          updated_at: isoNow,
        };

        const body = `
## Description

${options.description || '(no description provided)'}

## Root Cause Analysis

<!-- REQUIRED for resolution. Fill before running \`sn bug resolve\`. -->

**Category:**
**Root Cause:**
**Contributing Factors:**
-

## Fix Process

<!-- REQUIRED for resolution. Document the approach taken. -->

### Approach Chosen


### Implementation


## Regression Guard

<!-- REQUIRED for resolution. At least one guard. -->

- **Type:**
- **Reference:**
- **Description:**

## Timeline

- ${isoNow} | Created | manual
`;

        const fileContent = '---\n' + yaml.dump(frontmatter, { lineWidth: -1 }) + '---\n' + body;
        const filePath = join(bugsOpenDir, `${bugId}-${slug}.md`);
        writeFileSync(filePath, fileContent, 'utf-8');

        // Insert into DB
        sm.insertBug({
          id: bugId,
          title: options.title,
          severity,
          priority: SEVERITY_PRIORITY_MAP[severity],
          category,
          status: 'open',
          source_phase: options.phase || null,
          source_criterion: null,
          source_file: null,
          affects: [],
          milestone,
          description: options.description || '',
          root_cause: null,
          fix_approach: null,
          regression_guard: null,
          created_at: now,
          updated_at: now,
        });

        sm.insertBugTimelineEvent(bugId, 'Created manually via sn bug add', 'manual');
        console.log(chalk.green(`Bug ${bugId} created: ${options.title}`));
      } finally {
        sm.close();
      }
    });
}

function registerUpdate(bugCmd: Command): void {
  bugCmd
    .command('update <id>')
    .description('Update bug fields')
    .option('--status <status>', 'New status (open|investigating)')
    .option('--severity <severity>', 'New severity')
    .option('--category <category>', 'New category')
    .option('--priority <priority>', 'New priority')
    .action(async (id: string, options) => {
      // Validate inputs [H:C4-7]
      if (options.status && (options.status === 'resolved' || options.status === 'wont-fix')) {
        console.error(chalk.red("Cannot set status to resolved/wont-fix via update. Use 'sn bug resolve' or 'sn bug close' instead."));
        process.exit(1);
      }
      if (options.severity && !(VALID_BUG_SEVERITIES as readonly string[]).includes(options.severity)) {
        console.error(chalk.red('Invalid severity: must be critical|major|minor|cosmetic'));
        process.exit(1);
      }
      if (options.category && !(VALID_BUG_CATEGORIES as readonly string[]).includes(options.category)) {
        console.error(chalk.red('Invalid category: must be integration|test-gap|spec-ambiguity|regression|edge-case|estimation|tooling|performance'));
        process.exit(1);
      }

      const { projectRoot, dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const resolver = new BugResolver(projectRoot, sm);
        const bugsOpenDir = join(projectRoot, '.planning', 'bugs', 'open');
        const bugFilePath = resolver.findBugFile(id, bugsOpenDir);
        if (!bugFilePath) {
          console.error(chalk.red(`Bug ${id} not found. Run 'sn bug list' to see open bugs.`));
          process.exit(1);
        }

        const parsed = resolver.parseBugFile(bugFilePath);
        if (!parsed) {
          console.error(chalk.red(`Failed to parse bug file for ${id}.`));
          process.exit(1);
        }

        // Merge updates [H:C4-8]
        const { frontmatter, body } = parsed;
        const dbUpdates: any = {};

        if (options.status) { frontmatter.status = options.status; dbUpdates.status = options.status; }
        if (options.severity) { frontmatter.severity = options.severity; dbUpdates.severity = options.severity; }
        if (options.category) { frontmatter.category = options.category; dbUpdates.category = options.category; }
        if (options.priority) { frontmatter.priority = options.priority; dbUpdates.priority = options.priority; }

        frontmatter.updated_at = new Date().toISOString();

        resolver.writeBugFile(bugFilePath, frontmatter, body);
        sm.updateBug(id, dbUpdates);

        const changes = Object.keys(dbUpdates).join(', ');
        sm.insertBugTimelineEvent(id, `Updated: ${changes}`, 'manual');
        console.log(chalk.green(`Bug ${id} updated: ${changes}`));
      } finally {
        sm.close();
      }
    });
}

function registerResolve(bugCmd: Command): void {
  bugCmd
    .command('resolve <id>')
    .description('Resolve a bug (requires root cause + fix process + regression guard)')
    .option('--phase <number>', 'Phase that fixed this bug', parseInt)
    .option('--commit <sha>', 'Commit SHA of the fix')
    .action(async (id: string, options) => {
      const { projectRoot, dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const resolver = new BugResolver(projectRoot, sm);
        const result = resolver.resolveBug(id, { phase: options.phase, commit: options.commit });

        if (result.warnings.length > 0) {
          for (const w of result.warnings) console.log(chalk.yellow(`Warning: ${w}`));
        }

        if (result.success) {
          console.log(chalk.green(`Bug ${id} resolved.`));
        } else {
          for (const e of result.errors) console.error(chalk.red(`Error: ${e}`));
          process.exit(1);
        }
      } finally {
        sm.close();
      }
    });
}

function registerClose(bugCmd: Command): void {
  bugCmd
    .command('close <id>')
    .description("Close a bug as won't fix")
    .requiredOption('--wont-fix <reason>', 'Reason for closing without fix')
    .action(async (id: string, options) => {
      const { projectRoot, dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const resolver = new BugResolver(projectRoot, sm);
        const result = resolver.closeBugWontFix(id, options.wontFix);

        if (result.success) {
          console.log(chalk.green(`Bug ${id} closed (won't fix).`));
        } else {
          for (const e of result.errors) console.error(chalk.red(`Error: ${e}`));
          process.exit(1);
        }
      } finally {
        sm.close();
      }
    });
}

function registerStats(bugCmd: Command): void {
  bugCmd
    .command('stats')
    .description('Bug quality intelligence dashboard')
    .option('--milestone <milestone>', 'Filter by milestone')
    .option('--json', 'JSON output')
    .action(async (options) => {
      const { dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const metrics = new BugMetrics(sm);
        const stats = metrics.getStats(options.milestone);

        if (options.json) {
          console.log(metrics.renderJson(stats));
        } else {
          console.log(metrics.renderOverview(stats));
        }
      } finally {
        sm.close();
      }
    });
}

function registerSearch(bugCmd: Command): void {
  bugCmd
    .command('search <query>')
    .description('Search bugs by title or description')
    .action(async (query: string) => {
      const { dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const allBugs = sm.listBugs();
        const lowerQuery = query.toLowerCase();
        const matching = allBugs.filter(
          b => b.title.toLowerCase().includes(lowerQuery) || b.description.toLowerCase().includes(lowerQuery),
        );

        const metrics = new BugMetrics(sm);
        console.log(metrics.renderSearchResults(matching, query));
      } finally {
        sm.close();
      }
    });
}

function registerTriage(bugCmd: Command): void {
  bugCmd
    .command('triage')
    .description('LLM-powered bug triage (assigns severity, category, root cause proposals)')
    .option('--batch-size <number>', 'Max bugs per LLM call', parseInt, 20)
    .action(async (options) => {
      const { dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const openBugs = sm.listBugs({ status: 'open' as BugStatus }).filter(b => !b.root_cause);
        if (openBugs.length === 0) {
          console.log(chalk.green('All open bugs have been triaged.'));
          return;
        }

        // Dynamic import of LLMRouter
        let LLMRouter: any;
        try {
          const mod = await import('../../core/connectivity/LLMRouter.js');
          LLMRouter = mod.LLMRouter;
        } catch {
          console.log(chalk.yellow('LLM not available. Triage requires an LLM connection. All other sn bug commands work without LLM.'));
          return;
        }

        const batchSize = options.batchSize || 20;
        const batches: Bug[][] = [];
        for (let i = 0; i < openBugs.length; i += batchSize) {
          batches.push(openBugs.slice(i, i + batchSize));
        }

        console.log(chalk.bold(`Triaging ${openBugs.length} bugs in ${batches.length} batch(es)...`));

        for (const batch of batches) {
          const input = batch.map(b => ({
            id: b.id,
            title: b.title,
            description: b.description,
            severity: b.severity,
            category: b.category,
            source_phase: b.source_phase,
            source_criterion: b.source_criterion,
          }));

          try {
            const router = new LLMRouter();
            const response = await router.call({
              tier: 'balanced',
              system: 'You are SpecNode Bug Triage Assistant. For each bug, provide: severity_adjustment (keep/raise/lower with reason), category (from: integration, test-gap, spec-ambiguity, regression, edge-case, estimation, tooling, performance), root_cause_proposal (2-3 sentences), fix_approach (1 sentence), affected_files (list). Respond with a JSON array matching input order.',
              user: JSON.stringify(input, null, 2),
            });

            // Parse JSON response [H:C3-8]
            let proposals: any[];
            try {
              const jsonStr = typeof response === 'string' ? response : response.text || response.content || '';
              const cleaned = jsonStr.replace(/```json?\s*([\s\S]*?)```/, '$1').trim();
              proposals = JSON.parse(cleaned);
            } catch {
              console.error(chalk.red('Failed to parse LLM triage response. The response was not valid JSON.'));
              continue;
            }

            for (let i = 0; i < Math.min(proposals.length, batch.length); i++) {
              const proposal = proposals[i];
              const bug = batch[i];
              console.log('');
              console.log(`${chalk.bold(bug.id)}: ${bug.title}`);
              console.log(`  Severity: ${bug.severity} -> ${proposal.severity_adjustment || 'keep'}`);
              console.log(`  Category: ${bug.category} -> ${proposal.category || bug.category}`);
              console.log(`  Root Cause Proposal: ${proposal.root_cause_proposal || '(none)'}`);
            }
          } catch (err) {
            console.error(chalk.red(`Triage batch failed: ${(err as Error).message}`));
          }
        }
      } finally {
        sm.close();
      }
    });
}

function registerLink(bugCmd: Command): void {
  bugCmd
    .command('link <id>')
    .description('Link a bug to a phase')
    .requiredOption('--phase <number>', 'Phase number to link', parseInt)
    .action(async (id: string, options) => {
      const { projectRoot, dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const resolver = new BugResolver(projectRoot, sm);
        const bugsOpenDir = join(projectRoot, '.planning', 'bugs', 'open');
        const bugFilePath = resolver.findBugFile(id, bugsOpenDir);
        if (!bugFilePath) {
          console.error(chalk.red(`Bug ${id} not found. Run 'sn bug list' to see open bugs.`));
          process.exit(1);
        }

        const parsed = resolver.parseBugFile(bugFilePath);
        if (!parsed) {
          console.error(chalk.red(`Failed to parse bug file for ${id}.`));
          process.exit(1);
        }

        const { frontmatter, body } = parsed;
        if (!frontmatter.linked_phases) frontmatter.linked_phases = [];
        if (!frontmatter.linked_phases.includes(options.phase)) {
          frontmatter.linked_phases.push(options.phase);
        }
        frontmatter.updated_at = new Date().toISOString();

        resolver.writeBugFile(bugFilePath, frontmatter, body);
        sm.insertBugTimelineEvent(id, `Linked to phase ${options.phase}`, 'manual');
        console.log(chalk.green(`Bug ${id} linked to phase ${options.phase}.`));
      } finally {
        sm.close();
      }
    });
}

function registerTrend(bugCmd: Command): void {
  bugCmd
    .command('trend')
    .description('Show cross-milestone bug trends')
    .option('--json', 'JSON output')
    .action(async (options) => {
      const { dbPath } = getContext();
      const sm = initStateManager(dbPath);
      try {
        const metrics = new BugMetrics(sm);
        const stats = metrics.getStats();

        if (options.json) {
          console.log(JSON.stringify(stats.by_milestone, null, 2));
        } else {
          console.log(metrics.renderTrends(stats));
        }
      } finally {
        sm.close();
      }
    });
}
