import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as path from 'node:path';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { StateManager } from '../StateManager.js';
import { DriftDetector } from './DriftDetector.js';
import type { RepomapEntry, SymbolInfo } from '../mapper/types.js';

const mockEntry = (relPath: string, hash: string, symbols: SymbolInfo[], imports: string[]): RepomapEntry => ({
  path: `/project/${relPath}`,
  relativePath: relPath,
  hash,
  tokens: 100,
  symbols,
  depthLevel: 'symbol',
  imports: imports.map(i => `/project/${i}`),
  connectivityScore: 1,
  updatedAt: Date.now(),
});

describe('DriftDetector', () => {
  let tmpDir: string;
  let stateManager: StateManager;
  let detector: DriftDetector;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-test-'));
    stateManager = new StateManager(path.join(tmpDir, 'test.db'));
    stateManager.initialize();
    detector = new DriftDetector(stateManager, '/project');
  });

  afterEach(() => {
    stateManager.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('detect returns drift when no previous generation (all new)', () => {
    const entry = mockEntry('src/foo.ts', 'aaa', [{ name: 'Foo', kind: 'class' }], []);
    const result = detector.detect([entry]);
    expect(result.hasDrift).toBe(true);
    expect(result.modules.length).toBe(1);
    expect(result.modules[0].category).toBe('new');
  });

  it('detect returns no drift after recordGeneration', () => {
    const entry = mockEntry('src/foo.ts', 'aaa', [{ name: 'Foo', kind: 'class' }], []);
    detector.recordGeneration([entry]);
    const result = detector.detect([entry]);
    expect(result.hasDrift).toBe(false);
    expect(result.modules.length).toBe(0);
  });

  it('detect reports modified when hash changes', () => {
    const entry1 = mockEntry('src/foo.ts', 'aaa', [{ name: 'Foo', kind: 'class' }], []);
    detector.recordGeneration([entry1]);
    const entry2 = mockEntry('src/foo.ts', 'bbb', [{ name: 'Foo', kind: 'class' }], []);
    const result = detector.detect([entry2]);
    expect(result.hasDrift).toBe(true);
    expect(result.modules.length).toBe(1);
    expect(result.modules[0].category).toBe('modified');
  });

  it('detect reports deleted when module removed', () => {
    const entry1 = mockEntry('src/foo.ts', 'aaa', [{ name: 'Foo', kind: 'class' }], []);
    const entry2 = mockEntry('src/bar.ts', 'bbb', [{ name: 'Bar', kind: 'class' }], []);
    detector.recordGeneration([entry1, entry2]);
    const result = detector.detect([entry1]);
    expect(result.hasDrift).toBe(true);
    const deleted = result.modules.find(m => m.category === 'deleted');
    expect(deleted).toBeDefined();
    expect(deleted!.modulePath).toBe('src/bar.ts');
  });

  it('detect reports new when module added', () => {
    const entry1 = mockEntry('src/foo.ts', 'aaa', [{ name: 'Foo', kind: 'class' }], []);
    detector.recordGeneration([entry1]);
    const entry2 = mockEntry('src/bar.ts', 'bbb', [{ name: 'Bar', kind: 'class' }], []);
    const result = detector.detect([entry1, entry2]);
    expect(result.hasDrift).toBe(true);
    const newMod = result.modules.find(m => m.category === 'new');
    expect(newMod).toBeDefined();
    expect(newMod!.modulePath).toBe('src/bar.ts');
  });

  it('clearDeletedModules removes stale doc_hashes', () => {
    const entry1 = mockEntry('src/foo.ts', 'aaa', [{ name: 'Foo', kind: 'class' }], []);
    const entry2 = mockEntry('src/bar.ts', 'bbb', [{ name: 'Bar', kind: 'class' }], []);
    detector.recordGeneration([entry1, entry2]);
    detector.clearDeletedModules([entry1]);
    const result = detector.detect([entry1]);
    expect(result.hasDrift).toBe(false);
  });

  it('computeCompositeHash is deterministic', () => {
    const entry = mockEntry('src/foo.ts', 'aaa', [{ name: 'B', kind: 'class' }, { name: 'A', kind: 'function' }], ['src/bar.ts']);
    const hash1 = detector.computeCompositeHash(entry);
    const hash2 = detector.computeCompositeHash(entry);
    expect(hash1).toBe(hash2);

    // Reorder symbols — should still produce same hash due to sort
    const entryReordered = mockEntry('src/foo.ts', 'aaa', [{ name: 'A', kind: 'function' }, { name: 'B', kind: 'class' }], ['src/bar.ts']);
    const hash3 = detector.computeCompositeHash(entryReordered);
    expect(hash3).toBe(hash1);
  });

  it('summary format matches specification', () => {
    const entry1 = mockEntry('src/foo.ts', 'aaa', [{ name: 'Foo', kind: 'class' }], []);
    detector.recordGeneration([entry1]);
    const entry1Modified = mockEntry('src/foo.ts', 'bbb', [{ name: 'Foo', kind: 'class' }], []);
    const entry2 = mockEntry('src/bar.ts', 'ccc', [{ name: 'Bar', kind: 'class' }], []);
    const result = detector.detect([entry1Modified, entry2]);
    expect(result.summary).toBe('2 module(s) with drift: 1 new, 1 modified, 0 deleted');
  });
});
