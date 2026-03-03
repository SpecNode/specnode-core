/**
 * sn util doctor — Connectivity and performance diagnostics.
 *
 * Iterates through all configured providers in specnode.config.json, sends a
 * minimal "ping" prompt to each model, measures latency, and reports quota
 * info parsed from response headers.
 *
 * Hard Error: any configured provider whose API key is missing will cause
 * the command to exit with a non-zero code after reporting all results.
 */

import 'dotenv/config';
import { accessSync, constants, existsSync } from 'fs';
import { join } from 'path';
import { Command } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { generateText } from 'ai';
import { ConfigManager } from '../../../core/connectivity/ConfigManager.js';
import { LLMRouter } from '../../../core/connectivity/LLMRouter.js';
import { maskKey, parseQuotaHeaders } from '../../../core/connectivity/utils.js';
import { StateManager } from '../../../core/StateManager.js';
import { VectorStore } from '../../../core/memory/VectorStore.js';
import { MapperEngine } from '../../../core/mapper/MapperEngine.js';
import { DriftDetector } from '../../../core/docs/DriftDetector.js';
import {
  createOllamaProvider,
  createOpenAIProvider,
  createAnthropicProvider,
  createGoogleProvider,
  resolveModel,
} from '../../../core/connectivity/providers/index.js';
import type { TierModelEntry } from '../../../core/connectivity/types.js';
import type { ProviderName } from '../../../core/connectivity/types.js';
import { CredentialResolver } from '../../../core/connectivity/credential/CredentialResolver.js';
import { CredentialStore } from '../../../core/connectivity/credential/CredentialStore.js';
import { OAuthStubSource } from '../../../core/connectivity/credential/sources/OAuthStubSource.js';
import { CLISessionSource } from '../../../core/connectivity/credential/sources/CLISessionSource.js';
import { EnvVarSource } from '../../../core/connectivity/credential/sources/EnvVarSource.js';
import { checkFrameworkDocs } from './doctor.framework.js';
import type { FrameworkCheckResult } from './doctor.framework.js';

// ---------------------------------------------------------------------------
// ENV var names per provider
// ---------------------------------------------------------------------------

const PROVIDER_ENV_VARS: Record<string, string> = {
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  google: 'GOOGLE_GENERATIVE_AI_KEY',
  ollama: '', // Ollama is local — no key required
};

// ---------------------------------------------------------------------------
// Doctor result row
// ---------------------------------------------------------------------------

interface DoctorResult {
  tier: number;
  label: string;
  provider: string;
  modelId: string;
  keyMasked: string;
  status: 'OK' | 'ERROR' | 'NO KEY';
  latencyMs: number | null;
  quotaRemaining: string;
  quotaReset: string;
  error?: string;
}

// ---------------------------------------------------------------------------
// MCP result row
// ---------------------------------------------------------------------------

interface McpDoctorResult {
  serverName: string;
  command: string;
  status: 'OK' | 'MISSING';
  error?: string;
}

/**
 * Lazily checks whether an MCP server's executable exists and is accessible.
 * Uses accessSync (no process spawn) to prevent slow startup during doctor.
 *
 * For commands like "npx" or "node", we rely on them being on PATH.
 * For absolute paths, we check file existence + executable bit directly.
 */
function checkMcpExecutable(command: string): McpDoctorResult['status'] {
  try {
    accessSync(command, constants.F_OK | constants.X_OK);
    return 'OK';
  } catch {
    // Not an absolute path — check if it's on PATH via which/where
    // We do this by looking through PATH entries for the command
    const pathEnv = process.env.PATH ?? '';
    const separator = process.platform === 'win32' ? ';' : ':';
    const extensions = process.platform === 'win32'
      ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT').split(';')
      : [''];

    for (const dir of pathEnv.split(separator)) {
      if (!dir) continue;
      for (const ext of extensions) {
        const fullPath = `${dir}/${command}${ext}`;
        try {
          accessSync(fullPath, constants.F_OK | constants.X_OK);
          return 'OK';
        } catch {
          // Not in this dir — continue searching
        }
      }
    }

    return 'MISSING';
  }
}

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

