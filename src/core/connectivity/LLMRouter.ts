/**
 * LLMRouter — Cognitive tier routing with provider fallback.
 *
 * Maps cognitive tiers to ordered model lists and routes requests through
 * the RateLimiter. On a 429 or provider outage, it falls back to the next
 * model in the tier's list before giving up.
 *
 * For transient network errors (timeouts, ECONNRESET), the request is
 * retried up to 3 times with exponential backoff before triggering fallback.
 *
 * Smart Defaults (used when specnode.config.json has no overrides):
 *   Tier 1 → Ollama (localhost:11434, model: llama3)          — local, free, private
 *   Tier 2 → OpenAI gpt-4o-mini                               — cost-efficient cloud
 *   Tier 3 → Anthropic claude-3-5-sonnet-latest               — highest capability
 *
 * Environment variables (loaded by caller via `import 'dotenv/config'`):
 *   OPENAI_API_KEY
 *   ANTHROPIC_API_KEY
 *   GOOGLE_GENERATIVE_AI_KEY
 *
 * Note: Uses Vercel AI SDK v6 (ai@6.x). Key API differences vs v4:
 *   - maxOutputTokens instead of maxTokens
 *   - usage.inputTokens / outputTokens instead of promptTokens / completionTokens
 */

import 'dotenv/config';

import { embed as aiEmbed, generateObject, generateText } from 'ai';
import type { LanguageModelV3 } from '@ai-sdk/provider';
import type { ZodType } from 'zod';

import { RateLimiter } from './RateLimiter.js';
import type { CognitiveTier, LLMEmbeddingResponse, LLMObjectResponse, LLMResponse, TierModelEntry } from './types.js';
import {
  createOllamaProvider,
  createOpenAIProvider,
  createAnthropicProvider,
  createGoogleProvider,
  resolveModel,
} from './providers/index.js';
import { ConfigManager } from './ConfigManager.js';
import type { CredentialResolver } from './credential/CredentialResolver.js';
import type { ProviderName } from './types.js';
import { CostBreaker } from './CostBreaker.js';

// ---------------------------------------------------------------------------
// Smart Defaults
// ---------------------------------------------------------------------------

/** Default tier-to-model mappings shipped with SpecNode. */
const DEFAULT_TIER_MODELS: Record<CognitiveTier, TierModelEntry[]> = {
  1: [
    {
      modelId: 'llama3',
      provider: 'ollama',
      label: 'Ollama llama3 (local)',
    },
  ],
  2: [
    {
      modelId: 'gpt-4o-mini',
      provider: 'openai',
      label: 'OpenAI gpt-4o-mini',
    },
  ],
  3: [
    {
      modelId: 'claude-3-5-sonnet-latest',
      provider: 'anthropic',
      label: 'Anthropic claude-3-5-sonnet-latest',
    },
  ],
};

// ---------------------------------------------------------------------------
// Retry constants
// ---------------------------------------------------------------------------

/** Maximum number of retry attempts for transient errors before fallback. */
const MAX_RETRY_ATTEMPTS = 3;

/** Base delay in ms for exponential backoff (doubles each attempt). */
const RETRY_BASE_DELAY_MS = 500;

// ---------------------------------------------------------------------------
// Error helpers
// ---------------------------------------------------------------------------

/** Returns true if the error is a 429 rate-limit response. */
function isRateLimitError(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (msg.includes('429') || msg.includes('rate limit') || msg.includes('too many requests')) {
      return true;
    }
    // Some SDK errors expose a numeric status
    const anyErr = err as { status?: number; statusCode?: number };
    if (anyErr.status === 429 || anyErr.statusCode === 429) return true;
  }
  return false;
}

/** Returns true if the error suggests a provider is unavailable (not a user error). */
function isProviderOutage(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return (
      msg.includes('503') ||
      msg.includes('502') ||
      msg.includes('service unavailable') ||
      msg.includes('overloaded') ||
      msg.includes('connection refused') ||
      msg.includes('econnrefused') ||
      msg.includes('fetch failed')
    );
  }
  return false;
}

/**
 * Returns true if the error is a transient network/timeout error that
 * should be retried with backoff before triggering a provider fallback.
 */
