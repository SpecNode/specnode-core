import { Tiktoken } from 'js-tiktoken/lite';
import o200k_base from 'js-tiktoken/ranks/o200k_base';

// Module-level singleton — constructor has startup cost; create once and reuse.
const enc = new Tiktoken(o200k_base);

/**
 * Count BPE tokens in a text string using the o200k_base encoding (GPT-4o family).
 */
export function countTokens(text: string): number {
  return enc.encode(text).length;
}

/**
 * TokenCounter class providing semantic aliases for countTokens.
 */
export class TokenCounter {
  /**
   * Count tokens in a file's content string.
   */
  countFile(content: string): number {
    return countTokens(content);
  }

  /**
   * Count tokens in a repomap text string (semantic alias for clarity).
   */
  countMap(mapText: string): number {
    return countTokens(mapText);
  }
}
