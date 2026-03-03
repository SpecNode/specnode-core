/**
 * String Utilities
 *
 * Lightweight string distance / similarity helpers used by StrictValidator
 * to enforce the Fuzzy Barrier rule on node abstracts.
 */

// ---------------------------------------------------------------------------
// Levenshtein distance
// ---------------------------------------------------------------------------

/**
 * Returns the Levenshtein edit distance between two strings.
 * An empty-string guard is applied so callers never receive NaN.
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  // Build matrix row-by-row (O(a*b) time, O(b) space)
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const substitutionCost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,                    // deletion
        curr[j - 1] + 1,               // insertion
        prev[j - 1] + substitutionCost // substitution
      );
    }
    prev.splice(0, prev.length, ...curr);
  }

  return prev[b.length];
}

// ---------------------------------------------------------------------------
// Similarity ratio
// ---------------------------------------------------------------------------

/**
 * Returns a normalised similarity ratio in the range [0, 1].
 *   1.0 = identical strings (or both empty)
 *   0.0 = completely different / one is empty
 *
 * Formula: `1 - (editDistance / max(a.length, b.length))`
 */
export function similarity(a: string, b: string): number {
  if (a.length === 0 && b.length === 0) return 1.0;
  const maxLen = Math.max(a.length, b.length);
  return 1 - levenshteinDistance(a, b) / maxLen;
}
