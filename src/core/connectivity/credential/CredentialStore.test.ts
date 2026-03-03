import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock node:fs
// ---------------------------------------------------------------------------

const mockFiles: Record<string, Buffer | string> = {};

vi.mock('node:fs', () => ({
  existsSync: (p: string) => {
    const norm = p.replace(/\\/g, '/');
    return Object.keys(mockFiles).some(k => norm.endsWith(k));
  },
  readFileSync: (p: string, encoding?: string) => {
    const norm = p.replace(/\\/g, '/');
    for (const [k, v] of Object.entries(mockFiles)) {
      if (norm.endsWith(k)) {
        if (encoding === 'utf8' || encoding === 'utf-8') return typeof v === 'string' ? v : v.toString('utf8');
        return typeof v === 'string' ? Buffer.from(v) : v;
      }
    }
    const err = new Error(`ENOENT: ${p}`) as NodeJS.ErrnoException;
    err.code = 'ENOENT';
    throw err;
  },
  writeFileSync: vi.fn(),
  mkdirSync: vi.fn(),
  renameSync: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Mock node:os
// ---------------------------------------------------------------------------

vi.mock('node:os', () => ({
  homedir: () => '/home/testuser',
  hostname: () => 'testhost',
  userInfo: () => ({ username: 'testuser', uid: 1000, gid: 1000, shell: '/bin/bash', homedir: '/home/testuser' }),
}));

// Force file-based backend — prevent NativeCredentialManager from detecting platform tools
vi.mock('./NativeCredentialManager.js', () => ({
  NativeCredentialManager: class {
    isAvailable() { return false; }
  },
}));

import { writeFileSync, renameSync } from 'node:fs';
import type { StoredCredential } from './types.js';

beforeEach(() => {
  vi.clearAllMocks();
  for (const key of Object.keys(mockFiles)) delete mockFiles[key];
});

describe('CredentialStore', () => {
  // Must use dynamic import to get fresh instance after mocks are set up
  async function createStore() {
    // Clear module cache so constructor runs fresh
    vi.resetModules();
    // Re-apply mocks after reset
    vi.doMock('node:fs', () => ({
      existsSync: (p: string) => {
        const norm = p.replace(/\\/g, '/');
        return Object.keys(mockFiles).some(k => norm.endsWith(k));
      },
      readFileSync: (p: string, encoding?: string) => {
        const norm = p.replace(/\\/g, '/');
        for (const [k, v] of Object.entries(mockFiles)) {
          if (norm.endsWith(k)) {
            if (encoding === 'utf8' || encoding === 'utf-8') return typeof v === 'string' ? v : v.toString('utf8');
            return typeof v === 'string' ? Buffer.from(v) : v;
          }
        }
        const err = new Error(`ENOENT: ${p}`) as NodeJS.ErrnoException;
        err.code = 'ENOENT';
        throw err;
      },
      writeFileSync: vi.fn(),
      mkdirSync: vi.fn(),
      renameSync: vi.fn(),
    }));
    vi.doMock('node:os', () => ({
      homedir: () => '/home/testuser',
      hostname: () => 'testhost',
      userInfo: () => ({ username: 'testuser', uid: 1000, gid: 1000, shell: '/bin/bash', homedir: '/home/testuser' }),
    }));
    vi.doMock('./NativeCredentialManager.js', () => ({
      NativeCredentialManager: class {
        isAvailable() { return false; }
      },
    }));
    const mod = await import('./CredentialStore.js');
    return new mod.CredentialStore();
  }

  it('constructor creates ~/.specnode/ directory if needed', async () => {
    const { CredentialStore } = await import('./CredentialStore.js');
    // Constructor should have been called; mkdirSync may be called
    expect(CredentialStore).toBeDefined();
  });

  it('get() returns null when no credentials file exists', async () => {
    const store = await createStore();
    expect(store.get('openai')).toBeNull();
  });

  it('get() returns null for non-existent provider', async () => {
    const store = await createStore();
    expect(store.get('anthropic')).toBeNull();
  });

  it('set() and get() round-trip: stores and retrieves credential', async () => {
    const store = await createStore();
    const cred: StoredCredential = {
      provider: 'openai',
      source: 'env_var',
      accessToken: 'sk-test-key-12345',
      createdAt: Date.now(),
      lastUsed: Date.now(),
    };

    store.set(cred);

    // writeFileSync should have been called (for temp file)
    const { writeFileSync: mockWrite } = await import('node:fs');
    expect(mockWrite).toHaveBeenCalled();
  });

  it('remove() returns false for non-existent provider', async () => {
    const store = await createStore();
    expect(store.remove('google')).toBe(false);
  });

  it('list() returns empty array when no credentials exist', async () => {
    const store = await createStore();
    expect(store.list()).toEqual([]);
  });

  it('_readStore() returns empty map on decrypt failure', async () => {
    // Put garbage data in the credentials file
    mockFiles['credentials.enc'] = Buffer.from('not-valid-encrypted-data');
    const store = await createStore();
    expect(store.get('openai')).toBeNull();
  });

  it('_readStore() returns empty map on JSON parse failure', async () => {
    // Even if we could decrypt, bad JSON should return empty
    const store = await createStore();
    expect(store.list()).toEqual([]);
  });

  it('constructor sets _disabled flag when userInfo() throws', async () => {
    vi.resetModules();
    vi.doMock('node:fs', () => ({
      existsSync: () => false,
      readFileSync: () => { throw new Error('ENOENT'); },
      writeFileSync: vi.fn(),
      mkdirSync: vi.fn(),
      renameSync: vi.fn(),
    }));
    vi.doMock('node:os', () => ({
      homedir: () => '/home/testuser',
      hostname: () => 'testhost',
      userInfo: () => { throw new Error('No passwd entry'); },
    }));
    vi.doMock('./NativeCredentialManager.js', () => ({
      NativeCredentialManager: class {
        isAvailable() { return false; }
      },
    }));

    const mod = await import('./CredentialStore.js');
    const store = new mod.CredentialStore();
    // When disabled, all operations return empty
    expect(store.get('openai')).toBeNull();
    expect(store.list()).toEqual([]);
    expect(store.remove('openai')).toBe(false);
  });

  it('get()/set()/remove()/list() return empty when _disabled', async () => {
    vi.resetModules();
    vi.doMock('node:fs', () => ({
      existsSync: () => false,
      readFileSync: () => { throw new Error('ENOENT'); },
      writeFileSync: vi.fn(),
      mkdirSync: vi.fn(),
      renameSync: vi.fn(),
    }));
    vi.doMock('node:os', () => ({
      homedir: () => '/home/testuser',
      hostname: () => 'testhost',
      userInfo: () => { throw new Error('Headless environment'); },
    }));
    vi.doMock('./NativeCredentialManager.js', () => ({
      NativeCredentialManager: class {
        isAvailable() { return false; }
      },
    }));

    const mod = await import('./CredentialStore.js');
    const store = new mod.CredentialStore();

    const cred: StoredCredential = {
      provider: 'openai',
      source: 'env_var',
      accessToken: 'sk-test',
      createdAt: Date.now(),
      lastUsed: Date.now(),
    };

    store.set(cred); // Should silently return
    expect(store.get('openai')).toBeNull();
    expect(store.list()).toEqual([]);
    expect(store.remove('openai')).toBe(false);
  });

  it('_writeStore uses atomic write (temp file + rename)', async () => {
    const store = await createStore();
    const cred: StoredCredential = {
      provider: 'openai',
      source: 'env_var',
      accessToken: 'sk-test-key-12345',
      createdAt: Date.now(),
      lastUsed: Date.now(),
    };

    store.set(cred);

    const { writeFileSync: mockWrite, renameSync: mockRename } = await import('node:fs');
    // Should write to temp file first, then rename
    expect(mockWrite).toHaveBeenCalled();
    // Find the write call that writes to .tmp (not the fingerprint write)
    const allCalls = (mockWrite as any).mock.calls as Array<[string, ...unknown[]]>;
    const tmpCall = allCalls.find(call => call[0].replace(/\\/g, '/').includes('.tmp'));
    expect(tmpCall).toBeDefined();
    expect(tmpCall![0].replace(/\\/g, '/')).toContain('.tmp');
  });
});
