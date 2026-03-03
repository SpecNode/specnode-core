import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest';
import { RateLimiter } from './RateLimiter.js';

// ---------------------------------------------------------------------------
// RateLimiter — real Bottleneck with minTime=0 for fast tests
// ---------------------------------------------------------------------------

describe('RateLimiter', () => {
  let limiter: RateLimiter;

  beforeEach(() => {
    // Suppress stderr output from queue creation
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    limiter = new RateLimiter({ maxConcurrent: 10, minTime: 0 });
  });

  afterEach(async () => {
    await limiter.shutdown();
    vi.restoreAllMocks();
  });

  it('executes and returns result', async () => {
    const result = await limiter.wrap('openai', 'gpt-4o', async () => 42);
    expect(result).toBe(42);
  });

  it('creates separate queues per provider:model key', async () => {
    await limiter.wrap('openai', 'gpt-4o', async () => 1);
    await limiter.wrap('anthropic', 'claude', async () => 2);
    expect(limiter.queueCount()).toBe(2);
  });

  it('queueCount starts at 0', () => {
    expect(limiter.queueCount()).toBe(0);
  });

  it('queueCount increases per new key', async () => {
    await limiter.wrap('a', 'x', async () => {});
    expect(limiter.queueCount()).toBe(1);
    await limiter.wrap('b', 'y', async () => {});
    expect(limiter.queueCount()).toBe(2);
    // Same key — no new queue
    await limiter.wrap('a', 'x', async () => {});
    expect(limiter.queueCount()).toBe(2);
  });
});
