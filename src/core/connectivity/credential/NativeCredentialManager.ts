/**
 * NativeCredentialManager — Platform-native credential storage.
 *
 * Uses the OS credential manager for secure storage:
 * - macOS: Keychain via `security` CLI
 * - Linux: libsecret via `secret-tool` CLI
 * - Windows: DPAPI via PowerShell (user-scoped encryption)
 *
 * Falls back gracefully if native tools are unavailable.
 * All credential values are base64-encoded JSON to avoid shell escaping issues.
 */

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { homedir, platform as osPlatform } from 'node:os';
import { join } from 'node:path';
import type { ProviderName } from '../types.js';
import type { StoredCredential } from './types.js';

const SERVICE = 'specnode';
const KNOWN_PROVIDERS: ProviderName[] = ['openai', 'anthropic', 'google', 'ollama'];

export class NativeCredentialManager {
  private readonly _platform: NodeJS.Platform;
  private _available: boolean | null = null;

  constructor(platformOverride?: NodeJS.Platform) {
    this._platform = platformOverride ?? osPlatform();
  }

  /**
   * Check if platform-native credential storage is available.
   * Result is cached after first check.
   */
  isAvailable(): boolean {
    if (this._available !== null) return this._available;
    try {
      switch (this._platform) {
        case 'darwin':
          execSync('which security', { stdio: 'pipe', timeout: 2000 });
          this._available = true;
          break;
        case 'linux':
          execSync('which secret-tool', { stdio: 'pipe', timeout: 2000 });
          this._available = true;
          break;
        case 'win32':
          execSync(
            'powershell -NoProfile -Command "Add-Type -AssemblyName System.Security; echo ok"',
            { stdio: 'pipe', timeout: 5000 }
          );
          this._available = true;
          break;
        default:
          this._available = false;
      }
    } catch {
      this._available = false;
    }
    return this._available;
  }

  /**
   * Retrieve a stored credential for a provider.
   */
  get(provider: ProviderName): StoredCredential | null {
    try {
      let encoded: string;
      switch (this._platform) {
        case 'darwin':
          encoded = execSync(
            `security find-generic-password -s "${SERVICE}" -a "${provider}" -w`,
            { stdio: 'pipe', timeout: 3000 }
          ).toString().trim();
          break;
        case 'linux':
          encoded = execSync(
            `secret-tool lookup service "${SERVICE}" account "${provider}"`,
            { stdio: 'pipe', timeout: 3000 }
          ).toString().trim();
          break;
        case 'win32':
          encoded = this._dpapiRead(provider);
          break;
        default:
          return null;
      }

      if (!encoded) return null;
      return JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')) as StoredCredential;
    } catch {
      return null;
    }
  }

  /**
   * Store a credential for a provider.
   */
  set(credential: StoredCredential): boolean {
    try {
      const json = JSON.stringify(credential);
      const encoded = Buffer.from(json).toString('base64');

      switch (this._platform) {
        case 'darwin':
          // -U flag: update if entry already exists
          execSync(
            `security add-generic-password -U -s "${SERVICE}" -a "${credential.provider}" -w "${encoded}"`,
            { stdio: 'pipe', timeout: 3000 }
          );
          return true;

        case 'linux':
          // secret-tool reads value from stdin via input option
          execSync(
            `secret-tool store --label="SpecNode ${credential.provider}" service "${SERVICE}" account "${credential.provider}"`,
            { input: encoded, stdio: ['pipe', 'pipe', 'pipe'], timeout: 3000 }
          );
          return true;

        case 'win32':
          this._dpapiWrite(credential.provider, encoded);
          return true;

        default:
          return false;
      }
    } catch {
      return false;
    }
  }

  /**
   * Remove a credential for a provider.
   */
  remove(provider: ProviderName): boolean {
    try {
      switch (this._platform) {
        case 'darwin':
          execSync(
            `security delete-generic-password -s "${SERVICE}" -a "${provider}"`,
            { stdio: 'pipe', timeout: 3000 }
          );
          return true;

        case 'linux':
          execSync(
            `secret-tool clear service "${SERVICE}" account "${provider}"`,
            { stdio: 'pipe', timeout: 3000 }
          );
          return true;

        case 'win32':
          return this._dpapiDelete(provider);

        default:
          return false;
      }
    } catch {
      return false;
    }
  }

  /**
   * List all stored credentials by probing known providers.
   */
  list(): StoredCredential[] {
    const results: StoredCredential[] = [];
    for (const provider of KNOWN_PROVIDERS) {
      const cred = this.get(provider);
      if (cred) results.push(cred);
    }
    return results;
  }

  /**
   * Get the backend name for display purposes.
   */
  backendName(): string {
    switch (this._platform) {
      case 'darwin': return 'macOS Keychain';
      case 'linux': return 'libsecret';
      case 'win32': return 'Windows DPAPI';
      default: return 'file (AES-256-GCM)';
    }
  }

  // --- Windows DPAPI helpers ---

  private _dpapiDir(): string {
    const dir = join(homedir(), '.specnode');
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  private _dpapiPath(provider: ProviderName): string {
    return join(this._dpapiDir(), `cred-${provider}.dpapi`);
  }

  private _dpapiWrite(provider: ProviderName, encoded: string): void {
    const filePath = this._dpapiPath(provider).replace(/\\/g, '\\\\');
    const ps = [
      'Add-Type -AssemblyName System.Security',
      `$bytes = [Text.Encoding]::UTF8.GetBytes('${encoded}')`,
      '$protected = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)',
      `[IO.File]::WriteAllBytes('${filePath}', $protected)`,
    ].join('; ');
    execSync(`powershell -NoProfile -Command "${ps}"`, { stdio: 'pipe', timeout: 5000 });
  }

  private _dpapiRead(provider: ProviderName): string {
    const filePath = this._dpapiPath(provider);
    if (!existsSync(filePath)) return '';
    const escaped = filePath.replace(/\\/g, '\\\\');
    const ps = [
      'Add-Type -AssemblyName System.Security',
      `$data = [IO.File]::ReadAllBytes('${escaped}')`,
      '$decrypted = [Security.Cryptography.ProtectedData]::Unprotect($data, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)',
      '[Text.Encoding]::UTF8.GetString($decrypted)',
    ].join('; ');
    return execSync(`powershell -NoProfile -Command "${ps}"`, { stdio: 'pipe', timeout: 5000 })
      .toString().trim();
  }

  private _dpapiDelete(provider: ProviderName): boolean {
    const filePath = this._dpapiPath(provider);
    if (!existsSync(filePath)) return false;
    try {
      unlinkSync(filePath);
      return true;
    } catch {
      return false;
    }
  }
}
