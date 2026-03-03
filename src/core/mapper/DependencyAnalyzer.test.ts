import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';
import { extractImports, DependencyAnalyzer } from './DependencyAnalyzer.js';

// ---------------------------------------------------------------------------
// Mock node:fs for extension resolution
// ---------------------------------------------------------------------------

/** Set of "existing" files the mock filesystem recognizes */
const existingFiles = new Set<string>();

vi.mock('node:fs', () => ({
  default: {
    existsSync: (p: string) => existingFiles.has(p.replace(/\\/g, '/')),
  },
  existsSync: (p: string) => existingFiles.has(p.replace(/\\/g, '/')),
}));

// ---------------------------------------------------------------------------
// Helpers — platform-safe path construction
// ---------------------------------------------------------------------------

/** Build a platform-native absolute path that is also normalized for Set lookup */
function abs(...segments: string[]): string {
  return path.resolve('/', ...segments);
}

/** Forward-slash normalized version for allFilePaths (matches analyze() normalization) */
function norm(p: string): string {
  return p.replace(/\\/g, '/');
}

beforeEach(() => {
  vi.clearAllMocks();
  existingFiles.clear();
});

// ---------------------------------------------------------------------------
// extractImports
// ---------------------------------------------------------------------------

describe('extractImports', () => {
  it('extracts relative import paths', () => {
    const dirA = abs('project', 'src');
    const fileA = path.join(dirA, 'index.ts');
    // Register the resolved targets as existing
    existingFiles.add(norm(path.resolve(dirA, 'foo.js')));
    existingFiles.add(norm(path.resolve(dirA, '..', 'utils', 'bar.js')));

    const src = `
      import { foo } from './foo.js';
      import { bar } from '../utils/bar.js';
    `;
    const imports = extractImports(fileA, src);
    expect(imports).toHaveLength(2);
  });

  it('ignores bare specifiers (node_modules)', () => {
    const fileA = abs('project', 'src', 'index.ts');
    const fooResolved = path.resolve(abs('project', 'src'), 'foo.js');
    existingFiles.add(norm(fooResolved));

    const src = `
      import path from 'node:path';
      import { z } from 'zod';
      import { foo } from './foo.js';
    `;
    const imports = extractImports(fileA, src);
    expect(imports).toHaveLength(1);
  });

  it('resolves imports to absolute paths', () => {
    const fileA = abs('project', 'src', 'index.ts');
    const fooResolved = path.resolve(abs('project', 'src'), 'foo.js');
    existingFiles.add(norm(fooResolved));

    const src = `import { foo } from './foo.js';`;
    const imports = extractImports(fileA, src);
    expect(imports[0]).toContain('foo');
  });

  it('returns empty for file with no imports', () => {
    const fileA = abs('project', 'src', 'lib.ts');
    const src = 'export const x = 1;';
    const imports = extractImports(fileA, src);
    expect(imports).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// DependencyAnalyzer
// ---------------------------------------------------------------------------

describe('DependencyAnalyzer', () => {
  /**
   * Build test files in a shared directory. The import `./b.js` from a.ts
   * resolves to `<dir>/b.js`, which must exist in the mock FS and also
   * appear in the allFilePaths set (after normalization).
   */
  function setupPair() {
    const dir = abs('project');
    const aPath = path.join(dir, 'a.ts');
    const bPath = path.join(dir, 'b.ts');
    // The import './b.js' resolves to <dir>/b.js — register it as existing
    const bJsResolved = path.resolve(dir, 'b.js');
    existingFiles.add(norm(bJsResolved));
    // allFilePaths must use the normalized resolved import path
    return { dir, aPath, bPath, bKey: norm(bJsResolved), aKey: norm(aPath) };
  }

  it('returns empty map for empty input', () => {
    const da = new DependencyAnalyzer([]);
    const result = da.analyze([]);
    expect(result.size).toBe(0);
  });

  it('computes outDegree from imports', () => {
    const { aPath, bPath, bKey } = setupPair();
    const aKey = norm(aPath);
    const da = new DependencyAnalyzer([aKey, bKey]);
    const result = da.analyze([
      { path: aKey, source: `import { x } from './b.js';` },
      { path: bKey, source: 'export const x = 1;' },
    ]);
    expect(result.get(aKey)?.outDegree).toBe(1);
    expect(result.get(bKey)?.outDegree).toBe(0);
  });

  it('computes inDegree (how many files import this file)', () => {
    const { aPath, bKey } = setupPair();
    const aKey = norm(aPath);
    const da = new DependencyAnalyzer([aKey, bKey]);
    const result = da.analyze([
      { path: aKey, source: `import { x } from './b.js';` },
      { path: bKey, source: 'export const x = 1;' },
    ]);
    expect(result.get(bKey)?.inDegree).toBe(1);
  });

  it('computes connectivityScore as inDegree + outDegree', () => {
    const dir = abs('project');
    const bJsResolved = norm(path.resolve(dir, 'b.js'));
    existingFiles.add(bJsResolved);

    const aKey = norm(path.join(dir, 'a.ts'));
    const cKey = norm(path.join(dir, 'c.ts'));
    const da = new DependencyAnalyzer([aKey, bJsResolved, cKey]);
    const result = da.analyze([
      { path: aKey, source: `import { x } from './b.js';` },
      { path: bJsResolved, source: 'export const x = 1;' },
      { path: cKey, source: `import { x } from './b.js';` },
    ]);
    // b: inDegree=2, outDegree=0 → score=2
    expect(result.get(bJsResolved)?.connectivityScore).toBe(2);
  });

  it('filters to internal-only imports', () => {
    const dir = abs('project');
    const aKey = norm(path.join(dir, 'a.ts'));
    // external.js resolves but is NOT in allFilePaths
    existingFiles.add(norm(path.resolve(dir, 'external.js')));

    const da = new DependencyAnalyzer([aKey]);
    const result = da.analyze([
      { path: aKey, source: `import { x } from './external.js';` },
    ]);
    expect(result.get(aKey)?.outDegree).toBe(0);
    expect(result.get(aKey)?.imports).toEqual([]);
  });

  it('detects circular imports', () => {
    const dir = abs('project');
    const aJsResolved = norm(path.resolve(dir, 'a.js'));
    const bJsResolved = norm(path.resolve(dir, 'b.js'));
    existingFiles.add(aJsResolved);
    existingFiles.add(bJsResolved);

    const da = new DependencyAnalyzer([aJsResolved, bJsResolved]);
    const result = da.analyze([
      { path: aJsResolved, source: `import { y } from './b.js';` },
      { path: bJsResolved, source: `import { x } from './a.js';` },
    ]);
    expect(result.get(aJsResolved)?.outDegree).toBe(1);
    expect(result.get(bJsResolved)?.outDegree).toBe(1);
  });

  it('getConnectivityScore returns 0 for unknown path', () => {
    const da = new DependencyAnalyzer([]);
    da.analyze([]);
    expect(da.getConnectivityScore('/unknown.ts')).toBe(0);
  });

  it('getConnectivityScore returns correct value after analyze', () => {
    const { aPath, bKey } = setupPair();
    const aKey = norm(aPath);
    const da = new DependencyAnalyzer([aKey, bKey]);
    da.analyze([
      { path: aKey, source: `import { x } from './b.js';` },
      { path: bKey, source: 'export const x = 1;' },
    ]);
    // a: out=1, in=0 → 1; b: out=0, in=1 → 1
    expect(da.getConnectivityScore(aKey)).toBe(1);
    expect(da.getConnectivityScore(bKey)).toBe(1);
  });
});
