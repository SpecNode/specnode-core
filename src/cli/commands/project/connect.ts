/**
 * sn project connect — Interactive API key setup and connectivity verification.
 *
 * Detects which providers are configured in specnode.config.json, checks
 * whether their env vars exist in .env, and prompts interactively for any
 * that are missing. Saves captured keys to the project-local .env file.
 * Ensures .env is in .gitignore via ConfigManager.
 *
 * After saving, performs a quick connectivity check for each newly entered
 * key and prints a final summary of configured vs unconfigured providers.
 */

import 'dotenv/config';
import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'fs';
import { join } from 'path';
import pkgEnquirer from 'enquirer';
const { prompt } = pkgEnquirer;
import { generateText } from 'ai';
import { ConfigManager } from '../../../core/connectivity/ConfigManager.js';
import { maskKey } from '../../../core/connectivity/utils.js';
import { resolveModel } from '../../../core/connectivity/providers/index.js';
import type { TierModelEntry } from '../../../core/connectivity/types.js';
import type { ProviderName } from '../../../core/connectivity/types.js';
import { CredentialResolver } from '../../../core/connectivity/credential/CredentialResolver.js';
import { CredentialStore } from '../../../core/connectivity/credential/CredentialStore.js';
import { OAuthStubSource } from '../../../core/connectivity/credential/sources/OAuthStubSource.js';
import { CLISessionSource } from '../../../core/connectivity/credential/sources/CLISessionSource.js';
import { EnvVarSource } from '../../../core/connectivity/credential/sources/EnvVarSource.js';
import type { CredentialStatus } from '../../../core/connectivity/credential/types.js';

// ---------------------------------------------------------------------------
// Provider metadata
// ---------------------------------------------------------------------------

interface ProviderMeta {
  envVar: string;
  displayName: string;
  docUrl: string;
}

const PROVIDER_META: Record<string, ProviderMeta> = {
  openai: {
    envVar: 'OPENAI_API_KEY',
    displayName: 'OpenAI',
    docUrl: 'https://platform.openai.com/api-keys',
  },
  anthropic: {
    envVar: 'ANTHROPIC_API_KEY',
    displayName: 'Anthropic',
    docUrl: 'https://console.anthropic.com/settings/keys',
  },
  google: {
    envVar: 'GOOGLE_GENERATIVE_AI_KEY',
    displayName: 'Google Gemini',
    docUrl: 'https://aistudio.google.com/app/apikey',
  },
  ollama: {
    envVar: '', // Ollama is local — no key needed
    displayName: 'Ollama (local)',
    docUrl: 'https://ollama.com',
  },
};

// ---------------------------------------------------------------------------
// .env file helpers
// ---------------------------------------------------------------------------

/**
 * Reads existing .env key-value pairs from the project root.
 * Lines that start with # or are blank are ignored.
 * Returns a mutable map of KEY -> value.
 */
function readEnvFile(envPath: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!existsSync(envPath)) return map;

  const lines = readFileSync(envPath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx < 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    map.set(key, value);
  }
  return map;
}

/**
 * Writes key-value pairs to the .env file in the project root.
 * Preserves existing entries; updates the value if the key already exists.
 */
function upsertEnvFile(envPath: string, updates: Map<string, string>): void {
  if (updates.size === 0) return;

  let content = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';

  for (const [key, value] of updates) {
    const lineRegex = new RegExp(`^${key}=.*$`, 'm');
    const newLine = `${key}=${value}`;
    if (lineRegex.test(content)) {
      content = content.replace(lineRegex, newLine);
    } else {
      if (content && !content.endsWith('\n')) content += '\n';
      content += `${newLine}\n`;
    }
  }

  writeFileSync(envPath, content, 'utf8');
}

// ---------------------------------------------------------------------------
// Quick connectivity check
// ---------------------------------------------------------------------------

async function quickConnectivityCheck(entry: TierModelEntry, apiKey: string): Promise<boolean> {
  try {
    const model = resolveModel(entry, apiKey);
    await generateText({ model, prompt: 'ping', maxOutputTokens: 8, temperature: 0 });
    return true;
  } catch {
    return false;
  }
}

function createResolver(): CredentialResolver {
  const store = new CredentialStore();
  return new CredentialResolver([
    new OAuthStubSource(store),
    new CLISessionSource(),
    new EnvVarSource(),
  ]);
}

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

