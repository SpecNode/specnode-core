import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { ProviderName } from '../../types.js';
import type { CredentialSource, ResolvedCredential } from '../types.js';

interface CLIToolConfig {
  /** File paths to probe, in order of priority */
  paths: string[];
  /** Field names to look for in the JSON file, in order */
  tokenFields: string[];
}

function getCLIToolConfigs(): Record<string, CLIToolConfig> {
  const home = homedir();
  const appData = process.env.APPDATA || join(home, '.config');
  const isWindows = process.platform === 'win32';

  return {
    anthropic: {
      paths: [
        join(home, '.claude', '.credentials.json'),
        join(home, '.claude', 'credentials.json'),
        ...(isWindows ? [join(appData, 'claude', 'credentials.json')] : []),
      ],
      tokenFields: ['apiKey', 'token', 'oauthToken'],
    },
    google: {
      paths: [
        ...(isWindows
          ? [join(appData, 'gcloud', 'application_default_credentials.json')]
          : [join(home, '.config', 'gcloud', 'application_default_credentials.json')]),
      ],
      tokenFields: ['api_key'],
    },
    openai: {
      paths: [
        join(home, '.codex', 'auth.json'),
        ...(isWindows
          ? [join(appData, 'codex', 'auth.json'), join(appData, 'openai', 'auth.json')]
          : [join(home, '.config', 'openai', 'auth.json')]),
      ],
      tokenFields: ['apiKey', 'token', 'api_key'],
    },
  };
}

// TODO: Phase 17+ — add subprocess fallback (claude auth status --json) for non-standard install locations

/**
 * CLISessionSource — Probes known CLI tool auth file paths.
 *
 * Important: Anthropic banned third-party subscription OAuth in February 2026.
 * Tokens detected from Claude Code session files (sk-ant-oat01-*) may be
 * rejected by the Anthropic API for third-party use. The CLISessionSource
 * returns them for diagnostic/resolution purposes, but the LLMRouter must
 * handle 401/403 gracefully by falling through to the next source.
 */
export class CLISessionSource implements CredentialSource {
  readonly type = 'cli_session' as const;

  async resolve(provider: ProviderName): Promise<ResolvedCredential | null> {
    if (provider === 'ollama') return null;

    const configs = getCLIToolConfigs();
    const config = configs[provider];
    if (!config) return null;

    for (const filePath of config.paths) {
      const result = this._probeFile(filePath, config.tokenFields, provider);
      if (result) return result;
    }

    return null;
  }

  private _probeFile(
    filePath: string,
    tokenFields: string[],
    provider: ProviderName
  ): ResolvedCredential | null {
    try {
      if (!existsSync(filePath)) return null;
      const raw = readFileSync(filePath, 'utf-8');
      const data = JSON.parse(raw);

      for (const field of tokenFields) {
        const value = data[field];
        if (typeof value === 'string' && value.trim() !== '') {
          return {
            apiKey: value.trim(),
            source: 'cli_session',
            provider,
            refreshable: false,
            expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
          };
        }
      }
    } catch {
      // File missing, unreadable, or invalid JSON — silently skip
    }
    return null;
  }
}