function isTransientError(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return (
      msg.includes('timeout') ||
      msg.includes('timed out') ||
      msg.includes('etimedout') ||
      msg.includes('socket hang up') ||
      msg.includes('econnreset') ||
      msg.includes('network error') ||
      msg.includes('aborted')
    );
  }
  return false;
}

/** Returns true if the error is an authentication/authorization failure (401/403). */
function isAuthError(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (msg.includes('401') || msg.includes('403') || msg.includes('unauthorized') || msg.includes('forbidden') || msg.includes('invalid api key') || msg.includes('authentication')) {
      return true;
    }
    const anyErr = err as { status?: number; statusCode?: number };
    if (anyErr.status === 401 || anyErr.statusCode === 401 || anyErr.status === 403 || anyErr.statusCode === 403) return true;
  }
  return false;
}

/** Masks any API key pattern from a string for safe logging. */
function maskSecrets(text: string): string {
  // Matches common API key patterns: sk-..., Bearer ..., key=...
  return text
    .replace(/sk-[A-Za-z0-9]{20,}/g, 'sk-***')
    .replace(/Bearer [A-Za-z0-9\-._~+/]+=*/g, 'Bearer ***')
    .replace(/key=[A-Za-z0-9\-._~+/]+=*/gi, 'key=***');
}

/** Returns a Promise that resolves after the given number of milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// LLMRouter
// ---------------------------------------------------------------------------

export interface LLMRouterOptions {
  /**
   * Custom tier-to-model mappings. Merges with smart defaults; custom entries
   * take precedence within the same tier.
   */
  tierModels?: Partial<Record<CognitiveTier, TierModelEntry[]>>;
  /**
   * RateLimiter instance. A shared default is created if not provided.
   */
  rateLimiter?: RateLimiter;
  /**
   * ConfigManager instance. A shared default is created if not provided.
   */
  configManager?: ConfigManager;
  /**
   * CostBreaker instance. A shared default is created if not provided.
   */
  costBreaker?: CostBreaker;
  /** Optional credential resolver. When provided, resolves API keys before model calls. */
  credentialResolver?: CredentialResolver;
}

export class LLMRouter {
  private readonly tierModels: Record<CognitiveTier, TierModelEntry[]>;
  private readonly rateLimiter: RateLimiter;
  private readonly configManager: ConfigManager;
  private readonly costBreaker: CostBreaker;
  private readonly credentialResolver?: CredentialResolver;

  constructor(options: LLMRouterOptions = {}) {
    this.configManager = options.configManager ?? new ConfigManager();
    this.costBreaker = options.costBreaker ?? new CostBreaker(this.configManager);
    this.credentialResolver = options.credentialResolver;

    // Load tier models: config file overrides > constructor overrides > smart defaults
    const configTiers = this.configManager.getTierModels();
    this.tierModels = {
      ...DEFAULT_TIER_MODELS,
      ...configTiers,
      ...options.tierModels,
    };

    this.rateLimiter = options.rateLimiter ?? new RateLimiter();
  }

  /**
   * Resolves a modelOverride string into a TierModelEntry[].
   * Accepts two formats:
   *   - "provider:modelId" (e.g., "anthropic:claude-3-5-sonnet-latest")
   *   - Bare modelId (e.g., "gpt-4o-mini") - scans all tiers for a match
   *
   * Returns a single-element array (no fallbacks for overrides).
   * Throws if provider is unknown or bare modelId is not found in any tier.
   */
  private _resolveOverride(modelOverride: string): TierModelEntry[] {
    if (modelOverride.includes(':')) {
      const [providerStr, ...modelParts] = modelOverride.split(':');
      const modelId = modelParts.join(':');
      const provider = providerStr as TierModelEntry['provider'];
      const validProviders: TierModelEntry['provider'][] = ['ollama', 'openai', 'anthropic', 'google'];

      if (!validProviders.includes(provider)) {
        throw new Error(`[LLMRouter] Unknown provider "${providerStr}" in modelOverride "${modelOverride}".`);
      }
      if (!modelId.trim()) {
        throw new Error(`[LLMRouter] Empty modelId in modelOverride "${modelOverride}".`);
      }

      return [{ modelId, provider, label: `Override: ${modelOverride}` }];
    }

    for (const tier of [1, 2, 3] as CognitiveTier[]) {
      const models = this.tierModels[tier];
      const match = models.find(m => m.modelId === modelOverride);
      if (match) return [match];
    }

    throw new Error(
      `[LLMRouter] modelOverride "${modelOverride}" not found in any tier. ` +
        `Use "provider:modelId" format (e.g., "openai:gpt-4o-mini").`
    );
  }

