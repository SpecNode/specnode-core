/**
 * RateLimiter — per-provider-model throttling using Bottleneck.Group.
 *
 * Each unique `provider:model` key gets its own independent Bottleneck queue,
 * ensuring that a 429 on one model does not block unrelated models.
 *
 * Default limits (conservative):
 *   - maxConcurrent: 5 simultaneous requests per model
 *   - minTime: 200ms between requests (5 req/s max per model)
 *
 * These can be overridden per-limiter via the constructor options.
 */

import Bottleneck from 'bottleneck';

/**
 * Options for configuring the RateLimiter.
 */
export interface RateLimiterOptions {
  /**
   * Maximum number of concurrent requests per model.
   * Defaults to 5.
   */
  maxConcurrent?: number;
  /**
   * Minimum time in milliseconds between consecutive requests per model.
   * Defaults to 200ms (5 req/s).
   */
  minTime?: number;
}

/**
 * Masks a sensitive string (e.g., model name with embedded key fragments)
 * for safe log output. Keeps only the first 8 and last 4 characters.
 * For typical model IDs (e.g., "gpt-4o-mini"), this is a no-op.
 */
function maskSensitive(value: string): string {
  if (value.length <= 12) return value;
  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

/**
 * Builds the queue key for a provider+model pair.
 * Format: "provider:modelId"
 */
function buildKey(provider: string, modelId: string): string {
  return `${provider}:${modelId}`;
}

export class RateLimiter {
  private readonly group: Bottleneck.Group;
  private readonly options: Required<RateLimiterOptions>;

  constructor(options: RateLimiterOptions = {}) {
    this.options = {
      maxConcurrent: options.maxConcurrent ?? 5,
      minTime: options.minTime ?? 200,
    };

    this.group = new Bottleneck.Group({
      maxConcurrent: this.options.maxConcurrent,
      minTime: this.options.minTime,
    });

    // Log throttling events without leaking sensitive info
    this.group.on('created', (limiter, key) => {
      const safeKey = maskSensitive(key);
      process.stderr.write(
        `[RateLimiter] New queue created for "${safeKey}" ` +
          `(maxConcurrent=${this.options.maxConcurrent}, minTime=${this.options.minTime}ms)\n`
      );
    });
  }

  /**
   * Wraps an async function with rate limiting scoped to the given provider+model pair.
   *
   * @param provider - Provider name (e.g., "openai", "anthropic").
   * @param modelId  - Model identifier (e.g., "gpt-4o-mini").
   * @param fn       - The async function to throttle.
   * @returns A promise resolving to the function's return value.
   *
   * @example
   * const result = await limiter.wrap('openai', 'gpt-4o-mini', () =>
   *   generateText({ model: openai('gpt-4o-mini'), prompt: 'Hello' })
   * );
   */
  async wrap<T>(provider: string, modelId: string, fn: () => Promise<T>): Promise<T> {
    const key = buildKey(provider, modelId);
    const limiterForKey = this.group.key(key);
    return limiterForKey.schedule(fn);
  }

  /**
   * Returns the number of active queues currently managed.
   * Useful for diagnostics and testing.
   */
  queueCount(): number {
    return this.group.keys().length;
  }

  /**
   * Drains all pending jobs and stops the group.
   * Call this during graceful shutdown.
   */
  async shutdown(): Promise<void> {
    await this.group.disconnect(false);
  }
}
