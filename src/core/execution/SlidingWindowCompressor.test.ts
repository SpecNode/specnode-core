import { describe, it, expect } from 'vitest';
import { SlidingWindowCompressor } from './SlidingWindowCompressor.js';
import type { SessionTurn } from '../session/types.js';

function makeTurn(i: number, role: 'user' | 'assistant' = 'user'): SessionTurn {
  return {
    id: `turn-${i}`,
    sessionId: 'sess-1',
    role,
    content: `Message ${i}`,
    tokenCount: 100,
    createdAt: new Date(Date.now() + i * 1000).toISOString(),
  };
}

describe('SlidingWindowCompressor', () => {
  it('returns all turns when below threshold', async () => {
    const comp = new SlidingWindowCompressor({ protectedFirstTurns: 3, protectedLastTurns: 5 });
    const turns = Array.from({ length: 7 }, (_, i) => makeTurn(i));
    const result = await comp.compress(turns);
    expect(result.turns).toHaveLength(7);
    expect(result.compressedCount).toBe(0);
  });

  it('compresses middle turns with fallback summary', async () => {
    const comp = new SlidingWindowCompressor({ protectedFirstTurns: 2, protectedLastTurns: 2 });
    const turns = Array.from({ length: 10 }, (_, i) => makeTurn(i));
    const result = await comp.compress(turns);
    expect(result.turns).toHaveLength(4);
    expect(result.compressedCount).toBe(6);
    expect(result.summaries).toHaveLength(1);
    expect(result.summaries[0]).toContain('Compressed 6 turns');
  });

  it('preserves first N and last N turns', async () => {
    const comp = new SlidingWindowCompressor({ protectedFirstTurns: 3, protectedLastTurns: 2 });
    const turns = Array.from({ length: 20 }, (_, i) => makeTurn(i));
    const result = await comp.compress(turns);
    expect(result.turns[0].id).toBe('turn-0');
    expect(result.turns[1].id).toBe('turn-1');
    expect(result.turns[2].id).toBe('turn-2');
    expect(result.turns[3].id).toBe('turn-18');
    expect(result.turns[4].id).toBe('turn-19');
  });

  it('uses custom summarizer when provided', async () => {
    const comp = new SlidingWindowCompressor({
      protectedFirstTurns: 1,
      protectedLastTurns: 1,
      summarizer: async (turns) => `Custom summary of ${turns.length} turns`,
    });
    const turns = Array.from({ length: 10 }, (_, i) => makeTurn(i));
    const result = await comp.compress(turns);
    expect(result.summaries[0]).toBe('Custom summary of 8 turns');
  });

  it('exposes protected counts', () => {
    const comp = new SlidingWindowCompressor({ protectedFirstTurns: 5, protectedLastTurns: 3 });
    expect(comp.getProtectedFirst()).toBe(5);
    expect(comp.getProtectedLast()).toBe(3);
  });

  it('uses default 3/5 protected turns', () => {
    const comp = new SlidingWindowCompressor();
    expect(comp.getProtectedFirst()).toBe(3);
    expect(comp.getProtectedLast()).toBe(5);
  });
});