  /**
   * Executes a prompt at the given cognitive tier.
   *
   * For each model in the tier:
   *   1. Check budget via CostBreaker — throws if budget exceeded.
   *   2. Attempt up to MAX_RETRY_ATTEMPTS for transient errors (exponential backoff).
   *   3. On 429 or provider outage, fall back to the next model without retry.
   *
   * @param tier   - Cognitive tier (1, 2, or 3).
   * @param prompt - The user prompt to send.
   * @param opts   - Optional overrides for system prompt, maxOutputTokens, temperature.
   * @returns      A resolved LLMResponse.
   * @throws       The last error encountered if all models in the tier fail.
   */
  async execute(
    tier: CognitiveTier,
    prompt: string,
    opts: {
      systemPrompt?: string;
      maxOutputTokens?: number;
      temperature?: number;
      estimatedInputTokens?: number;
      modelOverride?: string;
    } = {}
  ): Promise<LLMResponse> {
    const models = opts.modelOverride
      ? this._resolveOverride(opts.modelOverride)
      : this.tierModels[tier];
    if (!models || models.length === 0) {
      throw new Error(`No models configured for Tier ${tier}.`);
    }

    // Rough pre-execution budget check using estimated tokens.
    // Defaults to 500 input + 512 output if caller does not provide estimates.
    const estimatedInputTokens = opts.estimatedInputTokens ?? 500;
    const estimatedOutputTokens = opts.maxOutputTokens ?? 512;

    let lastError: unknown;

    for (const entry of models) {
      // Pre-execution budget check
      const estimatedCost = this.costBreaker.estimateCost(
        entry.modelId,
        estimatedInputTokens,
        estimatedOutputTokens
      );
      const budgetCheck = this.costBreaker.checkBudget(estimatedCost);
      if (!budgetCheck.allowed) {
        throw new Error(
          `[CostBreaker] Budget exceeded for model "${entry.modelId}". ` +
            `Estimated: $${estimatedCost.toFixed(6)}, ` +
            `Remaining: $${budgetCheck.remaining.toFixed(6)}.`
        );
      }

      // Attempt with retry-on-transient-error
      try {
        const response = await this._callModelWithRetry(entry, prompt, opts);
        // Record actual usage if available
        if (response.usage) {
          this.costBreaker.recordUsage(
            entry.modelId,
            response.usage.promptTokens,
            response.usage.completionTokens
          );
        }
        return response;
      } catch (err) {
        const safe = err instanceof Error ? maskSecrets(err.message) : String(err);

        if (isRateLimitError(err)) {
          process.stderr.write(
            `[LLMRouter] 429 on "${entry.label}" — trying fallback. Error: ${safe}\n`
          );
          lastError = err;
          continue;
        }

        if (isProviderOutage(err)) {
          process.stderr.write(
            `[LLMRouter] Provider outage on "${entry.label}" — trying fallback. Error: ${safe}\n`
          );
          lastError = err;
          continue;
        }

        if (isAuthError(err) && this.credentialResolver) {
          this.credentialResolver.invalidate(entry.provider);
          process.stderr.write(
            `[LLMRouter] Auth error on "${entry.label}" — invalidated credential, trying fallback. Error: ${safe}\n`
          );
          lastError = err;
          continue;
        }

        // Any other error (bad API key, invalid model, etc.) is re-thrown immediately.
        throw err;
      }
    }

    // All models in the tier failed
    const lastMsg = lastError instanceof Error ? maskSecrets(lastError.message) : String(lastError);
    throw new Error(`All models in Tier ${tier} failed. Last error: ${lastMsg}`);
  }