export function registerDoctor(utilCmd: Command): void {
  utilCmd
    .command('doctor')
    .description('Check connectivity and performance for all configured providers')
    .option('--tier <number>', 'Check only a specific tier (1, 2, or 3)')
    .option('--rebuild-vectors', 'Rebuild vector embeddings from SQLite wave_summaries')
    .option('--framework', 'Validate framework documentation alignment')
    .action(async (options: { tier?: string; rebuildVectors?: boolean; framework?: boolean }) => {
      const configManager = new ConfigManager();
      const tierModels = configManager.getTierModels();

      // Smart defaults matching LLMRouter (Tier 1 = Ollama, Tier 2 = OpenAI, Tier 3 = Anthropic)
      const DEFAULT_MODELS: Record<number, TierModelEntry[]> = {
        1: [{ modelId: 'llama3', provider: 'ollama', label: 'Ollama llama3 (local)' }],
        2: [{ modelId: 'gpt-4o-mini', provider: 'openai', label: 'OpenAI gpt-4o-mini' }],
        3: [{ modelId: 'claude-3-5-sonnet-latest', provider: 'anthropic', label: 'Anthropic claude-3-5-sonnet-latest' }],
      };

      const configTiers = tierModels as Record<number, TierModelEntry[]>;
      const allTierModels: Record<number, TierModelEntry[]> = {
        ...DEFAULT_MODELS,
        ...configTiers,
      };

      // Filter by --tier flag if provided
      const filterTier = options.tier ? Number(options.tier) : null;
      const tiersToCheck = filterTier
        ? Object.entries(allTierModels).filter(([t]) => Number(t) === filterTier)
        : Object.entries(allTierModels);

      if (tiersToCheck.length === 0) {
        console.error(chalk.red(`No providers configured${filterTier ? ` for tier ${filterTier}` : ''}.`));
        process.exit(1);
      }

      console.log(chalk.bold('\nSpecNode Doctor — Connectivity Diagnostics\n'));
      console.log(chalk.dim(`Config: ${configManager.getConfigFilePath()}`));
      console.log(chalk.dim(`Budget: $${configManager.getBudgetUsd().toFixed(2)} USD\n`));

      const results: DoctorResult[] = [];
      let hasKeyError = false;

      for (const [tierStr, models] of tiersToCheck) {
        const tier = Number(tierStr);
        for (const entry of models) {
          const envVar = PROVIDER_ENV_VARS[entry.provider] ?? '';
          const apiKey = envVar ? (process.env[envVar] ?? '') : '';

          // Hard Error: missing API key for cloud providers
          if (envVar && !apiKey) {
            hasKeyError = true;
            results.push({
              tier,
              label: entry.label,
              provider: entry.provider,
              modelId: entry.modelId,
              keyMasked: 'MISSING',
              status: 'NO KEY',
              latencyMs: null,
              quotaRemaining: 'N/A',
              quotaReset: 'N/A',
              error: `Missing env var: ${envVar}`,
            });
            continue;
          }

          // Show masked key (empty string for Ollama)
          const keyMasked = apiKey ? maskKey(apiKey) : '(local)';

          // Real completion test
          process.stdout.write(
            chalk.dim(`  Testing ${entry.label}...`)
          );

          try {
            const model = resolveModel(entry);
            const start = performance.now();

            const result = await generateText({
              model,
              prompt: 'ping',
              maxOutputTokens: 8,
              temperature: 0,
            });

            const latencyMs = Math.round(performance.now() - start);

            // Parse quota headers from response metadata if available
            // The Vercel AI SDK v6 does not directly expose response headers
            // through generateText. We default to N/A and use what we have.
            const rawHeaders: Record<string, string> =
              (result as unknown as { rawResponse?: { headers?: Record<string, string> } })
                ?.rawResponse?.headers ?? {};

            const quota = parseQuotaHeaders(rawHeaders);

            process.stdout.write(chalk.green(' OK\n'));

            results.push({
              tier,
              label: entry.label,
              provider: entry.provider,
              modelId: entry.modelId,
              keyMasked,
              status: 'OK',
              latencyMs,
              quotaRemaining: quota.remaining,
              quotaReset: quota.reset,
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            // Mask any leaked keys in error messages
            const safeMag = msg.replace(/sk-[A-Za-z0-9]{4,}/g, 'sk-***');

            process.stdout.write(chalk.red(' FAILED\n'));

            results.push({
              tier,
              label: entry.label,
              provider: entry.provider,
              modelId: entry.modelId,
              keyMasked,
              status: 'ERROR',
              latencyMs: null,
              quotaRemaining: 'N/A',
              quotaReset: 'N/A',
              error: safeMag.slice(0, 120),
            });
          }
        }
      }

      // ---------------------------------------------------------------------------
      // Results table
      // ---------------------------------------------------------------------------

      // ---------------------------------------------------------------------------
      // MCP server checks (lazy executable validation — no process spawn)
      // ---------------------------------------------------------------------------

      const mcpServers = configManager.getMcpServers();
      const mcpResults: McpDoctorResult[] = [];

      for (const [serverName, serverConfig] of Object.entries(mcpServers)) {
        const status = checkMcpExecutable(serverConfig.command);
        mcpResults.push({
          serverName,
          command: serverConfig.command,
          status,
          error: status === 'MISSING' ? `Executable not found: ${serverConfig.command}` : undefined,
        });
      }

      console.log('');

      const table = new Table({
        head: [
          chalk.white('Tier'),
          chalk.white('Provider / Model'),
          chalk.white('API Key'),
          chalk.white('Status'),
          chalk.white('Latency'),
          chalk.white('Quota Left'),
          chalk.white('Quota Reset'),
        ],
        colWidths: [6, 38, 16, 10, 10, 12, 16],
        wordWrap: true,
      });

      for (const r of results) {
        const statusCell =
          r.status === 'OK'
            ? chalk.green('OK')
            : r.status === 'NO KEY'
              ? chalk.yellow('NO KEY')
              : chalk.red('ERROR');

        const latencyCell =
          r.latencyMs !== null ? `${r.latencyMs}ms` : chalk.dim('—');

        table.push([
          String(r.tier),
          `${r.label}\n${chalk.dim(r.modelId)}`,
          r.keyMasked,
          statusCell,
          latencyCell,
          r.quotaRemaining,
          r.quotaReset,
        ]);

        if (r.error) {
          table.push([
            '',
            { colSpan: 6, content: chalk.red(`  Error: ${r.error}`) },
          ]);
        }
      }

      console.log(table.toString());

      // ---------------------------------------------------------------------------
      // MCP servers table (if any are configured)
      // ---------------------------------------------------------------------------

      if (mcpResults.length > 0) {
        console.log(chalk.bold('\nMCP Servers\n'));

        const mcpTable = new Table({
          head: [
            chalk.white('Server'),
            chalk.white('Command'),
            chalk.white('Status'),
          ],
          colWidths: [20, 40, 10],
          wordWrap: true,
        });

        for (const r of mcpResults) {
          const statusCell = r.status === 'OK' ? chalk.green('OK') : chalk.red('MISSING');
          mcpTable.push([r.serverName, r.command, statusCell]);
          if (r.error) {
            mcpTable.push([{ colSpan: 3, content: chalk.red(`  ${r.error}`) }]);
          }
        }

        console.log(mcpTable.toString());
      }

      // ---------------------------------------------------------------------------
      // Context Compression checks (Phase 11)
      // ---------------------------------------------------------------------------

      console.log(chalk.bold('\nContext Compression\n'));

      const ccTable = new Table({
        head: [chalk.white('Check'), chalk.white('Status'), chalk.white('Details')],
        colWidths: [25, 12, 40],
        wordWrap: true,
      });

      // 1. LanceDB Binary
      let lanceDbStatus = 'UNAVAILABLE';
      try {
        // @ts-ignore — dynamic optional import
        await import('@lancedb/lancedb');
        lanceDbStatus = 'OK';
      } catch { /* unavailable */ }
      ccTable.push([
        'LanceDB Binary',
        lanceDbStatus === 'OK' ? chalk.green('OK') : chalk.yellow('UNAVAILABLE'),
        lanceDbStatus === 'OK' ? 'Dynamic import succeeded' : 'SQLite fallback will be used',
      ]);

      // 2. Vector Directory
      const vectorDir = join(process.cwd(), '.specnode', 'vector');
      const vectorDirExists = existsSync(vectorDir);
      ccTable.push([
        'Vector Directory',
        vectorDirExists ? chalk.green('OK') : chalk.yellow('MISSING'),
        vectorDirExists ? vectorDir : 'Created on first run',
      ]);

      // 3. wave_summaries Table + row count
      const dbPath = join(process.cwd(), '.specnode', 'state.db');
      let waveSummaryStatus = 'NO DB';
      let waveSummaryDetails = 'No state.db found';
      if (existsSync(dbPath)) {
        try {
          const sm = new StateManager(dbPath);
          sm.initialize();
          const count = sm.getWaveSummaryCount();
          waveSummaryStatus = 'OK';
          waveSummaryDetails = `${count} row(s)`;
          sm.close();
        } catch (err) {
          waveSummaryStatus = 'ERROR';
          waveSummaryDetails = err instanceof Error ? err.message.slice(0, 60) : 'Unknown error';
        }
      }
      ccTable.push([
        'wave_summaries Table',
        waveSummaryStatus === 'OK' ? chalk.green('OK') : chalk.yellow(waveSummaryStatus),
        waveSummaryDetails,
      ]);

      // 4. Embedding Dimensions
      let embDimStatus = 'NOT SET';
      let embDimDetails = 'No embeddings generated yet';
      if (existsSync(dbPath)) {
        try {
          const sm = new StateManager(dbPath);
          sm.initialize();
          const dim = sm.getMapperState('embedding_dim');
          if (dim) {
            embDimStatus = 'OK';
            embDimDetails = `${dim} dimensions`;
          }
          sm.close();
        } catch { /* non-fatal */ }
      }
      ccTable.push([
        'Embedding Dimensions',
        embDimStatus === 'OK' ? chalk.green('OK') : chalk.dim(embDimStatus),
        embDimDetails,
      ]);

      console.log(ccTable.toString());

      // Handle --rebuild-vectors flag
      if (options.rebuildVectors) {
        console.log(chalk.bold('\nRebuilding vectors from SQLite...\n'));
        if (!existsSync(dbPath)) {
          console.error(chalk.red('No state.db found. Nothing to rebuild.'));
        } else {
          const sm = new StateManager(dbPath);
          sm.initialize();
          const llmRouter = new LLMRouter();
          const vs = new VectorStore({ vectorDir, stateManager: sm, llmRouter });
          await vs.initialize();
          const result = await vs.rebuild();
          console.log(chalk.green(`Rebuild complete: ${result.rebuilt} rebuilt, ${result.skipped} skipped.`));
          sm.close();
        }
      }

      // --- Credential Health ---
      try {
        const uniqueProviders = new Set<ProviderName>();
        for (const [, models] of tiersToCheck) {
          for (const entry of models) {
            if (entry.provider !== 'ollama') {
              uniqueProviders.add(entry.provider as ProviderName);
            }
          }
        }

        console.log(chalk.bold('\nCredentials'));
        try {
          const credStore = new CredentialStore();
          console.log(chalk.gray(`  Backend: ${credStore.backendName()}`));
          const credResolver = new CredentialResolver([
            new OAuthStubSource(credStore),
            new CLISessionSource(),
            new EnvVarSource(),
          ]);

          for (const provider of uniqueProviders) {
            const status = await credResolver.status(provider);
            const icon = status.health === 'valid' ? chalk.green('[PASS]')
              : status.health === 'expiring' ? chalk.yellow('[WARN]')
              : status.health === 'not_found' ? chalk.gray('[SKIP]')
              : chalk.red('[FAIL]');
            const sourceStr = status.source === 'none' ? '\u2014' : status.source;
            console.log(`  ${provider.padEnd(14)} ${sourceStr.padEnd(14)} ${status.detail.padEnd(30)} ${icon}`);
          }
        } catch {
          console.log(chalk.dim('  credentials: skipped (credential check failed)'));
        }
      } catch {
        console.log(chalk.dim('  credentials: skipped (credential check failed)'));
      }

      // --- Documentation Freshness ---
      console.log(chalk.bold('\nDocumentation'));
      try {
        const docDbPath = join(process.cwd(), '.specnode', 'state.db');
        const docSm = new StateManager(docDbPath);
        docSm.initialize();
        const docMe = new MapperEngine(docSm, process.cwd());
        await docMe.sync();
        const docEntries = docMe.getEntries();
        const docDd = new DriftDetector(docSm, process.cwd());
        const docDrift = docDd.detect(docEntries);
        docSm.close();

        if (!docDrift.hasDrift) {
          console.log(chalk.green('  docs: fresh'));
        } else {
          console.log(chalk.yellow(`  docs: stale (${docDrift.modules.length} modules changed)`));
          console.log(chalk.dim('  Run "sn util manual check" for details'));
        }
      } catch {
        console.log(chalk.dim('  docs: skipped (run "sn util manual generate" first)'));
      }

      // --- Framework Documentation ---
      const runFrameworkChecks = options.framework || !options.tier;
      if (runFrameworkChecks) {
        console.log(chalk.bold('\nFramework Documentation\n'));

        const fwTable = new Table({
          head: [chalk.white('Check'), chalk.white('Status'), chalk.white('Details')],
          colWidths: [25, 12, 40],
          wordWrap: true,
        });

        const fwResults = checkFrameworkDocs(process.cwd());
        let hasFrameworkFail = false;

        for (const r of fwResults) {
          const statusCell =
            r.status === 'PASS' ? chalk.green('PASS')
            : r.status === 'WARN' ? chalk.yellow('WARN')
            : chalk.red('FAIL');

          if (r.status === 'FAIL') hasFrameworkFail = true;

          fwTable.push([r.check, statusCell, r.details]);
        }

        console.log(fwTable.toString());

        if (hasFrameworkFail) hasKeyError = true;
      }

      console.log('');

      // Summary line
      const okCount = results.filter(r => r.status === 'OK').length;
      const errCount = results.filter(r => r.status === 'ERROR').length;
      const noKeyCount = results.filter(r => r.status === 'NO KEY').length;
      const mcpMissingCount = mcpResults.filter(r => r.status === 'MISSING').length;

      if (hasKeyError || errCount > 0 || mcpMissingCount > 0) {
        const parts: string[] = [
          `${okCount} OK`,
          `${errCount} error(s)`,
          `${noKeyCount} missing key(s)`,
        ];
        if (mcpResults.length > 0) {
          parts.push(`${mcpResults.length - mcpMissingCount}/${mcpResults.length} MCP server(s) available`);
        }
        console.log(chalk.red(`Diagnostics complete: ${parts.join(', ')}.`));
        if (noKeyCount > 0) {
          console.log(chalk.yellow(`  Run "sn project connect" to configure missing API keys.\n`));
        }
        if (mcpMissingCount > 0) {
          console.log(chalk.yellow(`  Install missing MCP server executables or check your PATH.\n`));
        }
        process.exit(1);
      } else {
        const mcpSummary = mcpResults.length > 0
          ? `, ${mcpResults.length}/${mcpResults.length} MCP server(s) available`
          : '';
        console.log(
          chalk.green(
            `Diagnostics complete: ${okCount}/${results.length} provider(s) healthy${mcpSummary}.\n`
          )
        );
      }
    });
}
