import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AutoPurger } from './AutoPurger.js';

// ---------------------------------------------------------------------------
// Module mocks — must be declared at top level for vitest hoisting
// ---------------------------------------------------------------------------

vi.mock('child_process', () => ({
  execSync: vi.fn(),
}));

vi.mock('fs', () => ({
  promises: {
    unlink: vi.fn(),
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

import { execSync } from 'child_process';
import { promises as fs } from 'fs';

const mockExecSync = vi.mocked(execSync);
const mockUnlink = vi.mocked(fs.unlink);

/** Build a fake `git status --porcelain` output from a list of untracked paths. */
function buildPorcelainOutput(untrackedFiles: string[]): string {
  return untrackedFiles.map((f) => `?? ${f}`).join('\n');
}

// ---------------------------------------------------------------------------
// AutoPurger
// ---------------------------------------------------------------------------

describe('AutoPurger', () => {
  let purger: AutoPurger;

  beforeEach(() => {
    purger = new AutoPurger();
    vi.clearAllMocks();
    // Default: unlink resolves successfully
    mockUnlink.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // Happy path: deletes unprotected untracked files
  // -------------------------------------------------------------------------

  it('deletes untracked files that are not protected', async () => {
    mockExecSync.mockReturnValue(buildPorcelainOutput(['src/generated.ts', 'tmp/scratch.js']));

    const deleted = await purger.purge([], '/repo');

    expect(deleted).toEqual(['src/generated.ts', 'tmp/scratch.js']);
    expect(mockUnlink).toHaveBeenCalledTimes(2);
    expect(mockUnlink).toHaveBeenCalledWith('/repo/src/generated.ts');
    expect(mockUnlink).toHaveBeenCalledWith('/repo/tmp/scratch.js');
  });

  it('returns an empty array when there are no untracked files', async () => {
    mockExecSync.mockReturnValue('');

    const deleted = await purger.purge([], '/repo');

    expect(deleted).toEqual([]);
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Protected: .planning/ is never deleted
  // -------------------------------------------------------------------------

  it('preserves files inside .planning/', async () => {
    mockExecSync.mockReturnValue(
      buildPorcelainOutput(['.planning/phases/07-01-PLAN.md', '.planning/STATE.md']),
    );

    const deleted = await purger.purge([], '/repo');

    expect(deleted).toEqual([]);
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Protected: .specnode/ is never deleted
  // -------------------------------------------------------------------------

  it('preserves files inside .specnode/', async () => {
    mockExecSync.mockReturnValue(buildPorcelainOutput(['.specnode/state.db']));

    const deleted = await purger.purge([], '/repo');

    expect(deleted).toEqual([]);
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Protected: node_modules/ is never deleted
  // -------------------------------------------------------------------------

  it('preserves files inside node_modules/', async () => {
    mockExecSync.mockReturnValue(buildPorcelainOutput(['node_modules/some-pkg/index.js']));

    const deleted = await purger.purge([], '/repo');

    expect(deleted).toEqual([]);
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Protected: *.test.ts files are never deleted
  // -------------------------------------------------------------------------

  it('preserves *.test.ts files', async () => {
    mockExecSync.mockReturnValue(
      buildPorcelainOutput(['src/core/MyFeature.test.ts', 'src/utils/helper.test.ts']),
    );

    const deleted = await purger.purge([], '/repo');

    expect(deleted).toEqual([]);
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Protected: expectedOutputs are never deleted
  // -------------------------------------------------------------------------

  it('preserves files listed in expectedOutputs', async () => {
    mockExecSync.mockReturnValue(
      buildPorcelainOutput(['src/generated/schema.ts', 'src/generated/types.ts']),
    );

    const deleted = await purger.purge(['src/generated/schema.ts'], '/repo');

    // Only schema.ts is protected — types.ts should be deleted
    expect(deleted).toEqual(['src/generated/types.ts']);
    expect(mockUnlink).toHaveBeenCalledTimes(1);
    expect(mockUnlink).toHaveBeenCalledWith('/repo/src/generated/types.ts');
  });

  it('preserves all files when all are listed in expectedOutputs', async () => {
    mockExecSync.mockReturnValue(
      buildPorcelainOutput(['src/output-a.ts', 'src/output-b.ts']),
    );

    const deleted = await purger.purge(['src/output-a.ts', 'src/output-b.ts'], '/repo');

    expect(deleted).toEqual([]);
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Mixed: some protected, some deleted
  // -------------------------------------------------------------------------

  it('deletes only unprotected files when list contains mixed paths', async () => {
    mockExecSync.mockReturnValue(
      buildPorcelainOutput([
        'src/to-delete.ts',
        '.planning/keep-me.md',
        'src/also-delete.ts',
        'src/MyFeature.test.ts',
        'src/expected-output.ts',
      ]),
    );

    const deleted = await purger.purge(['src/expected-output.ts'], '/repo');

    expect(deleted).toEqual(['src/to-delete.ts', 'src/also-delete.ts']);
    expect(mockUnlink).toHaveBeenCalledTimes(2);
  });

  // -------------------------------------------------------------------------
  // Resilience: execSync failure → returns empty list
  // -------------------------------------------------------------------------

  it('returns empty list when git command fails', async () => {
    mockExecSync.mockImplementation(() => {
      throw new Error('git: not a repository');
    });

    const deleted = await purger.purge([], '/repo');

    expect(deleted).toEqual([]);
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Resilience: unlink failure is silently skipped
  // -------------------------------------------------------------------------

  it('continues purging when unlink fails for a single file', async () => {
    mockExecSync.mockReturnValue(
      buildPorcelainOutput(['src/file-a.ts', 'src/file-b.ts']),
    );

    // First unlink fails, second succeeds
    mockUnlink
      .mockRejectedValueOnce(new Error('ENOENT'))
      .mockResolvedValueOnce(undefined);

    const deleted = await purger.purge([], '/repo');

    // file-a.ts failed to unlink (so not in deleted list), file-b.ts succeeded
    expect(deleted).toEqual(['src/file-b.ts']);
  });

  // -------------------------------------------------------------------------
  // Git porcelain parsing: directories (trailing slash) are ignored
  // -------------------------------------------------------------------------

  it('ignores directory entries in git status output (trailing slash)', async () => {
    // git lists untracked directories with a trailing slash
    mockExecSync.mockReturnValue('?? some-dir/\n?? src/file.ts');

    const deleted = await purger.purge([], '/repo');

    // Only the file should be deleted, not the directory entry
    expect(deleted).toEqual(['src/file.ts']);
    expect(mockUnlink).toHaveBeenCalledTimes(1);
    expect(mockUnlink).toHaveBeenCalledWith('/repo/src/file.ts');
  });

  // -------------------------------------------------------------------------
  // _isProtected: unit tests for the protection logic
  // -------------------------------------------------------------------------

  describe('_isProtected', () => {
    it('returns true for .planning/ paths', () => {
      expect(purger._isProtected('.planning/STATE.md', [])).toBe(true);
      expect(purger._isProtected('.planning/', [])).toBe(true);
    });

    it('returns true for .specnode/ paths', () => {
      expect(purger._isProtected('.specnode/state.db', [])).toBe(true);
    });

    it('returns true for node_modules/ paths', () => {
      expect(purger._isProtected('node_modules/pkg/index.js', [])).toBe(true);
    });

    it('returns true for *.test.ts files', () => {
      expect(purger._isProtected('src/Foo.test.ts', [])).toBe(true);
    });

    it('returns false for normal source files', () => {
      expect(purger._isProtected('src/Foo.ts', [])).toBe(false);
    });

    it('returns true when file is in expectedOutputs', () => {
      expect(purger._isProtected('src/generated.ts', ['src/generated.ts'])).toBe(true);
    });

    it('returns false when file is not in expectedOutputs', () => {
      expect(purger._isProtected('src/other.ts', ['src/generated.ts'])).toBe(false);
    });
  });
});
