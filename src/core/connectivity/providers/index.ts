/**
 * Provider factory functions for SpecNode's connectivity layer.
 *
 * Each factory creates a Vercel AI SDK-compatible provider instance.
 * API keys are loaded from environment variables (Project-Local First via dotenv).
 *
 * Environment variables expected:
 *   OPENAI_API_KEY           — OpenAI (Tier 2)
 *   ANTHROPIC_API_KEY        — Anthropic (Tier 3)
 *   GOOGLE_GENERATIVE_AI_KEY — Google Gemini (Tier 3 fallback)
 *
 * Load dotenv before calling any factory:
 *   import 'dotenv/config';
 */

import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOllama } from 'ollama-ai-provider';
import type { LanguageModelV3 } from '@ai-sdk/provider';
import type { TierModelEntry } from '../types.js';

/**
 * Creates an OpenAI provider instance.
 * Reads OPENAI_API_KEY from the environment.
 *
 * @throws {Error} If OPENAI_API_KEY is not set.
 */
export function createOpenAIProvider(apiKey?: string) {
  const key = apiKey ?? process.env.OPENAI_API_KEY;
  if (!key) {
    throw new Error('OPENAI_API_KEY is not set. Configure it in your project .env file or run `sn connect openai`.');
  }
  return createOpenAI({ apiKey: key });
}

/**
 * Creates an Anthropic provider instance.
 * Reads ANTHROPIC_API_KEY from the environment.
 *
 * @throws {Error} If ANTHROPIC_API_KEY is not set.
 */
export function createAnthropicProvider(apiKey?: string) {
  const key = apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!key) {
    throw new Error('ANTHROPIC_API_KEY is not set. Configure it in your project .env file or run `sn connect anthropic`.');
  }
  return createAnthropic({ apiKey: key });
}

/**
 * Creates a Google Generative AI provider instance.
 * Reads GOOGLE_GENERATIVE_AI_KEY from the environment.
 *
 * @throws {Error} If GOOGLE_GENERATIVE_AI_KEY is not set.
 */
export function createGoogleProvider(apiKey?: string) {
  const key = apiKey ?? process.env.GOOGLE_GENERATIVE_AI_KEY;
  if (!key) {
    throw new Error(
      'GOOGLE_GENERATIVE_AI_KEY is not set. Configure it in your project .env file or run `sn connect google`.'
    );
  }
  return createGoogleGenerativeAI({ apiKey: key });
}

/**
 * Creates an Ollama provider instance for local inference.
 *
 * @param baseUrl - Ollama server URL. Defaults to http://localhost:11434.
 */
export function createOllamaProvider(baseUrl = 'http://localhost:11434') {
  return createOllama({ baseURL: `${baseUrl}/api` });
}

/**
 * Provider registry — maps provider names to their factory functions.
 * Use this to dynamically create provider instances by name.
 */
export const providerFactories = {
  openai: createOpenAIProvider,
  anthropic: createAnthropicProvider,
  google: createGoogleProvider,
  ollama: () => createOllamaProvider(),
} as const;

export type ProviderFactoryKey = keyof typeof providerFactories;

/**
 * Resolves a TierModelEntry into a Vercel AI SDK LanguageModelV3 instance.
 * Accepts an optional apiKey to inject credentials explicitly.
 * If no apiKey provided, factories fall back to process.env.
 */
export function resolveModel(entry: TierModelEntry, apiKey?: string): LanguageModelV3 {
  switch (entry.provider) {
    case 'ollama': {
      const ollamaUrl = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
      const provider = createOllamaProvider(ollamaUrl);
      return provider(entry.modelId) as unknown as LanguageModelV3;
    }
    case 'openai': {
      const provider = createOpenAIProvider(apiKey);
      return provider(entry.modelId) as unknown as LanguageModelV3;
    }
    case 'anthropic': {
      const provider = createAnthropicProvider(apiKey);
      return provider(entry.modelId) as unknown as LanguageModelV3;
    }
    case 'google': {
      const provider = createGoogleProvider(apiKey);
      return provider(entry.modelId) as unknown as LanguageModelV3;
    }
    default: {
      const _exhaustive: never = entry.provider;
      throw new Error(`Unknown provider: ${String(_exhaustive)}`);
    }
  }
}
