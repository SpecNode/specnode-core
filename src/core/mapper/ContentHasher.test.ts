import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Readable } from 'node:stream';
import { ContentHasher } from './ContentHasher.js';

// ---------------------------------------------------------------------------
// Mock node:fs for createReadStream
// ---------------------------------------------------------------------------

vi.mock('node:fs', () => ({
  createReadStream: (filePath: string) => {
    if (filePath.includes('ENOENT')) {
      const s = new Readable({ read() {} });
      process.nextTick(() => s.destroy(new Error('ENOENT: no such file')));
      return s;
    }
    // Return a stream of the file path itself as content for deterministic testing
    return Readable.from([Buffer.from(`content-of-${filePath}`)]);
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// ContentHasher
// ---------------------------------------------------------------------------

describe('ContentHasher', () => {
  const hasher = new ContentHasher();

  describe('hash (async streaming)', () => {
    it('returns a 64-char hex string', async () => {
      const result = await hasher.hash('/test/file.ts');
      expect(result).toMatch(/^[0-9a-f]{64}$/);
    });

    it('returns consistent hash for same file', async () => {
      const a = await hasher.hash('/test/file.ts');
      const b = await hasher.hash('/test/file.ts');
      expect(a).toBe(b);
    });

    it('rejects on ENOENT', async () => {
      await expect(hasher.hash('/ENOENT/missing.ts')).rejects.toThrow(/ENOENT/);
    });
  });

  describe('hashSync', () => {
    it('returns a 64-char hex string', () => {
      const result = hasher.hashSync('hello world');
      expect(result).toMatch(/^[0-9a-f]{64}$/);
    });

    it('matches for same content', () => {
      expect(hasher.hashSync('abc')).toBe(hasher.hashSync('abc'));
    });

    it('differs for different content', () => {
      expect(hasher.hashSync('abc')).not.toBe(hasher.hashSync('xyz'));
    });
  });
});
