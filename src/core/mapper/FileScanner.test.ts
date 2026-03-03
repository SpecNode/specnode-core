import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FileScanner } from './FileScanner.js';

// ---------------------------------------------------------------------------
// Mock globby
// ---------------------------------------------------------------------------

const mockGlobbyResult: string[] = [];

vi.mock('globby', () => ({
  globby: vi.fn(async () => [...mockGlobbyResult]),
}));

import { globby } from 'globby';

beforeEach(() => {
  vi.clearAllMocks();
  mockGlobbyResult.length = 0;
});

// ---------------------------------------------------------------------------
// FileScanner
// ---------------------------------------------------------------------------

describe('FileScanner', () => {
  describe('scan', () => {
    it('uses code-only patterns by default', async () => {
      mockGlobbyResult.push('/a.ts', '/b.tsx');
      const scanner = new FileScanner();
      const result = await scanner.scan('/project');
      expect(result).toEqual(['/a.ts', '/b.tsx']);
      expect(globby).toHaveBeenCalledWith(
        expect.arrayContaining(['**/*.ts', '**/*.tsx']),
        expect.objectContaining({ cwd: '/project' }),
      );
    });

    it('uses all patterns with includeNonCode', async () => {
      mockGlobbyResult.push('/a.ts', '/readme.md');
      const scanner = new FileScanner();
      const result = await scanner.scan('/project', true);
      expect(result).toEqual(['/a.ts', '/readme.md']);
      expect(globby).toHaveBeenCalledWith(
        ['**/*'],
        expect.objectContaining({ cwd: '/project' }),
      );
    });

    it('passes ignore patterns', async () => {
      const scanner = new FileScanner();
      await scanner.scan('/project');
      expect(globby).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          ignore: expect.arrayContaining(['node_modules/**', '.git/**']),
        }),
      );
    });
  });

  describe('processAll', () => {
    it('runs fn per path and maintains order', async () => {
      const scanner = new FileScanner();
      const results = await scanner.processAll(
        ['a', 'b', 'c'],
        async (p) => p.toUpperCase(),
      );
      expect(results).toEqual(['A', 'B', 'C']);
    });

    it('handles empty array', async () => {
      const scanner = new FileScanner();
      const results = await scanner.processAll([], async (p) => p);
      expect(results).toEqual([]);
    });
  });
});
