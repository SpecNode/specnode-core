/**
 * CredentialStore — Credential persistence with platform-native backends.
 *
 * Tries platform-native credential storage first:
 * - macOS: Keychain via `security` CLI
 * - Linux: libsecret via `secret-tool` CLI
 * - Windows: DPAPI via PowerShell (user-scoped encryption)
 *
 * Falls back to AES-256-GCM encrypted file at ~/.specnode/credentials.enc
 * with a machine-derived encryption key (hostname + username + homedir)
 * when native storage is unavailable.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { homedir, hostname, userInfo } from 'node:os';
import { join } from 'node:path';
import type { ProviderName } from '../types.js';
import type { StoredCredential } from './types.js';
import { NativeCredentialManager } from './NativeCredentialManager.js';

export class CredentialStore {
  private readonly storeDir: string;
  private readonly storePath: string;
  private readonly fingerprintPath: string;
  private encryptionKey: Buffer | null = null;
  private _disabled = false;
  private _native: NativeCredentialManager | null = null;
  private _useNative = false;

  constructor(nativeManager?: NativeCredentialManager | false) {
    this.storeDir = join(homedir(), '.specnode');
    this.storePath = join(this.storeDir, 'credentials.enc');
    this.fingerprintPath = join(this.storeDir, 'credentials.fingerprint');

    // Try platform-native credential storage first
    if (nativeManager !== false) {
      const native = nativeManager ?? new NativeCredentialManager();
      if (native.isAvailable()) {
        this._native = native;
        this._useNative = true;
        return; // Skip file-based setup
      }
    }

    // Fall back to file-based encrypted storage
    // Ensure directory exists
    try {
      if (!existsSync(this.storeDir)) {
        mkdirSync(this.storeDir, { recursive: true });
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOSPC') throw err;
      if (code === 'EACCES') throw err;
      process.stderr.write(`[CredentialStore] Failed to create directory: ${(err as Error).message}\n`);
    }

    // Derive encryption key (may fail on headless environments)
    try {
      this.encryptionKey = this._deriveKey();
      this._updateFingerprint();
    } catch (err) {
      process.stderr.write(`[CredentialStore] Key derivation failed: ${(err as Error).message}. Credential store disabled.\n`);
      this._disabled = true;
    }
  }

  /**
   * Get a stored credential for a provider.
   */
  get(provider: ProviderName): StoredCredential | null {
    if (this._useNative) return this._native!.get(provider);
    if (this._disabled) return null;

    const store = this._readStore();
    return store.get(provider) ?? null;
  }

  /**
   * Store (upsert) a credential for a provider.
   */
  set(credential: StoredCredential): void {
    if (this._useNative) { this._native!.set(credential); return; }
    if (this._disabled) return;

    const store = this._readStore();
    store.set(credential.provider, credential);
    this._writeStore(store);
  }

  /**
   * Remove a credential for a provider.
   * @returns true if the credential existed and was removed.
   */
  remove(provider: ProviderName): boolean {
    if (this._useNative) return this._native!.remove(provider);
    if (this._disabled) return false;

    const store = this._readStore();
    const existed = store.delete(provider);
    if (existed) {
      this._writeStore(store);
    }
    return existed;
  }

  /**
   * List all stored credentials.
   */
  list(): StoredCredential[] {
    if (this._useNative) return this._native!.list();
    if (this._disabled) return [];

    const store = this._readStore();
    return Array.from(store.values());
  }

  /**
   * Get the storage backend name for display purposes.
   */
  backendName(): string {
    if (this._useNative) return this._native!.backendName();
    if (this._disabled) return 'disabled';
    return 'file (AES-256-GCM)';
  }

  /**
   * Derive a 32-byte encryption key from machine-specific data.
   * SHA-256 hash of hostname + username + homedir.
   */
  private _deriveKey(): Buffer {
    const info = userInfo();
    const material = `${hostname()}${info.username}${homedir()}`;
    return createHash('sha256').update(material).digest();
  }

  /**
   * Encrypt a string using AES-256-GCM.
   * Returns: [IV (12 bytes)][Auth Tag (16 bytes)][Ciphertext]
   */
  private _encrypt(data: string): Buffer {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey!, iv);
    const encrypted = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([iv, authTag, encrypted]);
  }

  /**
   * Decrypt a buffer using AES-256-GCM.
   * Input format: [IV (12 bytes)][Auth Tag (16 bytes)][Ciphertext]
   */
  private _decrypt(data: Buffer): string {
    if (data.length < 28) {
      throw new Error('Data too short for AES-256-GCM format');
    }

    // Check fingerprint before attempting decryption
    if (!this._checkFingerprint()) {
      process.stderr.write('[CredentialStore] Fingerprint mismatch \u2014 credential store reset. Re-authenticate with sn connect.\n');
      return JSON.stringify({});
    }

    const iv = data.subarray(0, 12);
    const authTag = data.subarray(12, 28);
    const ciphertext = data.subarray(28);

    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey!, iv);
    decipher.setAuthTag(authTag);
    return decipher.update(ciphertext) + decipher.final('utf8');
  }

  /**
   * Read and decrypt the credential store.
   * Returns empty map on any error (file missing, decrypt fail, parse fail).
   */
  private _readStore(): Map<ProviderName, StoredCredential> {
    try {
      if (!existsSync(this.storePath)) {
        return new Map();
      }
      const raw = readFileSync(this.storePath);
      const json = this._decrypt(raw);
      const parsed = JSON.parse(json) as Record<string, StoredCredential>;
      const map = new Map<ProviderName, StoredCredential>();
      for (const [key, value] of Object.entries(parsed)) {
        map.set(key as ProviderName, value);
      }
      return map;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'EACCES') {
        process.stderr.write(`[CredentialStore] Permission denied reading credential store.\n`);
      }
      // All read errors return empty map (graceful degradation)
      return new Map();
    }
  }

  /**
   * Encrypt and write the credential store atomically.
   * Uses write-to-temp-then-rename pattern to prevent corruption.
   */
  private _writeStore(store: Map<ProviderName, StoredCredential>): void {
    const obj: Record<string, StoredCredential> = {};
    for (const [key, value] of store) {
      obj[key] = value;
    }
    const json = JSON.stringify(obj);
    const encrypted = this._encrypt(json);

    try {
      const tmpPath = `${this.storePath}.tmp`;
      writeFileSync(tmpPath, encrypted);
      renameSync(tmpPath, this.storePath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOSPC' || code === 'EACCES') {
        throw new Error(`[CredentialStore] Failed to write credential store: ${(err as Error).message}`);
      }
      process.stderr.write(`[CredentialStore] Write warning: ${(err as Error).message}\n`);
    }
  }

  /**
   * Update the fingerprint file with current key derivation inputs.
   */
  private _updateFingerprint(): void {
    try {
      const info = userInfo();
      const material = `${hostname()}${info.username}${homedir()}`;
      const fingerprint = createHash('sha256').update(material).digest('hex');
      writeFileSync(this.fingerprintPath, fingerprint, 'utf8');
    } catch {
      // Non-fatal — fingerprint is an optimization, not required
    }
  }

  /**
   * Check if the current fingerprint matches the stored one.
   * Returns true if they match or if no fingerprint file exists (first run).
   */
  private _checkFingerprint(): boolean {
    try {
      if (!existsSync(this.fingerprintPath)) return true;
      const stored = readFileSync(this.fingerprintPath, 'utf8').trim();
      const info = userInfo();
      const material = `${hostname()}${info.username}${homedir()}`;
      const current = createHash('sha256').update(material).digest('hex');
      return stored === current;
    } catch {
      return true; // Assume match on error
    }
  }
}
