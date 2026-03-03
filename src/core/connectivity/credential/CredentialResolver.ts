import type { ProviderName } from '../types.js';
import type { CredentialSource, CredentialStatus, ResolvedCredential, CredentialHealth } from './types.js';

/**
 * Resolves credentials for LLM providers using an ordered chain of sources.
 * Default chain order: OAuth -> CLI session -> env var (fixed, not configurable).
 * First source to return a valid credential wins.
 * Results are cached per provider for the process lifetime.
 */
export class CredentialResolver {
  private readonly sources: CredentialSource[];
  private readonly cache = new Map<ProviderName, ResolvedCredential>();
  private readonly excludedSources = new Map<ProviderName, Set<string>>();

  constructor(sources: CredentialSource[]) {
    this.sources = sources;
  }

  /**
   * Resolve a credential for the given provider.
   * Uses cache if available. Tries sources in order, returns first match.
   * Skips sources that have been excluded for this provider (after auth failure).
   */
  async resolve(provider: ProviderName): Promise<ResolvedCredential | null> {
    // Return cached credential if available and not expired
    const cached = this.cache.get(provider);
    if (cached) {
      if (!cached.expiresAt || cached.expiresAt > Date.now()) {
        return cached;
      }
      // Expired — clear cache and re-resolve
      this.cache.delete(provider);
    }

    const excluded = this.excludedSources.get(provider);

    // Try each source in order
    for (const source of this.sources) {
      // Skip sources excluded due to prior auth failure
      if (excluded?.has(source.type)) continue;

      try {
        const result = await source.resolve(provider);
        if (result) {
          this.cache.set(provider, result);
          return result;
        }
      } catch {
        // Source failed — silently continue to next source
      }
    }

    return null;
  }

  /**
   * Get credential status for a provider (for sn doctor / sn connect --status).
   */
  async status(provider: ProviderName): Promise<CredentialStatus> {
    const credential = await this.resolve(provider);

    if (!credential) {
      return {
        provider,
        source: 'none',
        health: 'not_found',
        detail: 'No credential found',
      };
    }

    let health: CredentialHealth = 'valid';
    let detail = `${credential.source} credential`;

    if (credential.expiresAt) {
      const now = Date.now();
      const fiveMinutes = 5 * 60 * 1000;
      if (credential.expiresAt < now) {
        health = 'expired';
        detail = `${credential.source} credential expired`;
      } else if (credential.expiresAt < now + fiveMinutes) {
        health = 'expiring';
        const remaining = Math.round((credential.expiresAt - now) / 60000);
        detail = `${credential.source} credential expires in ${remaining}m`;
      } else {
        const expiryDate = new Date(credential.expiresAt).toISOString().split('T')[0];
        detail = `${credential.source} credential (expires ${expiryDate})`;
      }
    } else {
      detail = `${credential.source} credential (no expiry)`;
    }

    return {
      provider,
      source: credential.source,
      health,
      expiresAt: credential.expiresAt,
      detail,
    };
  }

  /**
   * Invalidate cached credential for a provider and exclude the source
   * that provided it (called on 401/403 from LLM call).
   * Next resolve() call will re-run the source chain, skipping the excluded source.
   */
  invalidate(provider: ProviderName): void {
    const cached = this.cache.get(provider);
    if (cached) {
      // Exclude the source that provided the bad credential
      if (!this.excludedSources.has(provider)) {
        this.excludedSources.set(provider, new Set());
      }
      this.excludedSources.get(provider)!.add(cached.source);
    }
    this.cache.delete(provider);
  }

  /**
   * Clear all cached credentials and exclusions.
   */
  clearCache(): void {
    this.cache.clear();
    this.excludedSources.clear();
  }
}
