import { createHash } from 'crypto';

export interface CacheBreakpoint {
  label: string;
  content: string;
}

export interface CacheAwarePrompt {
  breakpoints: CacheBreakpoint[];
  hash: string;
  provider: string;
}

export class PromptCacheManager {
  private lastHash: string | null = null;

  compose(persona: string, frozenMemory: string, toolDefinitions: string, userMessages: string, provider = 'anthropic'): CacheAwarePrompt {
    const breakpoints: CacheBreakpoint[] = [
      { label: 'persona', content: persona },
      { label: 'frozen_memory', content: frozenMemory },
      { label: 'tools', content: toolDefinitions },
      { label: 'messages', content: userMessages },
    ].filter(b => b.content.length > 0);

    const stableContent = breakpoints.slice(0, 3).map(b => b.content).join('\n');
    const hash = createHash('sha256').update(stableContent).digest('hex');
    this.lastHash = hash;

    return { breakpoints, hash, provider };
  }

  isCacheHit(newHash: string): boolean {
    return this.lastHash !== null && this.lastHash === newHash;
  }

  getLastHash(): string | null { return this.lastHash; }
  reset(): void { this.lastHash = null; }
}
