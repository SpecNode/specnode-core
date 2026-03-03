import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SnapshotService } from './SnapshotService.js';

// ---------------------------------------------------------------------------
// Mock child_process.execSync
// ---------------------------------------------------------------------------

const execSyncMock = vi.fn();

vi.mock('child_process', () => ({
  execSync: (...args: unknown[]) => execSyncMock(...args),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// SnapshotService
// ---------------------------------------------------------------------------

describe('SnapshotService', () => {
  const svc = new SnapshotService('/project');

  // -- createSnapshot -------------------------------------------------------

  describe('createSnapshot', () => {
    it('runs git stash when directory is dirty', async () => {
      execSyncMock
        .mockReturnValueOnce(' M file.ts\n')   // git status --porcelain
        .mockReturnValueOnce('');                // git stash push
      await svc.createSnapshot('1');
      expect(execSyncMock).toHaveBeenCalledTimes(2);
      expect(execSyncMock.mock.calls[1][0]).toContain('git stash push');
      expect(execSyncMock.mock.calls[1][0]).toContain('spn-snapshot-wave-1');
    });

    it('warns on clean directory (no stash)', async () => {
      execSyncMock.mockReturnValueOnce('');      // clean status
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await svc.createSnapshot('2');
      expect(spy).toHaveBeenCalled();
      expect(execSyncMock).toHaveBeenCalledTimes(1); // only status check
      spy.mockRestore();
    });

    it('throws on git failure', async () => {
      execSyncMock
        .mockReturnValueOnce(' M file.ts\n')
        .mockImplementationOnce(() => { throw new Error('git error'); });
      await expect(svc.createSnapshot('3')).rejects.toThrow(/Failed to create snapshot/);
    });
  });

  // -- restoreSnapshot ------------------------------------------------------

  describe('restoreSnapshot', () => {
    it('runs reset → clean → apply sequence', async () => {
      execSyncMock
        .mockReturnValueOnce('')                                                    // git reset --hard
        .mockReturnValueOnce('')                                                    // git clean -fd
        .mockReturnValueOnce('stash@{0}: On main: spn-snapshot-wave-1\n')          // git stash list
        .mockReturnValueOnce('');                                                   // git stash apply
      await svc.restoreSnapshot('1');
      expect(execSyncMock).toHaveBeenCalledTimes(4);
      expect(execSyncMock.mock.calls[0][0]).toBe('git reset --hard');
      expect(execSyncMock.mock.calls[1][0]).toBe('git clean -fd');
      expect(execSyncMock.mock.calls[3][0]).toContain('git stash apply');
    });

    it('throws on missing stash', async () => {
      execSyncMock
        .mockReturnValueOnce('')     // reset
        .mockReturnValueOnce('')     // clean
        .mockReturnValueOnce('');    // empty stash list
      await expect(svc.restoreSnapshot('999')).rejects.toThrow(/Failed to restore/);
    });

    it('throws on failure', async () => {
      execSyncMock.mockImplementationOnce(() => { throw new Error('fail'); });
      await expect(svc.restoreSnapshot('1')).rejects.toThrow(/Failed to restore/);
    });
  });

  // -- dropSnapshot ---------------------------------------------------------

  describe('dropSnapshot', () => {
    it('runs git stash drop', async () => {
      execSyncMock
        .mockReturnValueOnce('stash@{0}: On main: spn-snapshot-wave-1\n') // stash list
        .mockReturnValueOnce('');                                          // stash drop
      await svc.dropSnapshot('1');
      expect(execSyncMock.mock.calls[1][0]).toContain('git stash drop');
    });

    it('warns on missing stash', async () => {
      execSyncMock.mockReturnValueOnce('');
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await svc.dropSnapshot('999');
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });

    it('throws on failure', async () => {
      execSyncMock
        .mockReturnValueOnce('stash@{0}: On main: spn-snapshot-wave-1\n')
        .mockImplementationOnce(() => { throw new Error('drop failed'); });
      await expect(svc.dropSnapshot('1')).rejects.toThrow(/Failed to drop/);
    });
  });

  // -- listSnapshots --------------------------------------------------------

  describe('listSnapshots', () => {
    it('filters spn-snapshot lines', async () => {
      execSyncMock.mockReturnValueOnce(
        'stash@{0}: On main: spn-snapshot-wave-1\nstash@{1}: WIP\n'
      );
      const list = await svc.listSnapshots();
      expect(list).toHaveLength(1);
      expect(list[0]).toContain('spn-snapshot');
    });

    it('returns empty on no snapshots', async () => {
      execSyncMock.mockReturnValueOnce('');
      const list = await svc.listSnapshots();
      expect(list).toEqual([]);
    });

    it('returns empty on git failure', async () => {
      execSyncMock.mockImplementationOnce(() => { throw new Error('fail'); });
      const list = await svc.listSnapshots();
      expect(list).toEqual([]);
    });
  });
});
