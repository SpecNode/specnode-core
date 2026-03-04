/**
 * sn models — Model routing and tier management.
 *
 * Subcommands:
 *   list   — Show all agents with model tiers and thinking budgets
 *   set    — Set custom tier-to-model mapping
 *   reset  — Clear custom model overrides
 *   agent  — Set per-agent model override
 *   show   — Display full resolution chain for an agent
 *
 * All overrides persist in specnode.config.json and take effect immediately.
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { ConfigManager } from '../../core/connectivity/ConfigManager.js';
import type { ModelOverrideEntry, ModelTier } from '../../core/connectivity/ConfigManager.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const VALID_TIERS: ModelTier[] = ['PREMIUM', 'STRONG', 'FAST', 'CHEAPEST'];
const VALID_PROVIDERS = ['openai', 'anthropic', 'google', 'ollama'];

const TIER_ORDER: Record<string, number> = {
  PREMIUM: 0,
  STRONG: 1,
  FAST: 2,
  CHEAPEST: 3,
};

const TIER_COLORS: Record<string, (s: string) => string> = {
  PREMIUM: chalk.magenta,
  STRONG: chalk.cyan,
  FAST: chalk.yellow,
  CHEAPEST: chalk.gray,
};

// ---------------------------------------------------------------------------
// Agent frontmatter parser
// ---------------------------------------------------------------------------

export interface AgentInfo {
  name: string;
  role: string;
  suitability: string;
  model_tier: string;
  thinking_budget: string;
}

/**
 * Parse basic YAML frontmatter from an agent markdown file.
 * Extracts name, role, suitability, model_tier, and thinking_budget.
 */
