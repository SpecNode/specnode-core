import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CredentialResolver } from './CredentialResolver.js';
import type { CredentialSource, ResolvedCredential } from './types.js';

// Helper to create mock credential sources
function createMockSource(
  type: string,
  resolveFn: (provider: string) => Promise<ResolvedCredential | null>
): CredentialSource {
  return { type: type as any, resolve: resolveFn };
}

describe('CredentialResolver', () => {
  it('resolve() returns first matching source credential', async () => {
    const source1 = createMockSource('oauth', async () => null);
    const source2 = createMockSource('cli_session', async (p) => ({
      apiKey: 'from-cli',
      source: 'cli_session',
      provider: p as any,
      refreshable: false,
    }));
    const source3 = createMockSource('env_var', async (p) => ({
      apiKey: 'from-env',
      source: 'env_var',
      provider: p as any,
      refreshable: false,
    }));

    const resolver = new CredentialResolver([source1, source2, source3]);
    const result = await resolver.resolve('openai');
    expect(result!.apiKey).toBe('from-cli');
  });

  it('resolve() skips sources that return null', async () => {
    const source1 = createMockSource('oauth', async () => null);
    const source2 = createMockSource('cli_session', async () => null);
    const source3 = createMockSource('env_var', async (p) => ({
      apiKey: 'from-env',
      source: 'env_var',
      provider: p as any,
      refreshable: false,
    }));

    const resolver = new CredentialResolver([source1, source2, source3]);
    const result = await resolver.resolve('openai');
    expect(result!.apiKey).toBe('from-env');
  });

  it('resolve() returns null when all sources return null', async () => {
    const source1 = createMockSource('oauth', async () => null);
    const source2 = createMockSource('env_var', async () => null);

    const resolver = new CredentialResolver([source1, source2]);
    const result = await resolver.resolve('openai');
    expect(result).toBeNull();
  });

  it('resolve() caches result for same provider', async () => {
    let callCount = 0;
    const source = createMockSource('env_var', async (p) => {
      callCount++;
      return { apiKey: 'cached-key', source: 'env_var', provider: p as any, refreshable: false };
    });

    const resolver = new CredentialResolver([source]);
    await resolver.resolve('openai');
    await resolver.resolve('openai');
    expect(callCount).toBe(1); // Only called once due to cache
  });

  it('resolve() does not cache null results', async () => {
    let callCount = 0;
    const source = createMockSource('env_var', async () => {
      callCount++;
      return null;
    });

    const resolver = new CredentialResolver([source]);
    await resolver.resolve('openai');
    await resolver.resolve('openai');
    expect(callCount).toBe(2); // Called twice since null is not cached
  });

  it('resolve() re-resolves after invalidate()', async () => {
    let callCount = 0;
    const source1 = createMockSource('cli_session', async (p) => {
      callCount++;
      return { apiKey: `key-${callCount}`, source: 'cli_session', provider: p as any, refreshable: false };
    });
    const source2 = createMockSource('env_var', async (p) => ({
      apiKey: 'env-key', source: 'env_var', provider: p as any, refreshable: false,
    }));

    const resolver = new CredentialResolver([source1, source2]);
    const first = await resolver.resolve('openai');
    expect(first!.apiKey).toBe('key-1');

    resolver.invalidate('openai');
    const second = await resolver.resolve('openai');
    // After invalidation, cli_session is excluded, so env_var is used
    expect(second!.apiKey).toBe('env-key');
  });

  it('resolve() re-resolves expired cached credential', async () => {
    let callCount = 0;
    const source = createMockSource('env_var', async (p) => {
      callCount++;
      return {
        apiKey: `key-${callCount}`,
        source: 'env_var',
        provider: p as any,
        refreshable: false,
        expiresAt: callCount === 1 ? Date.now() - 1000 : undefined, // First call: already expired
      };
    });

    const resolver = new CredentialResolver([source]);
    const first = await resolver.resolve('openai');
    expect(first!.apiKey).toBe('key-1');

    // Second call should re-resolve because the cached one is expired
    const second = await resolver.resolve('openai');
    expect(second!.apiKey).toBe('key-2');
  });

  it('resolve() continues to next source when a source throws', async () => {
    const source1 = createMockSource('oauth', async () => { throw new Error('OAuth broken'); });
    const source2 = createMockSource('env_var', async (p) => ({
      apiKey: 'fallback-key', source: 'env_var', provider: p as any, refreshable: false,
    }));

    const resolver = new CredentialResolver([source1, source2]);
    const result = await resolver.resolve('openai');
    expect(result!.apiKey).toBe('fallback-key');
  });

  it('resolve() skips excluded source after invalidate()', async () => {
    const source1 = createMockSource('cli_session', async (p) => ({
      apiKey: 'cli-key', source: 'cli_session', provider: p as any, refreshable: false,
    }));
    const source2 = createMockSource('env_var', async (p) => ({
      apiKey: 'env-key', source: 'env_var', provider: p as any, refreshable: false,
    }));

    const resolver = new CredentialResolver([source1, source2]);

    // First resolve returns cli_session
    const first = await resolver.resolve('openai');
    expect(first!.source).toBe('cli_session');

    // Invalidate excludes cli_session
    resolver.invalidate('openai');

    // Second resolve skips cli_session, returns env_var
    const second = await resolver.resolve('openai');
    expect(second!.source).toBe('env_var');
  });

  it('resolve() tries remaining sources after excluding one', async () => {
    const source1 = createMockSource('oauth', async () => null);
    const source2 = createMockSource('cli_session', async (p) => ({
      apiKey: 'cli-key', source: 'cli_session', provider: p as any, refreshable: false,
    }));
    const source3 = createMockSource('env_var', async (p) => ({
      apiKey: 'env-key', source: 'env_var', provider: p as any, refreshable: false,
    }));

    const resolver = new CredentialResolver([source1, source2, source3]);
    await resolver.resolve('openai');
    resolver.invalidate('openai'); // Excludes cli_session

    const result = await resolver.resolve('openai');
    expect(result!.source).toBe('env_var');
    expect(result!.apiKey).toBe('env-key');
  });

  it('status() returns not_found when no credential', async () => {
    const resolver = new CredentialResolver([]);
    const status = await resolver.status('openai');
    expect(status.health).toBe('not_found');
    expect(status.source).toBe('none');
    expect(status.detail).toBe('No credential found');
  });

  it('status() returns valid for non-expiring credential', async () => {
    const source = createMockSource('env_var', async (p) => ({
      apiKey: 'test-key', source: 'env_var', provider: p as any, refreshable: false,
    }));

    const resolver = new CredentialResolver([source]);
    const status = await resolver.status('openai');
    expect(status.health).toBe('valid');
    expect(status.detail).toContain('no expiry');
  });

  it('status() returns expiring for credential within 5-minute buffer', async () => {
    const source = createMockSource('env_var', async (p) => ({
      apiKey: 'test-key', source: 'env_var', provider: p as any, refreshable: false,
      expiresAt: Date.now() + 2 * 60 * 1000, // 2 minutes from now
    }));

    const resolver = new CredentialResolver([source]);
    const status = await resolver.status('openai');
    expect(status.health).toBe('expiring');
  });

  it('status() returns expired for past-expiry credential', async () => {
    const source = createMockSource('env_var', async (p) => ({
      apiKey: 'test-key', source: 'env_var', provider: p as any, refreshable: false,
      expiresAt: Date.now() - 60000, // 1 minute ago
    }));

    const resolver = new CredentialResolver([source]);
    // Clear any cache first
    resolver.clearCache();
    const status = await resolver.status('openai');
    // The resolve() itself should return null for expired, OR it returns the expired one and status detects it
    expect(['expired', 'not_found']).toContain(status.health);
  });

  it('clearCache() removes all cached credentials and exclusions', async () => {
    const source = createMockSource('cli_session', async (p) => ({
      apiKey: 'cli-key', source: 'cli_session', provider: p as any, refreshable: false,
    }));

    const resolver = new CredentialResolver([source]);
    await resolver.resolve('openai');
    resolver.invalidate('openai');

    // After clearCache, cli_session should no longer be excluded
    resolver.clearCache();
    const result = await resolver.resolve('openai');
    expect(result!.source).toBe('cli_session');
  });
});