  /**
   * Executes a prompt at the given cognitive tier, returning a structured object.
   *
   * Uses Vercel AI SDK generateObject() with a Zod schema for type-safe parsing.
   * Same retry/fallback/cost flow as execute().
   */
  async executeObject<T>(
    tier: CognitiveTier,
    prompt: string,
    schema: ZodType<T>,
    opts: {
      systemPrompt?: string;
      maxOutputTokens?: number;
      temperature?: number;
      estimatedInputTokens?: number;
      modelOverride?: string;
    } = {}
  ): Promise<LLMObjectResponse<T>> {
    const models = opts.modelOverride
      ? this._resolveOverride(opts.modelOverride)
      : this.tierModels[tier];

    if (!models || models.length === 0) {
      throw new Error(`No models configured for Tier ${tier}.`);
    }

    const estimatedInputTokens = opts.estimatedInputTokens ?? 500;
    const estimatedOutputTokens = opts.maxOutputTokens ?? 512;

    let lastError: unknown;

    for (const entry of models) {
      const estimatedCost = this.costBreaker.estimateCost(
        entry.modelId,
        estimatedInputTokens,
        estimatedOutputTokens
      );
      const budgetCheck = this.costBreaker.checkBudget(estimatedCost);
      if (!budgetCheck.allowed) {
        throw new Error(
          `[CostBreaker] Budget exceeded for model "${entry.modelId}". ` +
            `Estimated: $${estimatedCost.toFixed(6)}, ` +
            `Remaining: $${budgetCheck.remaining.toFixed(6)}.`
        );
      }

      try {
        const response = await this._callModelObjectWithRetry(entry, prompt, schema, opts);
        if (response.usage) {
          this.costBreaker.recordUsage(
            entry.modelId,
            response.usage.promptTokens,
            response.usage.completionTokens
          );
        }
        return response;
      } catch (err) {
        const safe = err instanceof Error ? maskSecrets(err.message) : String(err);

        if (isRateLimitError(err)) {
          process.stderr.write(
            `[LLMRouter] 429 on "${entry.label}" - trying fallback. Error: ${safe}\n`
          );
          lastError = err;
          continue;
        }

        if (isProviderOutage(err)) {
          process.stderr.write(
            `[LLMRouter] Provider outage on "${entry.label}" - trying fallback. Error: ${safe}\n`
          );
          lastError = err;
          continue;
        }

        if (isAuthError(err) && this.credentialResolver) {
          this.credentialResolver.invalidate(entry.provider);
          process.stderr.write(
            `[LLMRouter] Auth error on "${entry.label}" — invalidated credential, trying fallback. Error: ${safe}\n`
          );
          lastError = err;
          continue;
        }

        throw err;
      }
    }

    const lastMsg = lastError instanceof Error ? maskSecrets(lastError.message) : String(lastError);
    throw new Error(`All models in Tier ${tier} failed. Last error: ${lastMsg}`);
  }

  /**
   * Calls a single model with exponential backoff retry for transient errors.
   * Up to MAX_RETRY_ATTEMPTS attempts before re-throwing the last transient error.
   */
  private async _callModelWithRetry(
    entry: TierModelEntry,
    prompt: string,
    opts: {
      systemPrompt?: string;
      maxOutputTokens?: number;
      temperature?: number;
    }
  ): Promise<LLMResponse> {
    let attempt = 0;
    let lastError: unknown;

    while (attempt < MAX_RETRY_ATTEMPTS) {
      try {
        return await this._callModel(entry, prompt, opts);
      } catch (err) {
        if (isTransientError(err)) {
          lastError = err;
          attempt++;
          if (attempt < MAX_RETRY_ATTEMPTS) {
            const delayMs = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
            const safe = err instanceof Error ? maskSecrets(err.message) : String(err);
            process.stderr.write(
              `[LLMRouter] Transient error on "${entry.label}" (attempt ${attempt}/${MAX_RETRY_ATTEMPTS}), ` +
                `retrying in ${delayMs}ms. Error: ${safe}\n`
            );
            await sleep(delayMs);
          }
          continue;
        }
        // Non-transient error: propagate immediately
        throw err;
      }
    }

    // All retry attempts exhausted for transient errors — propagate to trigger fallback
    throw lastError;
  }