export function parseAgentFrontmatter(filePath: string): AgentInfo | null {
  try {
    const content = readFileSync(filePath, 'utf8');
    const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
    if (!fmMatch) return null;

    const fm = fmMatch[1];

    const getName = (key: string): string => {
      const match = fm.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
      return match ? match[1].trim().replace(/^["']|["']$/g, '') : '';
    };

    // model_tier and thinking_budget are nested under the second `runtime:` block
    const getRuntime = (key: string): string => {
      const match = fm.match(new RegExp(`^\\s+${key}:\\s*(.+)$`, 'm'));
      return match ? match[1].trim() : 'null';
    };

    return {
      name: getName('name'),
      role: getName('role'),
      suitability: getName('suitability'),
      model_tier: getRuntime('model_tier'),
      thinking_budget: getRuntime('thinking_budget'),
    };
  } catch {
    return null;
  }
}

/**
 * Find the agents directory. Checks both development and installed paths.
 */
export function getAgentsDir(): string {
  const cwd = process.cwd();
  // Development: packages/core/agents/
  const devPath = join(cwd, 'packages', 'core', 'agents');
  if (existsSync(devPath)) return devPath;
  // Installed: node_modules/specnode/agents/
  const pkgPath = join(cwd, 'node_modules', 'specnode', 'agents');
  if (existsSync(pkgPath)) return pkgPath;
  // Fallback to cwd/agents
  return join(cwd, 'agents');
}

/**
 * List all agent files and parse their frontmatter.
 */
export function listAgents(): AgentInfo[] {
  const dir = getAgentsDir();
  if (!existsSync(dir)) return [];

  const files = readdirSync(dir).filter(f => f.startsWith('sn-') && f.endsWith('.md'));
  const agents: AgentInfo[] = [];

  for (const file of files) {
    const info = parseAgentFrontmatter(join(dir, file));
    if (info) agents.push(info);
  }

  // Sort by tier order, then alphabetically
  agents.sort((a, b) => {
    const tierDiff = (TIER_ORDER[a.model_tier] ?? 99) - (TIER_ORDER[b.model_tier] ?? 99);
    if (tierDiff !== 0) return tierDiff;
    return a.name.localeCompare(b.name);
  });

  return agents;
}

/**
 * Parse a "provider:model" string into its parts.
 */
export function parseProviderModel(input: string): { provider: string; modelId: string } | null {
  const colonIdx = input.indexOf(':');
  if (colonIdx <= 0) return null;
  return {
    provider: input.substring(0, colonIdx),
    modelId: input.substring(colonIdx + 1),
  };
}

// ---------------------------------------------------------------------------
// Subcommands
// ---------------------------------------------------------------------------

function listCommand(parent: Command): void {
  parent
    .command('list')
    .description('Show all agents with model tiers and thinking budgets')
    .action(() => {
      const agents = listAgents();
      if (agents.length === 0) {
        console.log(chalk.red('No agents found. Are you in a SpecNode project root?'));
        return;
      }

      const cm = new ConfigManager();
      const agentModels = cm.getAgentModels();
      const customTiers = cm.getCustomTiers();

      console.log(chalk.bold('\n  Model Routing: All Agents\n'));

      // Header
      console.log(
        '  ' +
        chalk.gray('Agent'.padEnd(30)) +
        chalk.gray('Role'.padEnd(22)) +
        chalk.gray('Tier'.padEnd(12)) +
        chalk.gray('Budget'.padEnd(10)) +
        chalk.gray('Override'),
      );
      console.log('  ' + chalk.gray('-'.repeat(90)));

      // Rows
      const counts: Record<string, number> = { PREMIUM: 0, STRONG: 0, FAST: 0, CHEAPEST: 0 };
      let overrideCount = 0;

      for (const agent of agents) {
        const tierColor = TIER_COLORS[agent.model_tier] ?? chalk.white;
        const override = agentModels[agent.name];
        const overrideStr = override
          ? chalk.green(`${override.provider}:${override.modelId}`)
          : chalk.gray('--');

        if (override) overrideCount++;
        counts[agent.model_tier] = (counts[agent.model_tier] ?? 0) + 1;

        console.log(
          '  ' +
          agent.name.padEnd(30) +
          agent.role.padEnd(22) +
          tierColor(agent.model_tier.padEnd(12)) +
          agent.thinking_budget.padEnd(10) +
          overrideStr,
        );
      }

      console.log('  ' + chalk.gray('-'.repeat(90)));
      console.log(
        `\n  ${chalk.magenta('PREMIUM')}: ${counts.PREMIUM} | ` +
        `${chalk.cyan('STRONG')}: ${counts.STRONG} | ` +
        `${chalk.yellow('FAST')}: ${counts.FAST} | ` +
        `${chalk.gray('CHEAPEST')}: ${counts.CHEAPEST}`,
      );

      const tierOverrides = Object.keys(customTiers).length;
      if (overrideCount > 0 || tierOverrides > 0) {
        console.log(
          `  Custom overrides: ${overrideCount} agents, ${tierOverrides} tiers`,
        );
      }
      console.log('');
    });
}

function setCommand(parent: Command): void {
  parent
    .command('set <tier> <providerModel>')
    .description('Set custom tier-to-model mapping (e.g., sn models set PREMIUM anthropic:claude-opus-4)')
    .action((tier: string, providerModel: string) => {
      const upperTier = tier.toUpperCase();
      if (!VALID_TIERS.includes(upperTier as ModelTier)) {
        console.log(chalk.red(`Invalid tier: ${tier}. Valid tiers: ${VALID_TIERS.join(', ')}`));
        process.exitCode = 1;
        return;
      }

      const parsed = parseProviderModel(providerModel);
      if (!parsed) {
        console.log(chalk.red(`Invalid format: ${providerModel}. Expected: provider:model (e.g., anthropic:claude-opus-4)`));
        process.exitCode = 1;
        return;
      }

      if (!VALID_PROVIDERS.includes(parsed.provider)) {
        console.log(chalk.red(`Unknown provider: ${parsed.provider}. Known: ${VALID_PROVIDERS.join(', ')}`));
        process.exitCode = 1;
        return;
      }

      const cm = new ConfigManager();
      const entry: ModelOverrideEntry = {
        provider: parsed.provider,
        modelId: parsed.modelId,
        label: `Custom ${upperTier}`,
      };
      cm.setCustomTier(upperTier, entry);

      // Count affected agents
      const agents = listAgents().filter(a => a.model_tier === upperTier);

      console.log(chalk.green(`\n  Custom tier mapping set:`));
      console.log(`    ${chalk.bold(upperTier)} -> ${parsed.provider}:${parsed.modelId}`);
      console.log(`    Affected agents: ${agents.length} (${agents.map(a => a.name).join(', ')})\n`);
    });
}

function resetCommand(parent: Command): void {
  parent
    .command('reset [target]')
    .description('Clear custom model overrides (tier name, "agent <name>", or "all")')
    .argument('[extra...]', 'Additional arguments for agent reset')
    .action((target: string | undefined, extra: string[]) => {
      const cm = new ConfigManager();

      if (!target || target === 'all') {
        cm.resetAllCustom();
        console.log(chalk.green('\n  All custom model overrides cleared.\n'));
        return;
      }

      // Check if it's a tier name
      const upperTarget = target.toUpperCase();
      if (VALID_TIERS.includes(upperTarget as ModelTier)) {
        cm.removeCustomTier(upperTarget);
        console.log(chalk.green(`\n  Custom tier mapping removed: ${upperTarget}\n`));
        return;
      }

      // Check if it's "agent <name>"
      if (target === 'agent' && extra.length > 0) {
        const agentName = extra[0];
        cm.removeAgentModel(agentName);
        console.log(chalk.green(`\n  Per-agent override removed: ${agentName}\n`));
        return;
      }

      console.log(chalk.red(`Unknown target: ${target}. Use a tier name (PREMIUM/STRONG/FAST/CHEAPEST), "agent <name>", or "all".`));
      process.exitCode = 1;
    });
}

function agentCommand(parent: Command): void {
  parent
    .command('agent <agentName> <providerModel>')
    .description('Set per-agent model override (e.g., sn models agent sn-verifier anthropic:claude-opus-4)')
    .action((agentName: string, providerModel: string) => {
      // Validate agent exists
      const agents = listAgents();
      const found = agents.find(a => a.name === agentName);
      if (!found) {
        console.log(chalk.red(`Agent '${agentName}' not found. Run 'sn models list' to see available agents.`));
        process.exitCode = 1;
        return;
      }

      const parsed = parseProviderModel(providerModel);
      if (!parsed) {
        console.log(chalk.red(`Invalid format: ${providerModel}. Expected: provider:model (e.g., anthropic:claude-opus-4)`));
        process.exitCode = 1;
        return;
      }

      if (!VALID_PROVIDERS.includes(parsed.provider)) {
        console.log(chalk.red(`Unknown provider: ${parsed.provider}. Known: ${VALID_PROVIDERS.join(', ')}`));
        process.exitCode = 1;
        return;
      }

      const cm = new ConfigManager();
      const entry: ModelOverrideEntry = {
        provider: parsed.provider,
        modelId: parsed.modelId,
        label: `Custom ${agentName}`,
      };
      cm.setAgentModel(agentName, entry);

      console.log(chalk.green(`\n  Per-agent model override set:`));
      console.log(`    ${chalk.bold(agentName)} -> ${parsed.provider}:${parsed.modelId}`);
      console.log(`    Previous: ${found.model_tier} (via tier-to-profile mapping)`);
      console.log(`    Now: ${parsed.provider}:${parsed.modelId} (direct override)\n`);
    });
}

function showCommand(parent: Command): void {
  parent
    .command('show [agentName]')
    .description('Display full model resolution chain for an agent or all agents')
    .action((agentName?: string) => {
      const cm = new ConfigManager();
      const agentModels = cm.getAgentModels();
      const customTiers = cm.getCustomTiers();

      if (agentName) {
        // Show single agent resolution chain
        const agents = listAgents();
        const agent = agents.find(a => a.name === agentName);
        if (!agent) {
          console.log(chalk.red(`Agent '${agentName}' not found.`));
          process.exitCode = 1;
          return;
        }

        const agentOverride = agentModels[agentName];
        const tierOverride = customTiers[agent.model_tier];

        console.log(chalk.bold(`\n  Resolution chain for ${agentName}:\n`));
        console.log(`    Level 1 - Workflow MODEL:      ${chalk.gray('(determined at runtime)')}`);

        if (agentOverride) {
          console.log(`    Level 2 - agent_models config: ${chalk.green(`${agentOverride.provider}:${agentOverride.modelId}`)}  ${chalk.green('<-- ACTIVE')}`);
        } else {
          console.log(`    Level 2 - agent_models config: ${chalk.gray('(none)')}`);
        }

        const tierColor = TIER_COLORS[agent.model_tier] ?? chalk.white;
        if (!agentOverride) {
          console.log(`    Level 3 - Agent model_tier:    ${tierColor(agent.model_tier)}  ${chalk.green('<-- ACTIVE')}`);
        } else {
          console.log(`    Level 3 - Agent model_tier:    ${tierColor(agent.model_tier)}`);
        }

        if (tierOverride) {
          console.log(`    Level 4 - Custom tier mapping: ${chalk.yellow(`${tierOverride.provider}:${tierOverride.modelId}`)}`);
        } else {
          console.log(`    Level 4 - Custom tier mapping: ${chalk.gray('(none)')}`);
        }

        console.log(`    Level 5 - Profile default:     ${chalk.gray('balanced')}`);
        console.log(`    Level 6 - Fallback:            ${chalk.gray('balanced')}`);

        const activeLevel = agentOverride ? 2 : 3;
        console.log(`\n    Active: Level ${activeLevel}`);
        console.log(`    Thinking budget: ${agent.thinking_budget}\n`);
      } else {
        // Show all agents summary
        const agents = listAgents();
        console.log(chalk.bold('\n  Resolution Summary: All Agents\n'));

        for (const agent of agents) {
          const override = agentModels[agent.name];
          const tierColor = TIER_COLORS[agent.model_tier] ?? chalk.white;
          const source = override
            ? chalk.green(`L2: ${override.provider}:${override.modelId}`)
            : tierColor(`L3: ${agent.model_tier}`);

          console.log(`  ${agent.name.padEnd(30)} ${source}`);
        }
        console.log('');
      }
    });
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export default function models(program: Command): void {
  const modelsCmd = program
    .command('models')
    .description('Model routing and tier management');

  listCommand(modelsCmd);
  setCommand(modelsCmd);
  resetCommand(modelsCmd);
  agentCommand(modelsCmd);
  showCommand(modelsCmd);
}