export function registerConnect(projectCmd: Command): void {
  projectCmd
    .command('connect')
    .description('Configure API keys for LLM providers and verify connectivity')
    .option('--status', 'Show credential status for all configured providers')
    .option('--reset <provider>', 'Remove stored credentials for a provider')
    .option('--dry-run', 'Show what the resolver would do without storing credentials')
    .action(async (options: { status?: boolean; reset?: string; dryRun?: boolean }) => {
      const projectRoot = process.cwd();
      const configManager = new ConfigManager(projectRoot);
      const envPath = join(projectRoot, '.env');

      // --status flag: display credential table and exit
      if (options.status) {
        const resolver = createResolver();
        const configManager2 = new ConfigManager();
        const tiers = configManager2.getTierModels();

        const providers = new Set<ProviderName>();
        for (const tier of Object.values(tiers)) {
          for (const entry of tier) {
            if (entry.provider !== 'ollama') {
              providers.add(entry.provider);
            }
          }
        }
        // Also check smart defaults
        for (const p of ['openai', 'anthropic', 'google'] as ProviderName[]) {
          providers.add(p);
        }

        const store = new CredentialStore();
        console.log(chalk.bold('\nCredential Status\n'));
        console.log(chalk.gray(`Storage backend: ${store.backendName()}\n`));
        console.log(
          chalk.gray('Provider'.padEnd(14)) +
          chalk.gray('Method'.padEnd(14)) +
          chalk.gray('Status'.padEnd(14)) +
          chalk.gray('Detail')
        );
        console.log(chalk.gray('\u2500'.repeat(56)));

        for (const provider of providers) {
          const status = await resolver.status(provider);
          const healthColor = status.health === 'valid' ? chalk.green
            : status.health === 'expiring' ? chalk.yellow
            : status.health === 'expired' ? chalk.red
            : chalk.gray;
          console.log(
            provider.padEnd(14) +
            (status.source === 'none' ? '\u2014' : status.source).padEnd(14) +
            healthColor(status.health.padEnd(14)) +
            status.detail
          );
        }
        console.log();
        return;
      }

      // --reset flag: remove stored credentials and exit
      if (options.reset) {
        const provider = options.reset as ProviderName;
        const store = new CredentialStore();
        const removed = store.remove(provider);
        if (removed) {
          console.log(chalk.green(`Credentials for ${provider} removed.`));
        } else {
          console.log(chalk.yellow(`No stored credentials found for ${provider}.`));
        }
        return;
      }

      // --dry-run flag: show resolution chain walkthrough and exit
      if (options.dryRun) {
        const store = new CredentialStore();
        const sources = [
          { name: 'OAuth token', source: new OAuthStubSource(store) },
          { name: 'CLI session', source: new CLISessionSource() },
          { name: 'Env var', source: new EnvVarSource() },
        ];

        const configManager3 = new ConfigManager();
        const tiers = configManager3.getTierModels();
        const providers = new Set<ProviderName>();
        for (const tier of Object.values(tiers)) {
          for (const entry of tier) {
            if (entry.provider !== 'ollama') providers.add(entry.provider);
          }
        }
        for (const p of ['openai', 'anthropic', 'google'] as ProviderName[]) {
          providers.add(p);
        }

        for (const provider of providers) {
          console.log(chalk.bold(`\nResolution chain for ${provider}:`));
          let resolved = false;
          for (let i = 0; i < sources.length; i++) {
            const { name, source } = sources[i];
            const result = await source.resolve(provider);
            const num = `  ${i + 1}.`;
            if (result) {
              console.log(chalk.green(`${num} ${name}: found (${maskKey(result.apiKey)})`));
              resolved = true;
              break;
            } else {
              console.log(chalk.gray(`${num} ${name}: not found`));
            }
          }
          if (!resolved) {
            console.log(chalk.gray(`  4. Manual prompt: would be triggered`));
          }
        }
        console.log();
        return;
      }

      console.log(chalk.bold('\nSpecNode Connect \u2014 API Key Setup\n'));

      // Auto-detect existing credentials
      const resolver = createResolver();

      // Build the list of unique providers from specnode.config.json
      const tierModels = configManager.getTierModels();

      // Smart defaults matching LLMRouter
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

      // Collect unique cloud providers (Ollama is skipped — local, no key)
      const seenProviders = new Set<string>();
      const providerEntries: Array<{ provider: string; entry: TierModelEntry }> = [];

      for (const models of Object.values(allTierModels)) {
        for (const entry of models) {
          if (entry.provider === 'ollama') continue; // local, no key needed
          if (!seenProviders.has(entry.provider)) {
            seenProviders.add(entry.provider);
            providerEntries.push({ provider: entry.provider, entry });
          }
        }
      }

      // Show auto-detection results
      for (const { provider } of providerEntries) {
        const status = await resolver.status(provider as ProviderName);
        if (status.health === 'valid' || status.health === 'expiring') {
          console.log(chalk.green(`  ${provider}: detected via ${status.source} \u2014 ${status.detail}`));
        }
      }

      if (providerEntries.length === 0) {
        console.log(chalk.yellow('No cloud providers configured. Only Ollama (local) is set up.\n'));
        return;
      }

      // Read existing .env to determine which keys are already set
      const existingEnv = readEnvFile(envPath);

      const newKeys = new Map<string, string>();
      const configuredProviders: string[] = [];
      const unconfiguredProviders: string[] = [];

      for (const { provider, entry } of providerEntries) {
        const meta = PROVIDER_META[provider];
        if (!meta?.envVar) continue;

        // Check env file first, then process.env (already loaded by dotenv/config)
        const existingValue = existingEnv.get(meta.envVar) || process.env[meta.envVar] || '';

        if (existingValue) {
          console.log(
            chalk.green(`  ${meta.displayName}: already configured`) +
            chalk.dim(` (${maskKey(existingValue)})`)
          );
          configuredProviders.push(provider);
          continue;
        }

        // Provider is missing — prompt for key
        console.log(chalk.dim(`\n  ${meta.displayName} API key not found.`));
        console.log(chalk.dim(`  Get yours at: ${meta.docUrl}\n`));

        let apiKey: string;

        try {
          const response = await prompt<{ apiKey: string }>({
            type: 'password',
            name: 'apiKey',
            message: `Enter your ${meta.displayName} API key (or press Enter to skip):`,
          });
          apiKey = (response.apiKey ?? '').trim();
        } catch {
          // User cancelled (Ctrl+C)
          console.log(chalk.yellow(`\n  Skipped ${meta.displayName}.\n`));
          unconfiguredProviders.push(provider);
          continue;
        }

        if (!apiKey) {
          console.log(chalk.yellow(`  Skipped ${meta.displayName}.`));
          unconfiguredProviders.push(provider);
          continue;
        }

        // Quick connectivity check
        process.stdout.write(chalk.dim(`  Verifying ${meta.displayName}...`));

        const ok = await quickConnectivityCheck(entry, apiKey);

        if (ok) {
          process.stdout.write(chalk.green(' connected\n'));
          newKeys.set(meta.envVar, apiKey);
          configuredProviders.push(provider);
        } else {
          process.stdout.write(chalk.red(' failed\n'));
          console.log(
            chalk.yellow(
              `  Key accepted but connectivity check failed. Saving anyway — try "sn util doctor" to diagnose.\n`
            )
          );
          newKeys.set(meta.envVar, apiKey);
          unconfiguredProviders.push(provider);
        }
      }

      // Save new keys to .env
      if (newKeys.size > 0) {
        upsertEnvFile(envPath, newKeys);
        // Ensure .env is gitignored
        configManager.ensureEnvGitignored();

        console.log(
          chalk.green(
            `\n  Saved ${newKeys.size} key(s) to .env and ensured .env is in .gitignore.\n`
          )
        );
      } else {
        console.log('');
      }

      // Final summary
      console.log(chalk.bold('Summary:'));

      // Always note Ollama as local
      const ollamaModels = Object.values(allTierModels).flat().filter(e => e.provider === 'ollama');
      if (ollamaModels.length > 0) {
        console.log(chalk.green(`  Ollama (local): no key required`));
      }

      for (const p of configuredProviders) {
        const meta = PROVIDER_META[p];
        console.log(chalk.green(`  ${meta?.displayName ?? p}: configured`));
      }
      for (const p of unconfiguredProviders) {
        const meta = PROVIDER_META[p];
        console.log(chalk.yellow(`  ${meta?.displayName ?? p}: not configured`));
      }

      console.log('');

      if (unconfiguredProviders.length > 0) {
        console.log(
          chalk.dim(
            `  Re-run "sn project connect" to configure remaining providers, or "sn util doctor" to check connectivity.\n`
          )
        );
      } else {
        console.log(
          chalk.green('  All providers configured. Run "sn util doctor" to verify connectivity.\n')
        );
      }
    });
}
