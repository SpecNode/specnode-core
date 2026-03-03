import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { StoredCredential } from './types.js';

// ---------------------------------------------------------------------------
// Mock node:child_process
// ---------------------------------------------------------------------------
const mockExecSync = vi.fn();
vi.mock('node:child_process', () => ({
  execSync: (...args: unknown[]) => mockExecSync(...args),
}));

// ---------------------------------------------------------------------------
// Mock node:fs (for Windows DPAPI path checks)
// ---------------------------------------------------------------------------
const mockExistsSync = vi.fn().mockReturnValue(false);
const mockMkdirSync = vi.fn();
const mockUnlinkSync = vi.fn();
vi.mock('node:fs', () => ({
  existsSync: (...args: unknown[]) => mockExistsSync(...args),
  mkdirSync: (...args: unknown[]) => mockMkdirSync(...args),
  unlinkSync: (...args: unknown[]) => mockUnlinkSync(...args),
}));

// ---------------------------------------------------------------------------
// Mock node:os
// ---------------------------------------------------------------------------
vi.mock('node:os', () => ({
  homedir: () => '/home/testuser',
  platform: () => 'linux',
}));

import { NativeCredentialManager } from './NativeCredentialManager.js';

beforeEach(() => {
  vi.clearAllMocks();
});

const makeCred = (provider: 'openai' | 'anthropic' | 'google'): StoredCredential => ({
  provider,
  source: 'oauth',
  accessToken: `sk-test-${provider}`,
  createdAt: Date.now(),
  lastUsed: Date.now(),
});

