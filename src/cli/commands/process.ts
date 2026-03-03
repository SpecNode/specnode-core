/**
 * sn process — Process workflow management.
 *
 * Subcommands:
 *   sn process create <name> --description <desc>  — Create a new process workflow
 *   sn process resume <name> [--force] [--skip-step <ids>]  — Resume/execute a process
 *   sn process status [name]  — Show process status
 *   sn process list [--json]  — List all process workflows
 *
 * [H:C1-6] Exported as default function processCmd(program: Command): void
 */

import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { ManifestBuilder } from '../../core/process/ManifestBuilder.js';
import { IntentParser } from '../../core/process/IntentParser.js';
import { ToolMatcher } from '../../core/process/ToolMatcher.js';
import { ProcessExecutor } from '../../core/process/ProcessExecutor.js';
import type { ToolCaller, ProgressReporter } from '../../core/process/ProcessExecutor.js';
import { ProcessSheetRenderer } from '../../core/process/ProcessSheetRenderer.js';
import { PROCESS_NAME_REGEX, slugifyProcessName } from '../../core/process/types.js';
import type { ProcessManifest, ProcessStep } from '../../core/process/types.js';
import type { AdaptedTool } from '../../core/connectivity/mcp/ToolAdapter.js';

export default function processCmd(program: Command): void {
  const processCommand = program
    .command('process')
    .description('Process workflow management');

  registerCreate(processCommand);
  registerResume(processCommand);
  registerStatus(processCommand);
  registerList(processCommand);
}

// ---------------------------------------------------------------------------
// sn process create
// ---------------------------------------------------------------------------

function registerCreate(parent: Command): void {
  parent
    .command('create')
    .argument('<name>', 'Process name (slug format)')
    .option('--description <desc>', 'Natural language workflow description')
    .option('--auto-approve', 'Skip approval prompt and save immediately')
    .description('Create a new process workflow from natural language')
    .action(async (name: string, opts: { description?: string; autoApprove?: boolean }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let mcpManagerRef: any = null;
      try {
        // Validate name
        const slug = slugifyProcessName(name);
        if (!PROCESS_NAME_REGEX.test(slug)) {
          console.error(chalk.red(`Error: Invalid process name "${name}". Must be 2-60 chars, lowercase alphanumeric with hyphens.`));
          process.exitCode = 1;
          return;
        }

        if (!opts.description) {
          console.error(chalk.red('Error: --description is required.'));
          process.exitCode = 1;
          return;
        }

        // Load config and connect MCP servers
        const { ConfigManager } = await import('../../core/connectivity/ConfigManager.js');
        const configManager = new ConfigManager(process.cwd());
        const servers = configManager.getMcpServers();

        if (Object.keys(servers).length === 0) {
          console.error(chalk.red('Error: No MCP servers configured.'));
          console.log(chalk.gray("See 'sn doctor --mcp' for help."));
          process.exitCode = 1;
          return;
        }

        const { MCPClientManager } = await import('../../core/connectivity/mcp/MCPClientManager.js');
        const mcpManager = MCPClientManager.getInstance();
        mcpManagerRef = mcpManager;
        await mcpManager.connectAll(servers);

        // Build server tool map
        const serverToolMap = new Map<string, AdaptedTool[]>();
        for (const serverName of Object.keys(servers)) {
          try {
            const tools = mcpManager.getServerTools(serverName);
            serverToolMap.set(serverName, tools);
          } catch {
            // Server may have failed to connect — skip
          }
        }

        if (serverToolMap.size === 0) {
          console.error(chalk.red('Error: No MCP servers connected successfully.'));
          process.exitCode = 1;
          return;
        }

        // Check if manifest already exists
        const manifestBuilder = new ManifestBuilder();
        if (manifestBuilder.manifestExists(slug)) {
          console.error(chalk.red(`Error: Process "${slug}" already exists.`));
          process.exitCode = 1;
          return;
        }

        // Parse intent via LLM
        console.log(chalk.cyan('Parsing workflow intent...'));
        const { LLMRouter } = await import('../../core/connectivity/LLMRouter.js');
        const dbPath = path.join(process.cwd(), '.specnode', 'state.db');
        const { StateManager } = await import('../../core/StateManager.js');
        const sm = new StateManager(dbPath);
        sm.initialize();
        const router = new LLMRouter({ configManager });

        const parser = new IntentParser(router);
        const intent = await parser.parseIntent(opts.description, serverToolMap);

        // Match tools
        const matcher = new ToolMatcher();
        const matches = matcher.matchTools(intent.steps, serverToolMap);
        const stats = ToolMatcher.summarize(matches);
        console.log(chalk.green(`Matched ${stats.matched}/${stats.total} tools (${Math.round(stats.matchRate * 100)}%)`));

        // Build manifest
        const manifest = manifestBuilder.buildManifest(slug, intent.description, matches);

        // Render process sheet
        const renderer = new ProcessSheetRenderer();
        const sheet = renderer.render(manifest);
        console.log('\n' + sheet);

        // Approval
        if (!opts.autoApprove) {
          try {
            const { default: Enquirer } = await import('enquirer');
            const enquirer = new Enquirer();
            const response = await enquirer.prompt({
              type: 'confirm',
              name: 'approved',
              message: 'Save this process workflow?',
              initial: true,
            }) as { approved: boolean };
            if (!response.approved) {
              console.log(chalk.yellow('Process creation cancelled.'));
              return;
            }
          } catch {
            // enquirer import failed or user cancelled
            console.log(chalk.yellow('Process creation cancelled.'));
            return;
          }
        }

        // Persist manifest
        const manifestPath = manifestBuilder.writeManifest(manifest);
        const sheetPath = renderer.writeSheet(manifest);
        console.log(chalk.green(`Process manifest saved: ${manifestPath}`));
        console.log(chalk.green(`Process sheet saved: ${sheetPath}`));

        // Advisory SQLite recording [H:C3-7]
        try {
          const { randomUUID } = await import('node:crypto');
          if (existsSync(dbPath)) {
            sm.insertProcessWorkflow({
              id: randomUUID(),
              name: slug,
              status: 'pending',
              step_count: manifest.steps.length,
              completed_count: 0,
              manifest_path: manifestPath,
            });
          }
        } catch {
          // Advisory — do not fail the command
        }

        sm.close();
      } catch (err) {
        console.error(chalk.red(`Error: ${(err as Error).message}`));
        process.exitCode = 1;
      } finally {
        // [H:C3-6] Always disconnect MCP servers
        if (mcpManagerRef) {
          try { await mcpManagerRef.disconnectAll(); } catch { /* best effort */ }
        }
      }
    });
}

