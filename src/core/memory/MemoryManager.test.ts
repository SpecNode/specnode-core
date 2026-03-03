import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryManager } from './MemoryManager.js';
import type { StateManager, ADR } from '../StateManager.js';

// ---------------------------------------------------------------------------
// Mock fs/promises and fs
// ---------------------------------------------------------------------------

vi.mock('fs/promises', () => ({
  readdir: vi.fn(async () => []),
  readFile: vi.fn(async () => ''),
  writeFile: vi.fn(async () => {}),
  mkdir: vi.fn(async () => {}),
}));

vi.mock('fs', () => ({
  existsSync: vi.fn(() => false),
}));

import { readdir, readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';

// ---------------------------------------------------------------------------
// Mock StateManager
// ---------------------------------------------------------------------------

function mockStateManager(overrides: Partial<StateManager> = {}): StateManager {
  return {
    getADR: vi.fn(() => undefined),
    getActiveADRs: vi.fn(() => []),
    createADR: vi.fn(() => 'new-adr-id'),
    updateADR: vi.fn(),
    supersedeADR: vi.fn(),
    searchADRs: vi.fn(() => []),
    getDb: vi.fn(() => ({
      prepare: vi.fn(() => ({ run: vi.fn() })),
    })),
    ...overrides,
  } as unknown as StateManager;
}

function makeADR(overrides: Partial<ADR> = {}): ADR {
  return {
    id: 'adr-1',
    title: 'Test ADR',
    content: 'Decision content',
    status: 'active',
    superseded_by: null,
    created_at: '2024-01-01',
    updated_at: '2024-01-01',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// MemoryManager
// ---------------------------------------------------------------------------

describe('MemoryManager', () => {
  describe('sync', () => {
    it('creates adrs directory if missing', async () => {
      vi.mocked(existsSync).mockReturnValue(false);
      const sm = mockStateManager();
      const mm = new MemoryManager(sm, '/project/.specnode/adrs');
      await mm.sync();
      expect(mkdir).toHaveBeenCalledWith('/project/.specnode/adrs', { recursive: true });
    });

    it('reads .md files and upserts to DB', async () => {
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readdir).mockResolvedValue(['adr-1.md'] as any);
      vi.mocked(readFile).mockResolvedValue('# My ADR\nContent here');

      const sm = mockStateManager({ getADR: vi.fn(() => undefined) });
      const mm = new MemoryManager(sm, '/adrs');
      await mm.sync();

      // Should attempt to insert since getADR returns undefined
      expect(sm.getDb).toHaveBeenCalled();
    });

    it('updates existing ADR from disk content', async () => {
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readdir).mockResolvedValue(['adr-1.md'] as any);
      vi.mocked(readFile).mockResolvedValue('# Updated Title\nNew content');

      const sm = mockStateManager({ getADR: vi.fn(() => makeADR()) });
      const mm = new MemoryManager(sm, '/adrs');
      await mm.sync();

      expect(sm.updateADR).toHaveBeenCalledWith('adr-1', 'Updated Title', 'New content');
    });

    it('writes DB-only ADRs to disk', async () => {
      vi.mocked(existsSync).mockReturnValue(true);
      vi.mocked(readdir).mockResolvedValue([] as any); // no files on disk

      const sm = mockStateManager({
        getActiveADRs: vi.fn(() => [makeADR()]),
      });
      const mm = new MemoryManager(sm, '/adrs');
      await mm.sync();

      expect(writeFile).toHaveBeenCalled();
    });
  });

  describe('getActiveADRs', () => {
    it('delegates to StateManager', () => {
      const adrs = [makeADR()];
      const sm = mockStateManager({ getActiveADRs: vi.fn(() => adrs) });
      const mm = new MemoryManager(sm, '/adrs');
      expect(mm.getActiveADRs()).toBe(adrs);
    });
  });

  describe('supersedeADR', () => {
    it('delegates to StateManager', () => {
      const sm = mockStateManager();
      const mm = new MemoryManager(sm, '/adrs');
      mm.supersedeADR('old-id', 'new-id');
      expect(sm.supersedeADR).toHaveBeenCalledWith('old-id', 'new-id');
    });
  });

  describe('search', () => {
    it('delegates to StateManager.searchADRs', () => {
      const adrs = [makeADR()];
      const sm = mockStateManager({ searchADRs: vi.fn(() => adrs) });
      const mm = new MemoryManager(sm, '/adrs');
      expect(mm.search('query')).toBe(adrs);
    });
  });

  describe('createADR', () => {
    it('creates in DB and writes to disk', async () => {
      vi.mocked(existsSync).mockReturnValue(true);
      const sm = mockStateManager({
        createADR: vi.fn(() => 'new-id'),
        getADR: vi.fn(() => makeADR({ id: 'new-id' })),
      });
      const mm = new MemoryManager(sm, '/adrs');
      const id = await mm.createADR('Title', 'Content');
      expect(id).toBe('new-id');
      expect(writeFile).toHaveBeenCalled();
    });

    it('creates dir if needed', async () => {
      vi.mocked(existsSync).mockReturnValue(false);
      const sm = mockStateManager({
        createADR: vi.fn(() => 'new-id'),
        getADR: vi.fn(() => makeADR({ id: 'new-id' })),
      });
      const mm = new MemoryManager(sm, '/adrs');
      await mm.createADR('T', 'C');
      expect(mkdir).toHaveBeenCalled();
    });
  });

  describe('getRelevantContext', () => {
    it('searches per name and dedupes', () => {
      const adr1 = makeADR({ id: 'a1' });
      const adr2 = makeADR({ id: 'a2' });
      const sm = mockStateManager({
        searchADRs: vi.fn()
          .mockReturnValueOnce([adr1, adr2])
          .mockReturnValueOnce([adr2]), // duplicate
      });
      const mm = new MemoryManager(sm, '/adrs');
      const results = mm.getRelevantContext(['term1', 'term2']);
      expect(results).toHaveLength(2); // deduped
    });

    it('handles FTS5 errors gracefully', () => {
      const sm = mockStateManager({
        searchADRs: vi.fn(() => { throw new Error('FTS5 syntax'); }),
      });
      const mm = new MemoryManager(sm, '/adrs');
      const results = mm.getRelevantContext(['bad*query']);
      expect(results).toEqual([]);
    });
  });
});
