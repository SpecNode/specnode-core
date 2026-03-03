/**
 * sn setup — First-run setup wizard for SpecNode.
 *
 * Walks the user through provider selection, API key entry, connectivity
 * validation, profile configuration, and budget cap setting.
 *
 * Interactive mode:  sn setup
 * Non-interactive:   sn setup --provider openai --key sk-... --profile balanced --budget 15
 * Status display:    sn setup --status
 *
 * Credentials are stored via CredentialStore (platform-native or AES-256-GCM
 * encrypted file at ~/.specnode/credentials.enc), NOT plain-text .env.
 */

import 'dotenv/config';
import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync, writeFileSync, readFileSync } from 'fs';
import { join } from 'path';
import { generateText } from 'ai';
import pkgEnquirer from 'enquirer';
const { prompt } = pkgEnquirer;
import { CredentialStore } from '../../core/connectivity/credential/CredentialStore.js';
import { resolveModel } from '../../core/connectivity/providers/index.js';
import { maskKey } from '../../core/connectivity/utils.js';
import type { ProviderName } from '../../core/connectivity/types.js';
import type { TierModelEntry } from '../../core/connectivity/types.js';

// ---------------------------------------------------------------------------
// Provider metadata
// ---------------------------------------------------------------------------

interface ProviderMeta {
  envVar: string;
  displayName: string;
  docUrl: string;
  models: Array<{ tier: number; modelId: string; label: string }>;
}

