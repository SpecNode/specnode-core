import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { StateManager } from '../StateManager.js';
import { MapperEngine } from './MapperEngine.js';

/**
 * Integration tests for MapperEngine connectivity score persistence.
 *
 * Fixture: three TS files with a clear connectivity hierarchy
 *   hub.ts  → imports a, b  (outDegree=2, inDegree=1 from a) → score 3
 *   a.ts    → imports hub    (outDegree=1, inDegree=1 from hub) → score 2
 *   b.ts    → no imports     (outDegree=0, inDegree=1 from hub) → score 1
 */
describe('MapperEngine connectivity score persistence', () => {
  let tmpDir: string;
  let dbPath: string;
  let openManagers: StateManager[];

  beforeEach(async () => {
    openManagers = [];
    tmpDir = await mkdtemp(join(tmpdir(), 'mapper-test-'));
    dbPath = join(tmpDir, 'state.db');

    // hub.ts: imports a and b → outDegree=2, inDegree=1 → score=3
    await writeFile(
      join(tmpDir, 'hub.ts'),
      [
        'import { greet } from "./a";',
        'import { value } from "./b";',
        'export function run() { return greet() + value; }',
      ].join('\n'),
    );

    // a.ts: imports hub → outDegree=1, inDegree=1 → score=2
    await writeFile(
      join(tmpDir, 'a.ts'),
      [
        'import { run } from "./hub";',
        'export function greet() { return "hello"; }',
      ].join('\n'),
    );

    // b.ts: no imports → outDegree=0, inDegree=1 → score=1
    await writeFile(
      join(tmpDir, 'b.ts'),
      ['export const value = 42;'].join('\n'),
    );
  });

  afterEach(async () => {
    for (const sm of openManagers) {
      try { sm.close(); } catch { /* already closed */ }
    }
    try {
      await rm(tmpDir, { recursive: true, force: true });
    } catch { /* best-effort cleanup on Windows */ }
  });

  /** Track a StateManager so afterEach can close it if a test fails early. */
  function openDb(): StateManager {
    const sm = new StateManager(dbPath);
    sm.initialize();
    openManagers.push(sm);
    return sm;
  }

  /** Helper: extract just the filename from a path (handles both slash styles). */
  function basename(p: string): string {
    return p.replace(/\\/g, '/').split('/').pop()!;
  }

  it('persists non-zero connectivity scores to SQLite after sync', async () => {
    const sm = openDb();
    const engine = new MapperEngine(sm, tmpDir);
    await engine.sync();

    const rows = sm.getRepomapEntries();
    expect(rows.length).toBe(3);

    const scoreByFile = new Map(
      rows.map((r) => [basename(r.path), r.connectivity_score]),
    );

    expect(scoreByFile.get('hub.ts')).toBe(3);
    expect(scoreByFile.get('a.ts')).toBe(2);
    expect(scoreByFile.get('b.ts')).toBe(1);
  });

  it('a fresh MapperEngine reads persisted scores without running sync', async () => {
    // --- session 1: sync to populate DB ---
    const sm1 = openDb();
    const engine1 = new MapperEngine(sm1, tmpDir);
    await engine1.sync();
    sm1.close();

    // --- session 2: new instances, NO sync ---
    const sm2 = openDb();
    const engine2 = new MapperEngine(sm2, tmpDir);

    const entries = engine2.getEntries();
    expect(entries.length).toBe(3);

    const byFile = new Map(
      entries.map((e) => [basename(e.path), e]),
    );

    expect(byFile.get('hub.ts')!.connectivityScore).toBe(3);
    expect(byFile.get('a.ts')!.connectivityScore).toBe(2);
    expect(byFile.get('b.ts')!.connectivityScore).toBe(1);
  });

  it('sorts entries by persisted connectivity score (desc) without sync', async () => {
    // session 1
    const sm1 = openDb();
    const engine1 = new MapperEngine(sm1, tmpDir);
    await engine1.sync();
    sm1.close();

    // session 2
    const sm2 = openDb();
    const engine2 = new MapperEngine(sm2, tmpDir);

    const names = engine2.getEntries().map((e) => basename(e.path));

    // hub(3) > a(2) > b(1)
    expect(names).toEqual(['hub.ts', 'a.ts', 'b.ts']);
  });

  it('getMap() uses persisted scores for budget-aware ordering without sync', async () => {
    // session 1
    const sm1 = openDb();
    const engine1 = new MapperEngine(sm1, tmpDir);
    await engine1.sync();
    sm1.close();

    // session 2
    const sm2 = openDb();
    const engine2 = new MapperEngine(sm2, tmpDir);

    const map = engine2.getMap(50_000);

    // Find line positions to avoid substring collisions (e.g. "b.ts" inside "hub.ts")
    const lines = map.split('\n');
    const hubLine = lines.findIndex((l) => l.trim() === 'hub.ts');
    const aLine = lines.findIndex((l) => l.trim() === 'a.ts');
    const bLine = lines.findIndex((l) => l.trim() === 'b.ts');

    // hub.ts (3) should appear before a.ts (2), which appears before b.ts (1)
    expect(hubLine).toBeGreaterThanOrEqual(0);
    expect(aLine).toBeGreaterThan(hubLine);
    expect(bLine).toBeGreaterThan(aLine);
  });
});