  /**
   * Calls a single model through the rate limiter.
   */
  private async _callModel(
    entry: TierModelEntry,
    prompt: string,
    opts: {
      systemPrompt?: string;
      maxOutputTokens?: number;
      temperature?: number;
    }
  ): Promise<LLMResponse> {
    let apiKeyForProvider: string | undefined;
    if (this.credentialResolver && entry.provider !== 'ollama') {
      try {
        const cred = await this.credentialResolver.resolve(entry.provider);
        if (cred) {
          apiKeyForProvider = cred.apiKey;
        }
      } catch {
        // Credential resolution failed — fall through to factory env var lookup
      }
    }
    const model = resolveModel(entry, apiKeyForProvider);

    const start = performance.now();

    const result = await this.rateLimiter.wrap(entry.provider, entry.modelId, () =>
      generateText({
        model,
        prompt,
        system: opts.systemPrompt,
        maxOutputTokens: opts.maxOutputTokens ?? 1024,
        temperature: opts.temperature ?? 0.7,
      })
    );

    const latencyMs = Math.round(performance.now() - start);

    // AI SDK v6: usage fields are inputTokens / outputTokens / totalTokens
    const usageData = result.usage;

    return {
      text: result.text,
      model: entry.modelId,
      provider: entry.provider,
      latencyMs,
      usage:
        usageData &&
        usageData.inputTokens !== undefined &&
        usageData.outputTokens !== undefined
          ? {
              promptTokens: usageData.inputTokens,
              completionTokens: usageData.outputTokens,
              totalTokens: usageData.totalTokens ?? usageData.inputTokens + usageData.outputTokens,
            }
          : undefined,
    };
  }

  /**
   * Calls a single model for structured output with retry/backoff for transient errors.
   */
  private async _callModelObjectWithRetry<T>(
    entry: TierModelEntry,
    prompt: string,
    schema: ZodType<T>,
    opts: {
      systemPrompt?: string;
      maxOutputTokens?: number;
      temperature?: number;
    }
  ): Promise<LLMObjectResponse<T>> {
    let attempt = 0;
    let lastError: unknown;

    while (attempt < MAX_RETRY_ATTEMPTS) {
      try {
        return await this._callModelObject(entry, prompt, schema, opts);
      } catch (err) {
        if (isTransientError(err)) {
          lastError = err;
          attempt++;
          if (attempt < MAX_RETRY_ATTEMPTS) {
            const delayMs = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
            const safe = err instanceof Error ? maskSecrets(err.message) : String(err);
            process.stderr.write(
              `[LLMRouter] Transient error on "${entry.label}" (attempt ${attempt}/${MAX_RETRY_ATTEMPTS}), ` +
                `retrying in ${delayMs}ms. Error: ${safe}\n`
            );
            await sleep(delayMs);
          }
          continue;
        }
        throw err;
      }
    }

    throw lastError;
  }

  /**
   * Calls a single model through the rate limiter for structured output.
   */
  private async _callModelObject<T>(
    entry: TierModelEntry,
    prompt: string,
    schema: ZodType<T>,
    opts: {
      systemPrompt?: string;
      maxOutputTokens?: number;
      temperature?: number;
    }
  ): Promise<LLMObjectResponse<T>> {
    let apiKeyForProvider: string | undefined;
    if (this.credentialResolver && entry.provider !== 'ollama') {
      try {
        const cred = await this.credentialResolver.resolve(entry.provider);
        if (cred) {
          apiKeyForProvider = cred.apiKey;
        }
      } catch {
        // Credential resolution failed — fall through to factory env var lookup
      }
    }
    const model = resolveModel(entry, apiKeyForProvider);
    const start = performance.now();

    const result = await this.rateLimiter.wrap(entry.provider, entry.modelId, () =>
      generateObject({
        model,
        prompt,
        system: opts.systemPrompt,
        schema,
        maxOutputTokens: opts.maxOutputTokens ?? 1024,
        temperature: opts.temperature ?? 0.2,
      })
    );

    const latencyMs = Math.round(performance.now() - start);
    const usageData = result.usage;

    return {
      object: result.object,
      model: entry.modelId,
      provider: entry.provider,
      latencyMs,
      usage:
        usageData &&
        usageData.inputTokens !== undefined &&
        usageData.outputTokens !== undefined
          ? {
              promptTokens: usageData.inputTokens,
              completionTokens: usageData.outputTokens,
              totalTokens: usageData.totalTokens ?? usageData.inputTokens + usageData.outputTokens,
            }
          : undefined,
    };
  }

