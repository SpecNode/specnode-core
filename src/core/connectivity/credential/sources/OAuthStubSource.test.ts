import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OAuthStubSource } from './OAuthStubSource.js';
import type { StoredCredential } from '../types.js';

// Mock CredentialStore
function createMockStore(data: Record<string, StoredCredential | null> = {}) {
  return {
    get: vi.fn((provider: string) => data[provider] ?? null),
    set: vi.fn(),
    remove: vi.fn(),
    list: vi.fn(() => Object.values(data).filter(Boolean)),
  } as any;
}

describe('OAuthStubSource', () => {
  it('resolve() returns null for ollama', async () => {
    const store = createMockStore();
    const source = new OAuthStubSource(store);
    const result = await source.resolve('ollama');
    expect(result).toBeNull();
  });

  it('resolve() returns null when no stored credential exists', async () => {
    const store = createMockStore();
    const source = new OAuthStubSource(store);
    const result = await source.resolve('openai');
    expect(result).toBeNull();
  });

  it('resolve() returns null when stored credential is not oauth source', async () => {
    const store = createMockStore({
      openai: {
        provider: 'openai',
        source: 'env_var',
        accessToken: 'sk-test',
        createdAt: Date.now(),
        lastUsed: Date.now(),
      },
    });
    const source = new OAuthStubSource(store);
    const result = await source.resolve('openai');
    expect(result).toBeNull();
  });

  it('resolve() returns null when stored oauth token is expired', async () => {
    const store = createMockStore({
      openai: {
        provider: 'openai',
        source: 'oauth',
        accessToken: 'expired-token',
        expiresAt: Date.now() - 60000, // expired 1 minute ago
        createdAt: Date.now() - 7200000,
        lastUsed: Date.now() - 3600000,
      },
    });
    const source = new OAuthStubSource(store);
    const result = await source.resolve('openai');
    expect(result).toBeNull();
  });

  it('resolve() returns credential when stored oauth token is valid', async () => {
    const store = createMockStore({
      openai: {
        provider: 'openai',
        source: 'oauth',
        accessToken: 'valid-oauth-token',
        expiresAt: Date.now() + 3600000, // expires in 1 hour
        createdAt: Date.now(),
        lastUsed: Date.now(),
      },
    });
    const source = new OAuthStubSource(store);
    const result = await source.resolve('openai');
    expect(result).not.toBeNull();
    expect(result!.apiKey).toBe('valid-oauth-token');
    expect(result!.source).toBe('oauth');
    expect(result!.provider).toBe('openai');
  });

  it('resolve() sets refreshable based on presence of refreshToken', async () => {
    const store = createMockStore({
      openai: {
        provider: 'openai',
        source: 'oauth',
        accessToken: 'valid-token',
        refreshToken: 'refresh-token-123',
        expiresAt: Date.now() + 3600000,
        createdAt: Date.now(),
        lastUsed: Date.now(),
      },
    });
    const source = new OAuthStubSource(store);
    const result = await source.resolve('openai');
    expect(result!.refreshable).toBe(true);

    // Without refreshToken
    const store2 = createMockStore({
      openai: {
        provider: 'openai',
        source: 'oauth',
        accessToken: 'valid-token',
        expiresAt: Date.now() + 3600000,
        createdAt: Date.now(),
        lastUsed: Date.now(),
      },
    });
    const source2 = new OAuthStubSource(store2);
    const result2 = await source2.resolve('openai');
    expect(result2!.refreshable).toBe(false);
  });
});
