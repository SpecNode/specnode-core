import type { ProviderName } from '../../types.js';
import type { CredentialSource, ResolvedCredential } from '../types.js';
import type { CredentialStore } from '../CredentialStore.js';

/**
 * OAuth credential source — currently a stub.
 *
 * No LLM provider (OpenAI, Anthropic, Google) currently offers public
 * OAuth2 PKCE endpoints for third-party CLI tools. This source checks
 * the encrypted credential store for any previously stored OAuth tokens
 * and returns them if valid. The actual OAuth browser flow will be
 * implemented when providers enable third-party OAuth.
 *
 * This source is first in the resolution chain. When OAuth becomes
 * available, it will be the preferred credential source.
 */
export class OAuthStubSource implements CredentialSource {
  readonly type = 'oauth' as const;
  private readonly store: CredentialStore;

  constructor(store: CredentialStore) {
    this.store = store;
  }

  async resolve(provider: ProviderName): Promise<ResolvedCredential | null> {
    if (provider === 'ollama') return null;

    // Check if there's a stored OAuth credential that hasn't expired
    const stored = this.store.get(provider);
    if (!stored || stored.source !== 'oauth') return null;

    // Check expiry
    if (stored.expiresAt && stored.expiresAt < Date.now()) {
      // Token expired — future: attempt refresh. For now, return null.
      return null;
    }

    return {
      apiKey: stored.accessToken,
      source: 'oauth',
      provider,
      expiresAt: stored.expiresAt,
      refreshable: !!stored.refreshToken,
    };
  }
}
