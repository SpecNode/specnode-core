/**
 * ConfigManager — Project-Local First configuration loader.
 *
 * Loads tier-to-model mappings and budget settings from a project-level
 * `specnode.config.json` file. Merges with smart defaults in LLMRouter.
 *
 * "Project-Local First" strategy:
 *   1. Look for specnode.config.json in the project root (process.cwd()).
 *   2. Fall back to empty configuration (LLMRouter provides smart defaults).
 *
 * .env protection:
 *   When ConfigManager detects or creates a `.env` file in the project root,
 *   it ensures `.gitignore` contains `.env` to prevent accidental secret commits.
 *
 * specnode.config.json schema:
 *   {
 *     "budget_usd": 10.0,
 *     "tiers": {
 *       "1": [{ "modelId": "llama3", "provider": "ollama", "label": "..." }],
 *       "2": [...],
 *       "3": [...],
 *       "custom": { "PREMIUM": { "provider": "...", "modelId": "...", "label": "..." } }
 *     },
 *     "agent_models": {
 *       "sn-verifier": { "provider": "anthropic", "modelId": "claude-opus-4", "label": "..." }
 *     }
 *   }
 */

import { existsSync, readFileSync, appendFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { CognitiveTier, TierModelEntry } from './types.js';
import type { MCPServerConfig } from './mcp/types.js';
import type { EmbeddingsConfig } from '../memory/types.js';

// ---------------------------------------------------------------------------
// Config file schema
// ---------------------------------------------------------------------------

/** Per-agent or per-tier model override entry. */
export interface ModelOverrideEntry {
  provider: string;
  modelId: string;
  label?: string;
}

/** Valid model tier names for per-agent routing. */
export type ModelTier = 'PREMIUM' | 'STRONG' | 'FAST' | 'CHEAPEST';

interface SpecNodeConfigJson {
  budget_usd?: number;
  tiers?: Record<string, Array<{
    modelId: string;
    provider: string;
    label: string;
  }>>;
  /** Custom tier-to-model overrides (user-defined via sn models set).
   *  Stored under tiers_custom to avoid type conflicts with the tiers index signature. */
  tiers_custom?: Record<string, ModelOverrideEntry>;
  /** Per-agent model overrides (user-defined via sn models agent). */
  agent_models?: Record<string, ModelOverrideEntry>;
  mcp_servers?: Record<string, MCPServerConfig>;
  peer_review?: {
    max_rounds?: number;
    success_threshold?: number;
    cost_efficiency_gate?: number;
    cost_ratio_limit?: number;
    epsilon?: number;
    critic_model?: string;
  };
  /** Embedding provider configuration for semantic memory */
  embeddings?: {
    provider?: 'ollama' | 'openai';
    fallback?: 'ollama' | 'openai';
    model?: string;
    dimensions?: number;
    endpoint?: string;
  };
  /** Authentication configuration for credential resolution */
  auth?: {
    /** Per-provider credential preferences */
    providers?: Partial<Record<string, {
      /** Preferred credential method: 'oauth' | 'cli_session' | 'env_var' | 'auto' */
      method?: string;
      /** Custom OAuth client ID (overrides SpecNode default) */
      client_id?: string;
      /** Custom OAuth scopes */
      scopes?: string[];
    }>>;
  };
}

export interface PeerReviewConfig {
  max_rounds: number;
  success_threshold: number;
  cost_efficiency_gate: number;
  cost_ratio_limit: number;
  epsilon: number;
  critic_model?: string;
}

// ---------------------------------------------------------------------------
// ConfigManager
// ---------------------------------------------------------------------------

export class ConfigManager {
  private readonly projectRoot: string;
  private config: SpecNodeConfigJson;

  /**
   * @param projectRoot - Directory to search for specnode.config.json and .env.
   *                      Defaults to process.cwd() (project-local first).
   */
  constructor(projectRoot?: string) {
    this.projectRoot = projectRoot ?? process.cwd();
    this.config = this._loadConfig();
  }

  /**
   * Returns the budget cap in USD from specnode.config.json.
   * Defaults to 10.0 if not specified.
   */
  getBudgetUsd(): number {
    return this.config.budget_usd ?? 10.0;
  }

  /**
   * Returns tier-to-model mappings from specnode.config.json.
   * Returns an empty object if no tiers are configured (LLMRouter uses smart defaults).
   */
  getTierModels(): Partial<Record<CognitiveTier, TierModelEntry[]>> {
    const tiers = this.config.tiers;
    if (!tiers) return {};

    const result: Partial<Record<CognitiveTier, TierModelEntry[]>> = {};

    for (const [key, entries] of Object.entries(tiers)) {
      const tier = Number(key) as CognitiveTier;
      if (tier !== 1 && tier !== 2 && tier !== 3) continue;

      result[tier] = entries.map(e => ({
        modelId: e.modelId,
        provider: e.provider as TierModelEntry['provider'],
        label: e.label,
      }));
    }

    return result;
  }

  /**
   * Returns MCP server configurations from specnode.config.json.
   * Returns an empty object if no MCP servers are configured.
   *
   * MCP servers are keyed by a logical name (e.g., "github", "filesystem").
   * Each entry defines the command, args, optional env overrides, timeout,
   * and tool filtering (allowed_tools / disabled_tools).
   */
  getMcpServers(): Record<string, MCPServerConfig> {
    return this.config.mcp_servers ?? {};
  }

  /**
   * Returns peer review configuration with defaults.
   */
  getPeerReviewConfig(): PeerReviewConfig {
    const pr = this.config.peer_review;
    return {
      max_rounds: pr?.max_rounds ?? 3,
      success_threshold: pr?.success_threshold ?? 0.95,
      cost_efficiency_gate: pr?.cost_efficiency_gate ?? 0.85,
      cost_ratio_limit: pr?.cost_ratio_limit ?? 0.5,
      epsilon: pr?.epsilon ?? 0.001,
      critic_model: pr?.critic_model,
    };
  }

  /**
   * Returns the auth configuration section, or empty defaults.
   * The auth section is entirely optional — specnode.config.json files without it
   * work unchanged (defaults applied). No runtime schema validation is performed;
   * the section is passed through as-is from JSON.parse().
   */
  getAuthConfig(): NonNullable<SpecNodeConfigJson['auth']> {
    return this.config.auth ?? {};
  }

  /**
   * Returns the embedding provider configuration, with smart defaults.
   * Ollama with nomic-embed-text (768d) is the default; OpenAI text-embedding-3-small (1536d) is opt-in.
   */
  getEmbeddingsConfig(): EmbeddingsConfig {
    const raw = this.config.embeddings ?? {};
    const provider = raw.provider ?? 'ollama';
    return {
      provider,
      model: raw.model ?? (provider === 'openai' ? 'text-embedding-3-small' : 'nomic-embed-text'),
      dimensions: raw.dimensions ?? (provider === 'openai' ? 1536 : 768),
      fallback: raw.fallback,
      endpoint: raw.endpoint,
    };
  }

  /**
   * Returns the path to the specnode.config.json file in the project root.
   */
  getConfigFilePath(): string {
    return join(this.projectRoot, 'specnode.config.json');
  }

  /**
   * Ensures `.env` is listed in `.gitignore` within the project root.
   *
   * Called whenever SpecNode writes or detects a `.env` file. Safe to call
   * multiple times — it won't add duplicate entries.
   */
  ensureEnvGitignored(): void {
    const gitignorePath = join(this.projectRoot, '.gitignore');
    const envEntry = '.env';

    if (existsSync(gitignorePath)) {
      const contents = readFileSync(gitignorePath, 'utf8');
      // Check if .env is already listed (as a standalone line)
      const lines = contents.split('\n').map(l => l.trim());
      if (!lines.includes(envEntry)) {
        // Append .env on a new line, ensuring we start on a fresh line
        const needsNewline = contents.length > 0 && !contents.endsWith('\n');
        appendFileSync(gitignorePath, `${needsNewline ? '\n' : ''}${envEntry}\n`, 'utf8');
      }
    } else {
      // Create a minimal .gitignore with .env
      writeFileSync(
        gitignorePath,
        `# Environment secrets — managed by SpecNode\n${envEntry}\n`,
        'utf8'
      );
    }
  }

  /**
   * Returns true if a `.env` file exists in the project root.
   */
  hasEnvFile(): boolean {
    return existsSync(join(this.projectRoot, '.env'));
  }

  // ---------------------------------------------------------------------------
  // Per-Agent Model Overrides (Phase 58)
  // ---------------------------------------------------------------------------

  /**
   * Returns all per-agent model overrides from specnode.config.json.
   * Returns an empty object if no agent overrides are configured.
   */
  getAgentModels(): Record<string, ModelOverrideEntry> {
    return this.config.agent_models ?? {};
  }

  /**
   * Returns the model override for a specific agent, or undefined if not set.
   */
  getAgentModel(name: string): ModelOverrideEntry | undefined {
    return this.config.agent_models?.[name];
  }

  /**
   * Sets a per-agent model override and persists to disk.
   */
  setAgentModel(name: string, entry: ModelOverrideEntry): void {
    if (!this.config.agent_models) {
      this.config.agent_models = {};
    }
    this.config.agent_models[name] = entry;
    this._writeConfig();
  }

  /**
   * Removes a per-agent model override and persists to disk.
   * Cleans up the agent_models key entirely if it becomes empty.
   */
  removeAgentModel(name: string): void {
    if (this.config.agent_models) {
      delete this.config.agent_models[name];
      if (Object.keys(this.config.agent_models).length === 0) {
        delete this.config.agent_models;
      }
      this._writeConfig();
    }
  }

  // ---------------------------------------------------------------------------
  // Custom Tier Mappings (Phase 58)
  // ---------------------------------------------------------------------------

  /**
   * Returns all custom tier-to-model mappings from specnode.config.json.
   * Returns an empty object if no custom tiers are configured.
   */
  getCustomTiers(): Record<string, ModelOverrideEntry> {
    return this.config.tiers_custom ?? {};
  }

  /**
   * Sets a custom tier-to-model mapping and persists to disk.
   * Valid tier names: PREMIUM, STRONG, FAST, CHEAPEST.
   */
  setCustomTier(tier: string, entry: ModelOverrideEntry): void {
    if (!this.config.tiers_custom) {
      this.config.tiers_custom = {};
    }
    this.config.tiers_custom[tier] = entry;
    this._writeConfig();
  }

  /**
   * Removes a custom tier-to-model mapping and persists to disk.
   * Cleans up the tiers_custom key entirely if it becomes empty.
   */
  removeCustomTier(tier: string): void {
    if (this.config.tiers_custom) {
      delete this.config.tiers_custom[tier];
      if (Object.keys(this.config.tiers_custom).length === 0) {
        delete this.config.tiers_custom;
      }
      this._writeConfig();
    }
  }

  /**
   * Clears all custom model overrides (agent_models + tiers_custom).
   * Persists the cleaned config to disk.
   */
  resetAllCustom(): void {
    delete this.config.agent_models;
    delete this.config.tiers_custom;
    this._writeConfig();
  }

  /**
   * Reloads configuration from disk. Useful after programmatic config changes.
   */
  reload(): void {
    this.config = this._loadConfig();
  }

  // ---------------------------------------------------------------------------
  // Private
  // ---------------------------------------------------------------------------

  /**
   * Persists the current in-memory config to specnode.config.json.
   * Creates the file if it doesn't exist. Uses 2-space JSON indentation.
   */
  private _writeConfig(): void {
    const configPath = join(this.projectRoot, 'specnode.config.json');
    writeFileSync(configPath, JSON.stringify(this.config, null, 2) + '\n', 'utf8');
  }

  private _loadConfig(): SpecNodeConfigJson {
    const configPath = join(this.projectRoot, 'specnode.config.json');

    if (!existsSync(configPath)) {
      return {};
    }

    try {
      const raw = readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as SpecNodeConfigJson;

      // Ensure .env is gitignored whenever we load a config that may reference secrets
      if (this.hasEnvFile()) {
        this.ensureEnvGitignored();
      }

      return parsed;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      process.stderr.write(`[ConfigManager] Failed to parse specnode.config.json: ${msg}\n`);
      return {};
    }
  }
}
