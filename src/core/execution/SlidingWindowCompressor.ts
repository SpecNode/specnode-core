import type { SessionTurn } from '../session/types.js';

export interface SlidingWindowOptions {
  protectedFirstTurns?: number;
  protectedLastTurns?: number;
  summarizer?: (turns: SessionTurn[]) => Promise<string>;
}

export interface CompressedWindow {
  turns: SessionTurn[];
  summaries: string[];
  compressedCount: number;
}

const DEFAULT_FIRST = 3;
const DEFAULT_LAST = 5;

export class SlidingWindowCompressor {
  private readonly protectedFirst: number;
  private readonly protectedLast: number;
  private readonly summarizer?: (turns: SessionTurn[]) => Promise<string>;

  constructor(opts: SlidingWindowOptions = {}) {
    this.protectedFirst = opts.protectedFirstTurns ?? DEFAULT_FIRST;
    this.protectedLast = opts.protectedLastTurns ?? DEFAULT_LAST;
    this.summarizer = opts.summarizer;
  }

  async compress(turns: SessionTurn[]): Promise<CompressedWindow> {
    const total = turns.length;
    const minRequired = this.protectedFirst + this.protectedLast;

    if (total <= minRequired) {
      return { turns, summaries: [], compressedCount: 0 };
    }

    const first = turns.slice(0, this.protectedFirst);
    const last = turns.slice(total - this.protectedLast);
    const middle = turns.slice(this.protectedFirst, total - this.protectedLast);

    const summaries: string[] = [];
    if (middle.length > 0 && this.summarizer) {
      const summary = await this.summarizer(middle);
      summaries.push(summary);
    } else if (middle.length > 0) {
      summaries.push(this._fallbackSummary(middle));
    }

    return {
      turns: [...first, ...last],
      summaries,
      compressedCount: middle.length,
    };
  }

  getProtectedFirst(): number { return this.protectedFirst; }
  getProtectedLast(): number { return this.protectedLast; }

  private _fallbackSummary(turns: SessionTurn[]): string {
    const roles = new Map<string, number>();
    for (const t of turns) {
      roles.set(t.role, (roles.get(t.role) ?? 0) + 1);
    }
    const parts = Array.from(roles.entries()).map(([r, c]) => `${c} ${r}`);
    return `[Compressed ${turns.length} turns: ${parts.join(', ')}]`;
  }
}