  // ---------------------------------------------------------------------------
  // Embedding
  // ---------------------------------------------------------------------------

  /** Provider → default embedding model map. */
  private static readonly EMBEDDING_MODELS: Record<string, { modelId: string; provider: string }> = {
    openai: { modelId: 'text-embedding-3-small', provider: 'openai' },
    ollama: { modelId: 'nomic-embed-text', provider: 'ollama' },
    google: { modelId: 'text-embedding-004', provider: 'google' },
    // Anthropic has no embedding API — fall through to openai
    anthropic: { modelId: 'text-embedding-3-small', provider: 'openai' },
  };

  /**
   * Returns the embedding model ID for a given provider.
   */
  private _getEmbeddingModelId(provider: string): { modelId: string; provider: string } {
    return LLMRouter.EMBEDDING_MODELS[provider] ?? LLMRouter.EMBEDDING_MODELS['openai'];
  }

  /**
   * Resolves a provider + model ID into a Vercel AI SDK EmbeddingModelV1 instance.
   */
  private _resolveEmbeddingModel(provider: string, modelId: string, apiKey?: string): any {
    switch (provider) {
      case 'ollama': {
        const ollamaUrl = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
        const prov = createOllamaProvider(ollamaUrl);
        return prov.textEmbeddingModel(modelId);
      }
      case 'openai': {
        const prov = createOpenAIProvider(apiKey);
        return prov.textEmbeddingModel(modelId);
      }
      case 'google': {
        const prov = createGoogleProvider(apiKey);
        return prov.textEmbeddingModel(modelId);
      }
      default: {
        // Default to openai for unknown providers
        const prov = createOpenAIProvider(apiKey);
        return prov.textEmbeddingModel(modelId);
      }
    }
  }

  /**
   * Calls embed with retry for transient errors.
   */
  private async _callEmbedWithRetry(
    provider: string,
    modelId: string,
    text: string
  ): Promise<{ embedding: number[]; usage?: { tokens: number } }> {
    let attempt = 0;
    let lastError: unknown;

    while (attempt < MAX_RETRY_ATTEMPTS) {
      try {
        return await this._callEmbed(provider, modelId, text);
      } catch (err) {
        if (isTransientError(err)) {
          lastError = err;
          attempt++;
          if (attempt < MAX_RETRY_ATTEMPTS) {
            const delayMs = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
            await sleep(delayMs);
          }
          continue;
        }
        throw err;
      }
    }

    throw lastError;
  }

  /**
   * Single embed call via Vercel AI SDK.
   */
  private async _callEmbed(
    provider: string,
    modelId: string,
    text: string
  ): Promise<{ embedding: number[]; usage?: { tokens: number } }> {
    let apiKeyForProvider: string | undefined;
    if (this.credentialResolver && provider !== 'ollama') {
      try {
        const cred = await this.credentialResolver.resolve(provider as ProviderName);
        if (cred) {
          apiKeyForProvider = cred.apiKey;
        }
      } catch {
        // Fall through to env var
      }
    }
    const model = this._resolveEmbeddingModel(provider, modelId, apiKeyForProvider);

    const result = await this.rateLimiter.wrap(provider, modelId, () =>
      aiEmbed({ model, value: text })
    );

    return {
      embedding: result.embedding as unknown as number[],
      usage: result.usage
        ? { tokens: (result.usage as { tokens?: number }).tokens ?? 0 }
        : undefined,
    };
  }

