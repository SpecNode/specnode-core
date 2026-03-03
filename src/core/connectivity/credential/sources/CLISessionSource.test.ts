import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock node:fs
// ---------------------------------------------------------------------------

const mockFiles: Record<string, string> = {};

vi.mock('node:fs', () => ({
  existsSync: (p: string) => {
    const norm = p.replace(/\\/g, '/');
    return Object.keys(mockFiles).some(k => norm.endsWith(k));
  },
  readFileSync: (p: string) => {
    const norm = p.replace(/\\/g, '/');
    for (const [k, v] of Object.entries(mockFiles)) {
      if (norm.endsWith(k)) return v;
    }
    throw new Error(`ENOENT: ${p}`);
  },
}));

vi.mock('node:os', () => ({
  homedir: () => '/home/testuser',
}));

import { CLISessionSource } from './CLISessionSource.js';

beforeEach(() => {
  vi.clearAllMocks();
  for (const key of Object.keys(mockFiles)) delete mockFiles[key];
});

describe('CLISessionSource', () => {
  let source: CLISessionSource;

  beforeEach(() => {
    source = new CLISessionSource();
  });

  it('resolve() returns null for ollama', async () => {
    const result = await source.resolve('ollama');
    expect(result).toBeNull();
  });

  it('resolve() returns credential when Claude Code credentials file exists with apiKey', async () => {
    mockFiles['.claude/.credentials.json'] = JSON.stringify({ apiKey: 'sk-ant-test-123' });
    const result = await source.resolve('anthropic');
    expect(result).not.toBeNull();
    expect(result!.apiKey).toBe('sk-ant-test-123');
    expect(result!.source).toBe('cli_session');
    expect(result!.provider).toBe('anthropic');
  });

  it('resolve() returns credential when Codex auth file exists with token field', async () => {
    mockFiles['.codex/auth.json'] = JSON.stringify({ token: 'sk-test-codex-token' });
    const result = await source.resolve('openai');
    expect(result).not.toBeNull();
    expect(result!.apiKey).toBe('sk-test-codex-token');
    expect(result!.source).toBe('cli_session');
  });

  it('resolve() returns null when Google ADC file has no api_key field', async () => {
    mockFiles['.config/gcloud/application_default_credentials.json'] = JSON.stringify({
      client_id: 'xxx',
      client_secret: 'yyy',
      type: 'authorized_user',
    });
    const result = await source.resolve('google');
    expect(result).toBeNull();
  });

  it('resolve() returns null when file does not exist', async () => {
    const result = await source.resolve('anthropic');
    expect(result).toBeNull();
  });

  it('resolve() returns null when file contains invalid JSON', async () => {
    mockFiles['.claude/.credentials.json'] = 'not valid json {{{';
    const result = await source.resolve('anthropic');
    expect(result).toBeNull();
  });

  it('resolve() returns null when token field is empty string', async () => {
    mockFiles['.claude/.credentials.json'] = JSON.stringify({ apiKey: '' });
    const result = await source.resolve('anthropic');
    expect(result).toBeNull();
  });

  it('resolve() tries multiple file paths and returns first match', async () => {
    // Second path has the credential
    mockFiles['.claude/credentials.json'] = JSON.stringify({ apiKey: 'sk-ant-from-second' });
    const result = await source.resolve('anthropic');
    expect(result).not.toBeNull();
    expect(result!.apiKey).toBe('sk-ant-from-second');
  });

  it('resolve() includes expiresAt when present in JSON', async () => {
    const expiresAt = Date.now() + 3600000;
    mockFiles['.claude/.credentials.json'] = JSON.stringify({ apiKey: 'sk-ant-test', expiresAt });
    const result = await source.resolve('anthropic');
    expect(result).not.toBeNull();
    expect(result!.expiresAt).toBe(expiresAt);
  });

  it('resolve() returns refreshable: false', async () => {
    mockFiles['.claude/.credentials.json'] = JSON.stringify({ apiKey: 'sk-ant-test' });
    const result = await source.resolve('anthropic');
    expect(result!.refreshable).toBe(false);
  });
});
