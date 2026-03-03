import { describe, it, expect } from 'vitest';
import { maskKey, parseQuotaHeaders } from './utils.js';

// ---------------------------------------------------------------------------
// maskKey
// ---------------------------------------------------------------------------

describe('maskKey', () => {
  it('returns *** for empty string', () => {
    expect(maskKey('')).toBe('***');
  });

  it('returns *** for short key (≤8 chars)', () => {
    expect(maskKey('abcdefgh')).toBe('***');
  });

  it('masks a normal key keeping first 3 and last 4', () => {
    expect(maskKey('sk-abc123defghijklXYZW')).toBe('sk-...XYZW');
  });

  it('handles sk- prefix correctly', () => {
    const key = 'sk-1234567890abcdef';
    const masked = maskKey(key);
    expect(masked).toMatch(/^sk-\.\.\..{4}$/);
    expect(masked.endsWith('cdef')).toBe(true);
  });

  it('masks a 9-char key (boundary — just above threshold)', () => {
    const key = '123456789';
    expect(maskKey(key)).toBe('123...6789');
  });
});

// ---------------------------------------------------------------------------
// parseQuotaHeaders
// ---------------------------------------------------------------------------

describe('parseQuotaHeaders', () => {
  it('parses OpenAI rate limit headers', () => {
    const result = parseQuotaHeaders({
      'x-ratelimit-remaining-requests': '42',
      'x-ratelimit-reset-requests': '1s',
    });
    expect(result).toEqual({ remaining: '42', reset: '1s' });
  });

  it('parses Anthropic rate limit headers', () => {
    const result = parseQuotaHeaders({
      'anthropic-ratelimit-requests-remaining': '10',
      'anthropic-ratelimit-requests-reset': '2024-01-01T00:00:00Z',
    });
    expect(result).toEqual({ remaining: '10', reset: '2024-01-01T00:00:00Z' });
  });

  it('returns N/A for missing headers', () => {
    const result = parseQuotaHeaders({});
    expect(result).toEqual({ remaining: 'N/A', reset: 'N/A' });
  });

  it('normalizes mixed-case header names', () => {
    const result = parseQuotaHeaders({
      'X-RateLimit-Remaining-Requests': '99',
      'X-RateLimit-Reset-Requests': '5s',
    });
    expect(result).toEqual({ remaining: '99', reset: '5s' });
  });

  it('prefers OpenAI headers when both providers present', () => {
    const result = parseQuotaHeaders({
      'x-ratelimit-remaining-requests': '50',
      'x-ratelimit-reset-requests': '2s',
      'anthropic-ratelimit-requests-remaining': '10',
      'anthropic-ratelimit-requests-reset': '5s',
    });
    expect(result.remaining).toBe('50');
    expect(result.reset).toBe('2s');
  });
});
