import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { mkdirSync, rmSync } from 'fs';
import { DualStore } from './DualStore.js';
import { FrozenSnapshot } from './FrozenSnapshot.js';

describe('FrozenSnapshot', () => {
  let baseDir: string;
  let store: DualStore;
  let snapshot: FrozenSnapshot;

  beforeEach(() => {
    baseDir = join(tmpdir(), `specnode-frozen-${randomUUID()}`);
    mkdirSync(baseDir, { recursive: true });
    store = new DualStore({ baseDir });
    snapshot = new FrozenSnapshot(store);
  });

  afterEach(() => {
    rmSync(baseDir, { recursive: true, force: true });
  });

  it('capture freezes current memory state', () => {
    store.writeMemory('# Notes\n\nMemory content');
    store.writeUser('# Profile\n\nUser content');
    const frozen = snapshot.capture();
    expect(frozen.memory).toContain('Memory content');
    expect(frozen.user).toContain('User content');
    expect(frozen.hash).toBeTruthy();
    expect(frozen.capturedAt).toBeTruthy();
  });

  it('isCaptured reflects state', () => {
    expect(snapshot.isCaptured()).toBe(false);
    snapshot.capture();
    expect(snapshot.isCaptured()).toBe(true);
  });

  it('get returns frozen state', () => {
    expect(snapshot.get()).toBeNull();
    snapshot.capture();
    expect(snapshot.get()).not.toBeNull();
  });

  it('getHash returns hash after capture', () => {
    expect(snapshot.getHash()).toBeNull();
    snapshot.capture();
    expect(snapshot.getHash()).toHaveLength(64);
  });

  it('writeThroughToDisk updates files but NOT frozen copy', () => {
    store.writeMemory('original');
    snapshot.capture();
    snapshot.writeThroughToDisk('memory', 'updated');
    expect(store.readMemory()).toBe('updated');
    expect(snapshot.get()!.memory).toBe('original');
  });

  it('hasChanged detects disk modifications', () => {
    store.writeMemory('original');
    snapshot.capture();
    expect(snapshot.hasChanged()).toBe(false);
    store.writeMemory('changed');
    expect(snapshot.hasChanged()).toBe(true);
  });

  it('release clears frozen state', () => {
    snapshot.capture();
    snapshot.release();
    expect(snapshot.isCaptured()).toBe(false);
    expect(snapshot.get()).toBeNull();
  });

  it('hash is deterministic for same content', () => {
    store.writeMemory('fixed content');
    const h1 = snapshot.capture().hash;
    snapshot.release();
    const h2 = snapshot.capture().hash;
    expect(h1).toBe(h2);
  });
});