// ---------------------------------------------------------------------------
// sn process resume
// ---------------------------------------------------------------------------

function registerResume(parent: Command): void {
  parent
    .command('resume')
    .argument('<name>', 'Process name to resume/execute')
    .option('--force', 'Force restart from beginning')
    .option('--skip-step <ids...>', 'Step IDs to skip')
    .description('Resume or execute a process workflow')
    .action(async (name: string, opts: { force?: boolean; skipStep?: string[] }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let mcpManagerRef: any = null;
      try {
        const manifestBuilder = new ManifestBuilder();
        const manifest = manifestBuilder.readManifest(name);
        if (!manifest) {
          console.error(chalk.red(`Error: Process "${name}" not found.`));
          process.exitCode = 1;
          return;
        }

        if (opts.force) {
          for (const step of manifest.steps) {
            step.status = 'pending';
            step.started_at = null;
            step.completed_at = null;
            step.output = null;
            step.output_file = null;
            step.error = null;
          }
          manifest.status = 'pending';
        }

        // Connect MCP servers
        const { ConfigManager } = await import('../../core/connectivity/ConfigManager.js');
        const configManager = new ConfigManager(process.cwd());
        const servers = configManager.getMcpServers();

        const { MCPClientManager } = await import('../../core/connectivity/mcp/MCPClientManager.js');
        const mcpManager = MCPClientManager.getInstance();
        mcpManagerRef = mcpManager;
        await mcpManager.connectAll(servers);

        const skipStepIds = opts.skipStep ? new Set(opts.skipStep) : undefined;

        const toolCaller: ToolCaller = {
          callTool: (serverName: string, toolName: string, args: Record<string, unknown>) =>
            mcpManager.callTool(serverName, toolName, args),
        };

        const renderer = new ProcessSheetRenderer();
        const reporter: ProgressReporter = {
          onStepStart: (step: ProcessStep, i: number, total: number) => {
            console.log(chalk.cyan(`[${i + 1}/${total}] Running: ${step.name} (${step.tool}@${step.server})...`));
          },
          onStepComplete: (step: ProcessStep, i: number, total: number) => {
            console.log(chalk.green(`[${i + 1}/${total}] Complete: ${step.name}`));
          },
          onStepFailed: (step: ProcessStep, _i: number, _total: number, error: string) => {
            console.error(chalk.red(`Failed: ${step.name} — ${error}`));
          },
          onProcessComplete: (m: ProcessManifest) => {
            console.log('\n' + chalk.green('Process completed successfully!'));
            console.log(renderer.renderStatus(m));
          },
          onProcessFailed: (m: ProcessManifest, failedStep: ProcessStep) => {
            console.error(chalk.red(`\nProcess failed at step ${failedStep.id}: ${failedStep.name}`));
            console.log(renderer.renderStatus(m));
          },
        };

        const executor = new ProcessExecutor(manifestBuilder, toolCaller, undefined, reporter);
        await executor.execute(manifest, skipStepIds);

        // Update SQLite record
        try {
          const dbPath = path.join(process.cwd(), '.specnode', 'state.db');
          if (existsSync(dbPath)) {
            const { StateManager } = await import('../../core/StateManager.js');
            const sm = new StateManager(dbPath);
            sm.initialize();
            const completedCount = manifest.steps.filter((s) => s.status === 'complete').length;
            sm.updateProcessWorkflowStatus(name, manifest.status, completedCount);
            sm.close();
          }
        } catch {
          // Advisory
        }
      } catch (err) {
        console.error(chalk.red(`Error: ${(err as Error).message}`));
        process.exitCode = 1;
      } finally {
        if (mcpManagerRef) {
          try { await mcpManagerRef.disconnectAll(); } catch { /* best effort */ }
        }
      }
    });
}