  /**
   * Generates an embedding for the given text at the specified cognitive tier.
   *
   * Uses the tier to determine which provider to route through, then maps to
   * the provider's default embedding model. Full retry/fallback/cost-tracking
   * parity with execute().
   *
   * @param tier   - Cognitive tier (1, 2, or 3) for provider selection.
   * @param text   - The text to embed.
   * @param opts   - Optional overrides.
   * @returns      An LLMEmbeddingResponse with the embedding vector.
   */
  async embed(
    tier: CognitiveTier,
    text: string,
    opts?: { modelOverride?: string }
  ): Promise<LLMEmbeddingResponse> {
    const models = this.tierModels[tier];
    if (!models || models.length === 0) {
      throw new Error(`No models configured for Tier ${tier}.`);
    }

    // Build list of embedding model candidates from tier providers
    const candidates: Array<{ modelId: string; provider: string; label: string }> = [];

    if (opts?.modelOverride) {
      if (opts.modelOverride.includes(':')) {
        const [prov, ...parts] = opts.modelOverride.split(':');
        candidates.push({ modelId: parts.join(':'), provider: prov, label: `Override: ${opts.modelOverride}` });
      } else {
        candidates.push({ modelId: opts.modelOverride, provider: 'openai', label: `Override: ${opts.modelOverride}` });
      }
    } else {
      for (const entry of models) {
        const emb = this._getEmbeddingModelId(entry.provider);
        // Deduplicate by modelId+provider
        if (!candidates.some(c => c.modelId === emb.modelId && c.provider === emb.provider)) {
          candidates.push({ ...emb, label: `Embedding: ${emb.provider}/${emb.modelId}` });
        }
      }
    }

    // Pre-execution budget check (estimate 256 tokens for typical text)
    const estimatedTokens = Math.max(Math.ceil(text.length / 4), 64);

    let lastError: unknown;

    for (const candidate of candidates) {
      const estimatedCost = this.costBreaker.estimateCost(candidate.modelId, estimatedTokens, 0);
      const budgetCheck = this.costBreaker.checkBudget(estimatedCost);
      if (!budgetCheck.allowed) {
        throw new Error(
          `[CostBreaker] Budget exceeded for embedding model "${candidate.modelId}". ` +
            `Estimated: $${estimatedCost.toFixed(6)}, ` +
            `Remaining: $${budgetCheck.remaining.toFixed(6)}.`
        );
      }

      try {
        const start = performance.now();
        const result = await this._callEmbedWithRetry(candidate.provider, candidate.modelId, text);
        const latencyMs = Math.round(performance.now() - start);

        // Record actual usage
        if (result.usage) {
          this.costBreaker.recordUsage(candidate.modelId, result.usage.tokens, 0);
        }

        return {
          embedding: result.embedding,
          dimensions: result.embedding.length,
          model: candidate.modelId,
          provider: candidate.provider as import('./types.js').ProviderName,
          latencyMs,
          usage: result.usage,
        };
      } catch (err) {
        if (isRateLimitError(err) || isProviderOutage(err)) {
          lastError = err;
          continue;
        }
        if (isAuthError(err) && this.credentialResolver) {
          this.credentialResolver.invalidate(candidate.provider as ProviderName);
          lastError = err;
          continue;
        }
        throw err;
      }
    }

    const lastMsg = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`All embedding models in Tier ${tier} failed. Last error: ${lastMsg}`);
  }

  // ---------------------------------------------------------------------------
  // Diagnostics
  // ---------------------------------------------------------------------------

  /**
   * Returns the model list for a given tier. Useful for diagnostics.
   */
  getModelsForTier(tier: CognitiveTier): TierModelEntry[] {
    return this.tierModels[tier] ?? [];
  }

  /**
   * Returns the underlying RateLimiter instance.
   */
  getRateLimiter(): RateLimiter {
    return this.rateLimiter;
  }

  /**
   * Returns the CostBreaker instance for external inspection or testing.
   */
  getCostBreaker(): CostBreaker {
    return this.costBreaker;
  }

  /**
   * Returns the ConfigManager instance for external inspection or testing.
   */
  getConfigManager(): ConfigManager {
    return this.configManager;
  }
}
