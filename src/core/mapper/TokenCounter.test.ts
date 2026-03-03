import { describe, it, expect } from 'vitest';
import { countTokens, TokenCounter } from './TokenCounter.js';

// ---------------------------------------------------------------------------
// countTokens (module-level function)
// ---------------------------------------------------------------------------

describe('countTokens', () => {
  it('returns 0 for empty string', () => {
    expect(countTokens('')).toBe(0);
  });

  it('returns a positive count for non-empty text', () => {
    expect(countTokens('Hello, world!')).toBeGreaterThan(0);
  });

  it('is deterministic for the same input', () => {
    const text = 'The quick brown fox jumps over the lazy dog.';
    expect(countTokens(text)).toBe(countTokens(text));
  });
});

// ---------------------------------------------------------------------------
// TokenCounter class
// ---------------------------------------------------------------------------

describe('TokenCounter', () => {
  it('countFile delegates to countTokens', () => {
    const tc = new TokenCounter();
    const text = 'export function hello() { return 42; }';
    expect(tc.countFile(text)).toBe(countTokens(text));
  });

  it('countMap delegates to countTokens', () => {
    const tc = new TokenCounter();
    const text = 'src/index.ts → class App';
    expect(tc.countMap(text)).toBe(countTokens(text));
  });

  it('countFile and countMap return same result for same input', () => {
    const tc = new TokenCounter();
    const text = 'const x = 1;';
    expect(tc.countFile(text)).toBe(tc.countMap(text));
  });
});