// ---------------------------------------------------------------------------
// sn process status
// ---------------------------------------------------------------------------

function registerStatus(parent: Command): void {
  parent
    .command('status')
    .argument('[name]', 'Process name (optional — shows all if omitted)')
    .description('Show process workflow status')
    .action(async (name?: string) => {
      try {
        const manifestBuilder = new ManifestBuilder();
        const renderer = new ProcessSheetRenderer();

        if (name) {
          const manifest = manifestBuilder.readManifest(name);
          if (!manifest) {
            console.error(chalk.red(`Error: Process "${name}" not found.`));
            process.exitCode = 1;
            return;
          }
          console.log(renderer.renderStatus(manifest));
        } else {
          const names = manifestBuilder.listManifests();
          if (names.length === 0) {
            console.log(chalk.yellow('No process workflows found.'));
            return;
          }
          for (const n of names) {
            const manifest = manifestBuilder.readManifest(n);
            if (manifest) {
              console.log(renderer.renderStatus(manifest));
              console.log('');
            }
          }
        }
      } catch (err) {
        console.error(chalk.red(`Error: ${(err as Error).message}`));
        process.exitCode = 1;
      }
    });
}

// ---------------------------------------------------------------------------
// sn process list
// ---------------------------------------------------------------------------

function registerList(parent: Command): void {
  parent
    .command('list')
    .option('--json', 'Output as JSON')
    .description('List all process workflows')
    .action(async (opts: { json?: boolean }) => {
      try {
        const manifestBuilder = new ManifestBuilder();
        const names = manifestBuilder.listManifests();

        if (names.length === 0) {
          if (opts.json) {
            console.log(JSON.stringify([]));
          } else {
            console.log(chalk.yellow('No process workflows found.'));
          }
          return;
        }

        const manifests = names.map((n) => manifestBuilder.readManifest(n)).filter(Boolean);

        if (opts.json) {
          const data = manifests.map((m) => ({
            name: m!.name,
            status: m!.status,
            steps: m!.steps.length,
            completed: m!.steps.filter((s) => s.status === 'complete').length,
            created_at: m!.created_at,
          }));
          console.log(JSON.stringify(data, null, 2));
        } else {
          const table = new Table({
            head: ['Name', 'Status', 'Steps', 'Completed', 'Created'],
            colWidths: [30, 15, 10, 12, 25],
          });
          for (const m of manifests) {
            if (!m) continue;
            const completed = m.steps.filter((s) => s.status === 'complete').length;
            table.push([m.name, m.status, m.steps.length, completed, m.created_at]);
          }
          console.log(table.toString());
        }
      } catch (err) {
        console.error(chalk.red(`Error: ${(err as Error).message}`));
        process.exitCode = 1;
      }
    });
}
