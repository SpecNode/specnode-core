import { createHash } from 'crypto';
import type { DualStore } from './DualStore.js';

export interface FrozenMemoryState {
  memory: string;
  user: string;
  hash: string;
  capturedAt: string;
}

export class FrozenSnapshot {
  private frozen: FrozenMemoryState | null = null;
  private readonly store: DualStore;

  constructor(store: DualStore) {
    this.store = store;
  }

  capture(): FrozenMemoryState {
    const memory = this.store.readMemory();
    const user = this.store.readUser();
    const combined = memory + '\n---\n' + user;
    const hash = createHash('sha256').update(combined).digest('hex');

    this.frozen = {
      memory,
      user,
      hash,
      capturedAt: new Date().toISOString(),
    };

    return this.frozen;
  }

  get(): FrozenMemoryState | null {
    return this.frozen;
  }

  getHash(): string | null {
    return this.frozen?.hash ?? null;
  }

  isCaptured(): boolean {
    return this.frozen !== null;
  }

  writeThroughToDisk(store: 'memory' | 'user', content: string): void {
    if (store === 'memory') {
      this.store.writeMemory(content);
    } else {
      this.store.writeUser(content);
    }
    // Frozen copy is NOT updated — intentional for prompt cache stability
  }

  release(): void {
    this.frozen = null;
  }

  hasChanged(): boolean {
    if (!this.frozen) return false;
    const currentMemory = this.store.readMemory();
    const currentUser = this.store.readUser();
    const combined = currentMemory + '\n---\n' + currentUser;
    const currentHash = createHash('sha256').update(combined).digest('hex');
    return currentHash !== this.frozen.hash;
  }
}
