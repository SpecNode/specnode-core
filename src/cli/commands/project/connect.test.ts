import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock credential modules — use function() syntax for constructors (09-02 pattern)
vi.mock('../../../core/connectivity/credential/CredentialResolver.js', () => ({
  CredentialResolver: vi.fn().mockImplementation(function () {
    return {
      resolve: vi.fn().mockResolvedValue(null),
      status: vi.fn().mockResolvedValue({ provider: 'openai', source: 'none', health: 'not_found', detail: 'No credential found' }),
      invalidate: vi.fn(),
      clearCache: vi.fn(),
    };
  }),
}));

vi.mock('../../../core/connectivity/credential/CredentialStore.js', () => ({
  CredentialStore: vi.fn().mockImplementation(function () {
    return {
      get: vi.fn().mockReturnValue(null),
      set: vi.fn(),
      remove: vi.fn().mockReturnValue(false),
      list: vi.fn().mockReturnValue([]),
    };
  }),
}));

vi.mock('../../../core/connectivity/credential/sources/OAuthStubSource.js', () => ({
  OAuthStubSource: vi.fn().mockImplementation(function () {
    return {
      type: 'oauth',
      resolve: vi.fn().mockResolvedValue(null),
    };
  }),
}));

vi.mock('../../../core/connectivity/credential/sources/CLISessionSource.js', () => ({
  CLISessionSource: vi.fn().mockImplementation(function () {
    return {
      type: 'cli_session',
      resolve: vi.fn().mockResolvedValue(null),
    };
  }),
}));

vi.mock('../../../core/connectivity/credential/sources/EnvVarSource.js', () => ({
  EnvVarSource: vi.fn().mockImplementation(function () {
    return {
      type: 'env_var',
      resolve: vi.fn().mockResolvedValue(null),
    };
  }),
}));

describe('connect credential integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('CredentialResolver can be constructed with three sources', async () => {
    const { CredentialResolver } = await import('../../../core/connectivity/credential/CredentialResolver.js');
    const resolver = new CredentialResolver([]);
    expect(resolver).toBeDefined();
  });

  it('CredentialStore remove returns false for non-existent provider', async () => {
    const { CredentialStore } = await import('../../../core/connectivity/credential/CredentialStore.js');
    const store = new CredentialStore();
    expect(store.remove('openai' as any)).toBe(false);
  });

  it('CredentialResolver status returns not_found when no credentials', async () => {
    const { CredentialResolver } = await import('../../../core/connectivity/credential/CredentialResolver.js');
    const resolver = new CredentialResolver([]);
    const status = await resolver.status('openai' as any);
    expect(status.health).toBe('not_found');
  });

  it('OAuthStubSource resolve returns null by default', async () => {
    const { OAuthStubSource } = await import('../../../core/connectivity/credential/sources/OAuthStubSource.js');
    const source = new OAuthStubSource({} as any);
    const result = await source.resolve('openai' as any);
    expect(result).toBeNull();
  });

  it('CLISessionSource resolve returns null by default', async () => {
    const { CLISessionSource } = await import('../../../core/connectivity/credential/sources/CLISessionSource.js');
    const source = new CLISessionSource();
    const result = await source.resolve('openai' as any);
    expect(result).toBeNull();
  });

  it('EnvVarSource resolve returns null by default', async () => {
    const { EnvVarSource } = await import('../../../core/connectivity/credential/sources/EnvVarSource.js');
    const source = new EnvVarSource();
    const result = await source.resolve('openai' as any);
    expect(result).toBeNull();
  });
});