describe('NativeCredentialManager', () => {
  describe('isAvailable()', () => {
    it('returns true on darwin when security CLI exists', () => {
      mockExecSync.mockReturnValue(Buffer.from('/usr/bin/security\n'));
      const mgr = new NativeCredentialManager('darwin');
      expect(mgr.isAvailable()).toBe(true);
      expect(mockExecSync).toHaveBeenCalledWith('which security', expect.objectContaining({ timeout: 2000 }));
    });

    it('returns true on linux when secret-tool CLI exists', () => {
      mockExecSync.mockReturnValue(Buffer.from('/usr/bin/secret-tool\n'));
      const mgr = new NativeCredentialManager('linux');
      expect(mgr.isAvailable()).toBe(true);
      expect(mockExecSync).toHaveBeenCalledWith('which secret-tool', expect.objectContaining({ timeout: 2000 }));
    });

    it('returns true on win32 when PowerShell + DPAPI available', () => {
      mockExecSync.mockReturnValue(Buffer.from('ok\n'));
      const mgr = new NativeCredentialManager('win32');
      expect(mgr.isAvailable()).toBe(true);
      expect(mockExecSync).toHaveBeenCalledWith(
        expect.stringContaining('Add-Type -AssemblyName System.Security'),
        expect.any(Object)
      );
    });

    it('returns false when CLI tool not found', () => {
      mockExecSync.mockImplementation(() => { throw new Error('not found'); });
      const mgr = new NativeCredentialManager('darwin');
      expect(mgr.isAvailable()).toBe(false);
    });

    it('returns false for unsupported platforms', () => {
      const mgr = new NativeCredentialManager('freebsd' as NodeJS.Platform);
      expect(mgr.isAvailable()).toBe(false);
    });

    it('caches availability result', () => {
      mockExecSync.mockReturnValue(Buffer.from('/usr/bin/secret-tool\n'));
      const mgr = new NativeCredentialManager('linux');
      mgr.isAvailable();
      mgr.isAvailable();
      // execSync called only once (cached)
      expect(mockExecSync).toHaveBeenCalledTimes(1);
    });
  });

  describe('macOS Keychain (darwin)', () => {
    it('get() calls security find-generic-password and decodes base64 JSON', () => {
      const cred = makeCred('openai');
      const encoded = Buffer.from(JSON.stringify(cred)).toString('base64');
      mockExecSync.mockReturnValue(Buffer.from(encoded + '\n'));

      const mgr = new NativeCredentialManager('darwin');
      const result = mgr.get('openai');

      expect(mockExecSync).toHaveBeenCalledWith(
        'security find-generic-password -s "specnode" -a "openai" -w',
        expect.objectContaining({ timeout: 3000 })
      );
      expect(result).not.toBeNull();
      expect(result!.provider).toBe('openai');
      expect(result!.accessToken).toBe('sk-test-openai');
    });

    it('set() calls security add-generic-password with -U flag', () => {
      mockExecSync.mockReturnValue(Buffer.from(''));
      const mgr = new NativeCredentialManager('darwin');
      const cred = makeCred('anthropic');

      const result = mgr.set(cred);

      expect(result).toBe(true);
      expect(mockExecSync).toHaveBeenCalledWith(
        expect.stringContaining('security add-generic-password -U -s "specnode" -a "anthropic"'),
        expect.any(Object)
      );
    });

    it('remove() calls security delete-generic-password', () => {
      mockExecSync.mockReturnValue(Buffer.from(''));
      const mgr = new NativeCredentialManager('darwin');

      const result = mgr.remove('google');

      expect(result).toBe(true);
      expect(mockExecSync).toHaveBeenCalledWith(
        'security delete-generic-password -s "specnode" -a "google"',
        expect.any(Object)
      );
    });

    it('get() returns null on error', () => {
      mockExecSync.mockImplementation(() => { throw new Error('not found'); });
      const mgr = new NativeCredentialManager('darwin');
      expect(mgr.get('openai')).toBeNull();
    });
  });

  describe('Linux libsecret', () => {
    it('get() calls secret-tool lookup', () => {
      const cred = makeCred('google');
      const encoded = Buffer.from(JSON.stringify(cred)).toString('base64');
      mockExecSync.mockReturnValue(Buffer.from(encoded));

      const mgr = new NativeCredentialManager('linux');
      const result = mgr.get('google');

      expect(mockExecSync).toHaveBeenCalledWith(
        'secret-tool lookup service "specnode" account "google"',
        expect.objectContaining({ timeout: 3000 })
      );
      expect(result).not.toBeNull();
      expect(result!.provider).toBe('google');
    });

    it('set() calls secret-tool store with input option', () => {
      mockExecSync.mockReturnValue(Buffer.from(''));
      const mgr = new NativeCredentialManager('linux');
      const cred = makeCred('openai');

      const result = mgr.set(cred);

      expect(result).toBe(true);
      expect(mockExecSync).toHaveBeenCalledWith(
        expect.stringContaining('secret-tool store'),
        expect.objectContaining({ input: expect.any(String) })
      );
    });

    it('remove() calls secret-tool clear', () => {
      mockExecSync.mockReturnValue(Buffer.from(''));
      const mgr = new NativeCredentialManager('linux');

      expect(mgr.remove('anthropic')).toBe(true);
      expect(mockExecSync).toHaveBeenCalledWith(
        'secret-tool clear service "specnode" account "anthropic"',
        expect.any(Object)
      );
    });
  });

  describe('Windows DPAPI (win32)', () => {
    it('set() calls powershell with DPAPI Protect', () => {
      mockExecSync.mockReturnValue(Buffer.from(''));
      mockExistsSync.mockReturnValue(false);
      const mgr = new NativeCredentialManager('win32');
      const cred = makeCred('openai');

      const result = mgr.set(cred);

      expect(result).toBe(true);
      expect(mockExecSync).toHaveBeenCalledWith(
        expect.stringContaining('ProtectedData]::Protect'),
        expect.objectContaining({ timeout: 5000 })
      );
    });

    it('get() returns null when DPAPI file does not exist', () => {
      mockExistsSync.mockReturnValue(false);
      const mgr = new NativeCredentialManager('win32');
      expect(mgr.get('openai')).toBeNull();
    });

    it('get() calls powershell with DPAPI Unprotect when file exists', () => {
      const cred = makeCred('anthropic');
      const encoded = Buffer.from(JSON.stringify(cred)).toString('base64');
      mockExistsSync.mockReturnValue(true);
      mockExecSync.mockReturnValue(Buffer.from(encoded));

      const mgr = new NativeCredentialManager('win32');
      const result = mgr.get('anthropic');

      expect(result).not.toBeNull();
      expect(result!.provider).toBe('anthropic');
      expect(mockExecSync).toHaveBeenCalledWith(
        expect.stringContaining('Unprotect'),
        expect.any(Object)
      );
    });

    it('remove() deletes DPAPI file via unlinkSync', () => {
      mockExistsSync.mockReturnValue(true);
      const mgr = new NativeCredentialManager('win32');

      expect(mgr.remove('google')).toBe(true);
      expect(mockUnlinkSync).toHaveBeenCalled();
    });

    it('remove() returns false when DPAPI file does not exist', () => {
      mockExistsSync.mockReturnValue(false);
      const mgr = new NativeCredentialManager('win32');
      expect(mgr.remove('google')).toBe(false);
    });
  });

  describe('list()', () => {
    it('returns credentials for all known providers', () => {
      const openaiCred = makeCred('openai');
      const googleCred = makeCred('google');

      mockExecSync.mockImplementation((cmd: string) => {
        if (typeof cmd === 'string') {
          if (cmd.includes('"openai"')) return Buffer.from(Buffer.from(JSON.stringify(openaiCred)).toString('base64'));
          if (cmd.includes('"google"')) return Buffer.from(Buffer.from(JSON.stringify(googleCred)).toString('base64'));
        }
        throw new Error('not found');
      });

      const mgr = new NativeCredentialManager('darwin');
      const list = mgr.list();

      expect(list).toHaveLength(2);
      expect(list.map(c => c.provider)).toContain('openai');
      expect(list.map(c => c.provider)).toContain('google');
    });

    it('returns empty array when no credentials exist', () => {
      mockExecSync.mockImplementation(() => { throw new Error('not found'); });
      const mgr = new NativeCredentialManager('linux');
      expect(mgr.list()).toEqual([]);
    });
  });

  describe('backendName()', () => {
    it('returns "macOS Keychain" for darwin', () => {
      expect(new NativeCredentialManager('darwin').backendName()).toBe('macOS Keychain');
    });

    it('returns "libsecret" for linux', () => {
      expect(new NativeCredentialManager('linux').backendName()).toBe('libsecret');
    });

    it('returns "Windows DPAPI" for win32', () => {
      expect(new NativeCredentialManager('win32').backendName()).toBe('Windows DPAPI');
    });
  });

  describe('error handling', () => {
    it('set() returns false when command fails', () => {
      mockExecSync.mockImplementation(() => { throw new Error('command failed'); });
      const mgr = new NativeCredentialManager('darwin');
      expect(mgr.set(makeCred('openai'))).toBe(false);
    });

    it('remove() returns false when command fails', () => {
      mockExecSync.mockImplementation(() => { throw new Error('command failed'); });
      const mgr = new NativeCredentialManager('linux');
      expect(mgr.remove('openai')).toBe(false);
    });

    it('get() returns null for unsupported platform', () => {
      const mgr = new NativeCredentialManager('aix' as NodeJS.Platform);
      expect(mgr.get('openai')).toBeNull();
    });

    it('set() returns false for unsupported platform', () => {
      const mgr = new NativeCredentialManager('aix' as NodeJS.Platform);
      expect(mgr.set(makeCred('openai'))).toBe(false);
    });

    it('remove() returns false for unsupported platform', () => {
      const mgr = new NativeCredentialManager('aix' as NodeJS.Platform);
      expect(mgr.remove('openai')).toBe(false);
    });
  });
});
