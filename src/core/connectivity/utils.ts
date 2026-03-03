/**
 * Connectivity utility helpers.
 *
 * maskKey       — Masks API keys for safe console output (e.g., sk-...abcd).
 * parseQuotaHeaders — Parses provider-specific rate limit headers with N/A fallback.
 *
 * Provider header names:
 *   OpenAI:     x-ratelimit-remaining-requests / x-ratelimit-reset-requests
 *   Anthropic:  anthropic-ratelimit-requests-remaining / anthropic-ratelimit-requests-reset
 *   Gemini:     (does not expose quota headers — falls back to 'N/A')
 */

import type { QuotaInfo } from './types.js';

/**
 * Masks an API key for safe console output.
 *
 * Keeps the first 3 characters (e.g., "sk-") and the last 4 characters,
 * replacing the middle with "...". Very short keys (<= 8 chars) are fully
 * masked as "***".
 *
 * @example
 *   maskKey("sk-abc123defghijklXYZW") // "sk-...XYZW"
 *   maskKey("short")                  // "***"
 */
export function maskKey(key: string): string {
  if (!key || key.length <= 8) return '***';
  const prefix = key.slice(0, 3);
  const suffix = key.slice(-4);
  return `${prefix}...${suffix}`;
}

/**
 * Parses quota (rate limit) information from provider response headers.
 *
 * Tries OpenAI headers first, then Anthropic headers.
 * Falls back to 'N/A' for providers that omit rate limit headers (e.g., Gemini, Ollama).
 *
 * @param headers - A case-normalised header map (lower-case keys).
 * @returns QuotaInfo with `remaining` and `reset` fields.
 */
export function parseQuotaHeaders(headers: Record<string, string>): QuotaInfo {
  // Normalise to lower-case to handle case variations
  const norm: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    norm[k.toLowerCase()] = v;
  }

  const remaining =
    norm['x-ratelimit-remaining-requests'] ||                // OpenAI
    norm['anthropic-ratelimit-requests-remaining'] ||        // Anthropic
    'N/A';

  const reset =
    norm['x-ratelimit-reset-requests'] ||                    // OpenAI
    norm['anthropic-ratelimit-requests-reset'] ||            // Anthropic
    'N/A';

  return { remaining, reset };
}
