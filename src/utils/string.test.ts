import { describe, it, expect } from 'vitest';
import { levenshteinDistance, similarity } from './string.js';

// ---------------------------------------------------------------------------
// levenshteinDistance
// ---------------------------------------------------------------------------

describe('levenshteinDistance', () => {
  it('returns 0 for identical strings', () => {
    expect(levenshteinDistance('hello', 'hello')).toBe(0);
  });

  it('returns the length of b when a is empty', () => {
    expect(levenshteinDistance('', 'abc')).toBe(3);
  });

  it('returns the length of a when b is empty', () => {
    expect(levenshteinDistance('abc', '')).toBe(3);
  });

  it('returns 0 for both empty strings', () => {
    expect(levenshteinDistance('', '')).toBe(0);
  });

  it('handles single-character substitution', () => {
    expect(levenshteinDistance('cat', 'cut')).toBe(1);
  });

  it('handles multi-character edits', () => {
    // "kitten" -> "sitting" = 3 edits (classic example)
    expect(levenshteinDistance('kitten', 'sitting')).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// similarity
// ---------------------------------------------------------------------------

describe('similarity', () => {
  it('returns 1.0 for equal strings', () => {
    expect(similarity('hello', 'hello')).toBe(1.0);
  });

  it('returns 0.0 for completely different strings of same length', () => {
    // "abc" vs "xyz" — all three chars differ, distance = 3, max = 3 -> 1 - 1 = 0
    expect(similarity('abc', 'xyz')).toBe(0.0);
  });

  it('returns a value between 0 and 1 for partial matches', () => {
    const s = similarity('hello', 'helo');
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThan(1);
  });

  it('returns 1.0 for both empty strings', () => {
    expect(similarity('', '')).toBe(1.0);
  });

  it('returns 0.0 when one string is empty and the other is not', () => {
    // distance = length of non-empty string, max = length of non-empty string -> ratio = 0
    expect(similarity('', 'hello')).toBe(0.0);
    expect(similarity('world', '')).toBe(0.0);
  });
});