export const PROVIDER_META: Record<string, ProviderMeta> = {
  openai: {
    envVar: 'OPENAI_API_KEY',
    displayName: 'OpenAI',
    docUrl: 'https://platform.openai.com/api-keys',
    models: [{ tier: 2, modelId: 'gpt-4o-mini', label: 'GPT-4o Mini' }],
  },
  anthropic: {
    envVar: 'ANTHROPIC_API_KEY',
    displayName: 'Anthropic',
    docUrl: 'https://console.anthropic.com/settings/keys',
    models: [{ tier: 3, modelId: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet' }],
  },
  google: {
    envVar: 'GOOGLE_GENERATIVE_AI_KEY',
    displayName: 'Google Gemini',
    docUrl: 'https://aistudio.google.com/app/apikey',
    models: [{ tier: 3, modelId: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' }],
  },
  ollama: {
    envVar: '',
    displayName: 'Ollama (local)',
    docUrl: 'https://ollama.com',
    models: [{ tier: 1, modelId: 'llama3', label: 'Llama 3 (local)' }],
  },
};

// ---------------------------------------------------------------------------
// Profile presets
// ---------------------------------------------------------------------------

interface ProfilePreset {
  description: string;
  providers: string[];
  budget: number;
  tiers: Record<string, Array<{ modelId: string; provider: string; label: string }>>;
}

export const PROFILE_PRESETS: Record<string, ProfilePreset> = {
  minimal: {
    description: 'Ollama only (local, free, private)',
    providers: ['ollama'],
    budget: 0,
    tiers: {
      '1': [{ modelId: 'llama3', provider: 'ollama', label: 'Ollama llama3 (local)' }],
    },
  },
  balanced: {
    description: 'Ollama + OpenAI + Anthropic (recommended)',
    providers: ['ollama', 'openai', 'anthropic'],
    budget: 10,
    tiers: {
      '1': [{ modelId: 'llama3', provider: 'ollama', label: 'Ollama llama3 (local)' }],
      '2': [{ modelId: 'gpt-4o-mini', provider: 'openai', label: 'OpenAI gpt-4o-mini' }],
      '3': [{ modelId: 'claude-3-5-sonnet-latest', provider: 'anthropic', label: 'Anthropic claude-3-5-sonnet-latest' }],
    },
  },
  full: {
    description: 'All providers configured',
    providers: ['ollama', 'openai', 'anthropic', 'google'],
    budget: 25,
    tiers: {
      '1': [{ modelId: 'llama3', provider: 'ollama', label: 'Ollama llama3 (local)' }],
      '2': [{ modelId: 'gpt-4o-mini', provider: 'openai', label: 'OpenAI gpt-4o-mini' }],
      '3': [
        { modelId: 'claude-3-5-sonnet-latest', provider: 'anthropic', label: 'Anthropic claude-3-5-sonnet-latest' },
        { modelId: 'gemini-2.0-flash', provider: 'google', label: 'Google gemini-2.0-flash' },
      ],
    },
  },
};

// ---------------------------------------------------------------------------
// Valid provider names
// ---------------------------------------------------------------------------

const VALID_PROVIDERS = ['openai', 'anthropic', 'google', 'ollama'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Quick connectivity check — send a minimal ping prompt to verify API key works.
 */
export async function quickConnectivityCheck(
  entry: TierModelEntry,
  apiKey: string,
): Promise<boolean> {
  try {
    const model = resolveModel(entry, apiKey);
    await generateText({ model, prompt: 'ping', maxOutputTokens: 8, temperature: 0 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Detect if this is a first run (no config file and no stored credentials).
 */
export function isFirstRun(projectRoot: string, store: CredentialStore): boolean {
  const configPath = join(projectRoot, 'specnode.config.json');
  const hasConfig = existsSync(configPath);
  const hasCredentials = store.list().length > 0;
  return !hasConfig && !hasCredentials;
}

/**
 * Write specnode.config.json to the project root.
 */
export function writeConfig(
  projectRoot: string,
  tiers: Record<string, Array<{ modelId: string; provider: string; label: string }>>,
  budgetUsd: number,
): void {
  const configPath = join(projectRoot, 'specnode.config.json');
  const config = {
    budget_usd: budgetUsd,
    tiers,
  };
  writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
}

/**
 * Display the status of all configured providers.
 */
function displayStatus(projectRoot: string, store: CredentialStore): void {
  const configPath = join(projectRoot, 'specnode.config.json');
  const hasConfig = existsSync(configPath);

  console.log(chalk.bold('\nSpecNode Setup Status\n'));
  console.log(chalk.gray(`Credential backend: ${store.backendName()}`));
  console.log(chalk.gray(`Config file: ${hasConfig ? 'found' : 'not found'}\n`));

  if (hasConfig) {
    try {
      const raw = readFileSync(configPath, 'utf8');
      const config = JSON.parse(raw);
      if (config.budget_usd !== undefined) {
        console.log(chalk.gray(`Budget cap: $${config.budget_usd.toFixed(2)}`));
      }
    } catch {
      console.log(chalk.yellow('Config file exists but could not be parsed.'));
    }
    console.log();
  }

  console.log(
    chalk.gray('Provider'.padEnd(16)) +
    chalk.gray('Key Status'.padEnd(18)) +
    chalk.gray('Backend'),
  );
  console.log(chalk.gray('\u2500'.repeat(50)));

  const credentials = store.list();
  const credMap = new Map(credentials.map((c) => [c.provider, c]));

  for (const [name, meta] of Object.entries(PROVIDER_META)) {
    if (name === 'ollama') {
      console.log(
        chalk.green(meta.displayName.padEnd(16)) +
        chalk.green('no key needed'.padEnd(18)) +
        chalk.gray('local'),
      );
      continue;
    }

    const cred = credMap.get(name as ProviderName);
    if (cred) {
      console.log(
        chalk.green(meta.displayName.padEnd(16)) +
        chalk.green(maskKey(cred.accessToken).padEnd(18)) +
        chalk.gray(store.backendName()),
      );
    } else {
      // Check env var as fallback
      const envVal = meta.envVar ? process.env[meta.envVar] : undefined;
      if (envVal) {
        console.log(
          chalk.yellow(meta.displayName.padEnd(16)) +
          chalk.yellow(maskKey(envVal).padEnd(18)) +
          chalk.gray('env var'),
        );
      } else {
        console.log(
          chalk.gray(meta.displayName.padEnd(16)) +
          chalk.gray('not configured'.padEnd(18)) +
          chalk.gray('\u2014'),
        );
      }
    }
  }
  console.log();
}

// ---------------------------------------------------------------------------
// Interactive wizard
// ---------------------------------------------------------------------------

async function runInteractiveWizard(projectRoot: string, store: CredentialStore): Promise<void> {
  const firstRun = isFirstRun(projectRoot, store);

  if (firstRun) {
    console.log(chalk.bold.cyan('\n  Welcome to SpecNode Setup!\n'));
    console.log(chalk.gray('  This wizard will configure your LLM providers, validate'));
    console.log(chalk.gray('  connectivity, and set your budget cap.\n'));
  } else {
    console.log(chalk.bold('\n  SpecNode Setup \u2014 Reconfigure\n'));
    console.log(chalk.gray('  Existing configuration detected. Updating settings.\n'));
  }

  // Step 1 — Profile selection
  console.log(chalk.bold('  Step 1/5: Profile Selection\n'));

  const profileChoices = Object.entries(PROFILE_PRESETS).map(([key, preset]) => ({
    name: key,
    message: `${key} \u2014 ${preset.description}`,
    value: key,
  }));

  let selectedProfile: string;
  try {
    const response = await prompt<{ profile: string }>({
      type: 'select',
      name: 'profile',
      message: 'Choose a profile:',
      choices: profileChoices,
    });
    selectedProfile = response.profile;
  } catch {
    console.log(chalk.yellow('\n  Setup cancelled.\n'));
    return;
  }

  const profile = PROFILE_PRESETS[selectedProfile];
  console.log(chalk.green(`  Selected: ${selectedProfile} \u2014 ${profile.description}\n`));

  // Step 2 — API key entry
  console.log(chalk.bold('  Step 2/5: API Key Entry\n'));

  const cloudProviders = profile.providers.filter((p) => p !== 'ollama');
  const configuredProviders: string[] = [];
  const skippedProviders: string[] = [];

  for (const providerName of cloudProviders) {
    const meta = PROVIDER_META[providerName];
    if (!meta) continue;

    // Check if already stored
    const existing = store.get(providerName as ProviderName);
    if (existing) {
      console.log(
        chalk.green(`  ${meta.displayName}: already configured `) +
        chalk.dim(`(${maskKey(existing.accessToken)})`),
      );
      configuredProviders.push(providerName);
      continue;
    }

    console.log(chalk.dim(`  ${meta.displayName} API key not found.`));
    console.log(chalk.dim(`  Get yours at: ${meta.docUrl}\n`));

    let apiKey: string;
    try {
      const response = await prompt<{ apiKey: string }>({
        type: 'password',
        name: 'apiKey',
        message: `Enter your ${meta.displayName} API key (Enter to skip):`,
      });
      apiKey = (response.apiKey ?? '').trim();
    } catch {
      console.log(chalk.yellow(`  Skipped ${meta.displayName}.\n`));
      skippedProviders.push(providerName);
      continue;
    }

    if (!apiKey) {
      console.log(chalk.yellow(`  Skipped ${meta.displayName}.\n`));
      skippedProviders.push(providerName);
      continue;
    }

    // Store credential
    store.set({
      provider: providerName as ProviderName,
      source: 'prompt',
      accessToken: apiKey,
      createdAt: Date.now(),
      lastUsed: Date.now(),
    });
    configuredProviders.push(providerName);
    console.log(chalk.green(`  ${meta.displayName}: saved to ${store.backendName()}\n`));
  }

  // Step 3 — Connectivity validation
  console.log(chalk.bold('  Step 3/5: Connectivity Validation\n'));

  for (const providerName of configuredProviders) {
    const meta = PROVIDER_META[providerName];
    if (!meta) continue;

    const cred = store.get(providerName as ProviderName);
    if (!cred) continue;

    const entry: TierModelEntry = {
      modelId: meta.models[0].modelId,
      provider: providerName as ProviderName,
      label: meta.models[0].label,
    };

    process.stdout.write(chalk.dim(`  Checking ${meta.displayName}... `));

    const ok = await quickConnectivityCheck(entry, cred.accessToken);
    if (ok) {
      process.stdout.write(chalk.green('connected\n'));
    } else {
      process.stdout.write(chalk.red('failed\n'));
      console.log(
        chalk.yellow(`  Key saved but connectivity check failed. Verify at ${meta.docUrl}\n`),
      );
    }
  }

  // Always note Ollama
  if (profile.providers.includes('ollama')) {
    console.log(chalk.green('  Ollama (local): no key required\n'));
  }

  // Step 4 — Budget configuration
  console.log(chalk.bold('  Step 4/5: Budget Configuration\n'));
  console.log(
    chalk.gray('  Budget cap prevents runaway LLM costs. Change later in specnode.config.json.\n'),
  );

  let budgetUsd = profile.budget;
  try {
    const response = await prompt<{ budget: string }>({
      type: 'input',
      name: 'budget',
      message: `Budget cap (USD):`,
      initial: String(profile.budget),
    });
    const parsed = parseFloat(response.budget);
    if (!isNaN(parsed) && parsed >= 0) {
      budgetUsd = parsed;
    }
  } catch {
    // Use profile default
  }

  console.log(chalk.green(`  Budget: $${budgetUsd.toFixed(2)}\n`));

  // Step 5 — Write config
  console.log(chalk.bold('  Step 5/5: Saving Configuration\n'));

  try {
    writeConfig(projectRoot, profile.tiers, budgetUsd);
    console.log(chalk.green('  Config written to specnode.config.json'));
  } catch (err) {
    console.error(chalk.red(`  Failed to write config: ${(err as Error).message}`));
    process.exitCode = 1;
    return;
  }

  // Summary
  console.log(chalk.bold('\n  Setup Complete!\n'));
  console.log(chalk.gray('  \u2500'.repeat(48)));
  console.log(`  Profile:    ${chalk.cyan(selectedProfile)}`);
  console.log(`  Budget:     ${chalk.cyan('$' + budgetUsd.toFixed(2))}`);
  console.log(`  Backend:    ${chalk.cyan(store.backendName())}`);
  console.log(`  Config:     ${chalk.cyan('specnode.config.json')}`);
  console.log(chalk.gray('  \u2500'.repeat(48)));

  for (const p of configuredProviders) {
    const meta = PROVIDER_META[p];
    console.log(chalk.green(`  ${meta?.displayName ?? p}: configured`));
  }
  if (profile.providers.includes('ollama')) {
    console.log(chalk.green('  Ollama (local): ready'));
  }
  for (const p of skippedProviders) {
    const meta = PROVIDER_META[p];
    console.log(chalk.yellow(`  ${meta?.displayName ?? p}: skipped`));
  }

  console.log();

  if (skippedProviders.length > 0) {
    console.log(
      chalk.dim('  Re-run "sn setup" to configure remaining providers.\n'),
    );
  }
}

// ---------------------------------------------------------------------------
// Non-interactive mode
// ---------------------------------------------------------------------------

interface NonInteractiveOptions {
  provider: string;
  key: string;
  profile?: string;
  budget?: string;
}

async function runNonInteractive(
  projectRoot: string,
  store: CredentialStore,
  options: NonInteractiveOptions,
): Promise<void> {
  // Parse comma-separated providers and keys
  const providers = options.provider.split(',').map((p) => p.trim());
  const keys = options.key.split(',').map((k) => k.trim());

  if (providers.length !== keys.length) {
    console.error(
      chalk.red('Provider count does not match key count. Use comma-separated values for multiple providers.'),
    );
    process.exitCode = 1;
    return;
  }

  // Validate provider names
  for (const p of providers) {
    if (!VALID_PROVIDERS.includes(p)) {
      console.error(chalk.red(`Unknown provider: ${p}. Valid: ${VALID_PROVIDERS.join(', ')}`));
      process.exitCode = 1;
      return;
    }
  }

  // Store credentials
  for (let i = 0; i < providers.length; i++) {
    const providerName = providers[i];
    const apiKey = keys[i];

    if (providerName === 'ollama') {
      continue; // No key needed
    }

    store.set({
      provider: providerName as ProviderName,
      source: 'prompt',
      accessToken: apiKey,
      createdAt: Date.now(),
      lastUsed: Date.now(),
    });
    console.log(chalk.green(`${providerName}: credential saved`));
  }

  // Determine profile
  const profileName = options.profile ?? 'balanced';
  const profile = PROFILE_PRESETS[profileName];
  if (!profile) {
    console.error(
      chalk.red(`Unknown profile: ${profileName}. Valid: ${Object.keys(PROFILE_PRESETS).join(', ')}`),
    );
    process.exitCode = 1;
    return;
  }

  // Determine budget
  let budgetUsd = profile.budget;
  if (options.budget) {
    const parsed = parseFloat(options.budget);
    if (isNaN(parsed) || parsed < 0) {
      console.error(chalk.red('Budget must be a non-negative number.'));
      process.exitCode = 1;
      return;
    }
    budgetUsd = parsed;
  }

  // Write config
  try {
    writeConfig(projectRoot, profile.tiers, budgetUsd);
    console.log(chalk.green(`Config written: profile=${profileName}, budget=$${budgetUsd.toFixed(2)}`));
  } catch (err) {
    console.error(chalk.red(`Failed to write config: ${(err as Error).message}`));
    process.exitCode = 1;
    return;
  }

  // Connectivity checks
  for (let i = 0; i < providers.length; i++) {
    const providerName = providers[i];
    if (providerName === 'ollama') continue;

    const meta = PROVIDER_META[providerName];
    if (!meta) continue;

    const entry: TierModelEntry = {
      modelId: meta.models[0].modelId,
      provider: providerName as ProviderName,
      label: meta.models[0].label,
    };

    const ok = await quickConnectivityCheck(entry, keys[i]);
    if (ok) {
      console.log(chalk.green(`${meta.displayName}: connected`));
    } else {
      console.log(chalk.yellow(`${meta.displayName}: connectivity check failed (key saved)`));
    }
  }
}

// ---------------------------------------------------------------------------
// Command registration
// ---------------------------------------------------------------------------

export default function setup(program: Command): void {
  program
    .command('setup')
    .description('First-run setup wizard — configure providers, API keys, and budget')
    .option('--provider <providers>', 'Provider name(s), comma-separated (non-interactive)')
    .option('--key <keys>', 'API key(s), comma-separated (non-interactive)')
    .option('--profile <preset>', 'Profile preset: minimal, balanced, full')
    .option('--budget <amount>', 'Budget cap in USD')
    .option('--non-interactive', 'Force non-interactive mode')
    .option('--status', 'Display current setup status')
    .action(async (options: {
      provider?: string;
      key?: string;
      profile?: string;
      budget?: string;
      nonInteractive?: boolean;
      status?: boolean;
    }) => {
      const projectRoot = process.cwd();
      const store = new CredentialStore();

      // --status flag: display and exit
      if (options.status) {
        displayStatus(projectRoot, store);
        return;
      }

      // Non-interactive mode detection
      const hasProviderAndKey = options.provider && options.key;
      const isTTY = process.stdin.isTTY === true;
      const forceNonInteractive = options.nonInteractive === true;

      if (hasProviderAndKey || forceNonInteractive) {
        if (!options.provider || !options.key) {
          console.error(
            chalk.red('Non-interactive mode requires both --provider and --key flags.'),
          );
          process.exitCode = 2;
          return;
        }
        await runNonInteractive(projectRoot, store, {
          provider: options.provider,
          key: options.key,
          profile: options.profile,
          budget: options.budget,
        });
        return;
      }

      // TTY check for interactive mode
      if (!isTTY) {
        console.error(
          chalk.red('No TTY detected. Use --provider and --key flags for non-interactive mode.'),
        );
        console.error(
          chalk.gray('Example: sn setup --provider openai --key sk-... --profile balanced'),
        );
        process.exitCode = 2;
        return;
      }

      // Interactive wizard
      await runInteractiveWizard(projectRoot, store);
    });
}
