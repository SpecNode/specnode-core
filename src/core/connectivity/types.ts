/**
 * Core type definitions for SpecNode LLM connectivity layer.
 */

/**
 * Cognitive tier levels for routing LLM requests.
 * - Tier 1: Local (Ollama) — fast, free, private
 * - Tier 2: Cloud lightweight (GPT-4o-mini) — cost-efficient
 * - Tier 3: Cloud powerful (Claude 3.5 Sonnet) — highest capability
 */
export type CognitiveTier = 1 | 2 | 3;

/**
 * Provider identifiers for supported LLM backends.
 */
export type ProviderName = 'ollama' | 'openai' | 'anthropic' | 'google';

/**
 * Configuration for a single LLM provider.
 */
export interface ProviderConfig {
  /** Provider backend name. */
  name: ProviderName;
  /** Base URL for local providers (e.g., Ollama). */
  baseUrl?: string;
  /** API key for cloud providers. Loaded from environment variables. */
  apiKey?: string;
}

/**
 * A unified LLM request, provider-agnostic.
 */
export interface LLMRequest {
  /** The fully resolved model ID (e.g., "gpt-4o-mini", "claude-3-5-sonnet-latest"). */
  model: string;
  /** The provider that will handle this request. */
  provider: ProviderName;
  /** The prompt to send to the model. */
  prompt: string;
  /** Optional system prompt to prepend. */
  systemPrompt?: string;
  /** Maximum tokens to generate. Defaults to 1024. */
  maxTokens?: number;
  /** Temperature for sampling. Defaults to 0.7. */
  temperature?: number;
}

/**
 * A unified LLM response, provider-agnostic.
 */
export interface LLMResponse {
  /** The raw text content of the response. */
  text: string;
  /** The model that generated this response. */
  model: string;
  /** The provider that handled the request. */
  provider: ProviderName;
  /** Response latency in milliseconds. */
  latencyMs: number;
  /** Token usage statistics, if available. */
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  /** Rate limit metadata from response headers, if available. */
  rateLimitInfo?: {
    remaining: string;
    reset: string;
  };
}

/**
 * A unified LLM structured-object response, provider-agnostic.
 * Returned by LLMRouter.executeObject<T>().
 */
export interface LLMObjectResponse<T> {
  /** The parsed object matching the provided Zod schema. */
  object: T;
  /** The model that generated this response. */
  model: string;
  /** The provider that handled this request. */
  provider: ProviderName;
  /** Response latency in milliseconds. */
  latencyMs: number;
  /** Token usage statistics, if available. */
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/**
 * Tier-to-model mapping entry used in routing decisions.
 */
export interface TierModelMapping {
  tier: CognitiveTier;
  /** Ordered list of models to try; first is preferred, rest are fallbacks. */
  models: TierModelEntry[];
}

/**
 * A single model entry within a tier.
 */
export interface TierModelEntry {
  /** Fully resolved model ID as accepted by the provider SDK. */
  modelId: string;
  /** Provider that serves this model. */
  provider: ProviderName;
  /** Human-readable label for logs/diagnostics. */
  label: string;
}

/**
 * Rate-limit header information parsed from provider responses.
 */
export interface QuotaInfo {
  remaining: string;
  reset: string;
}

/**
 * A unified LLM embedding response, provider-agnostic.
 * Returned by LLMRouter.embed().
 */
export interface LLMEmbeddingResponse {
  /** The embedding vector. */
  embedding: number[];
  /** Number of dimensions in the embedding. */
  dimensions: number;
  /** The model that generated this embedding. */
  model: string;
  /** The provider that handled the request. */
  provider: ProviderName;
  /** Response latency in milliseconds. */
  latencyMs: number;
  /** Token usage statistics, if available. */
  usage?: { tokens: number };
}

/**
 * Parses quota information from provider response headers.
 * Handles header name differences across OpenAI, Anthropic, and Google.
 */
export function parseQuotaInfo(headers: Record<string, string>): QuotaInfo {
  return {
    remaining:
      headers['x-ratelimit-remaining-requests'] ||
      headers['anthropic-ratelimit-requests-remaining'] ||
      'Unknown',
    reset:
      headers['x-ratelimit-reset-requests'] ||
      headers['anthropic-ratelimit-requests-reset'] ||
      'Unknown',
  };
}
