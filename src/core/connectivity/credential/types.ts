import type { ProviderName } from '../types.js';

/** The method by which a credential was obtained */
export type CredentialSourceType = 'oauth' | 'cli_session' | 'env_var' | 'prompt';

/** Result of resolving a credential for a provider */
export interface ResolvedCredential {
  /** The API key or access token */
  apiKey: string;
  /** Which source provided this credential */
  source: CredentialSourceType;
  /** Provider this credential authenticates against */
  provider: ProviderName;
  /** Unix timestamp when this credential expires (undefined = no expiry) */
  expiresAt?: number;
  /** Whether this credential supports refresh */
  refreshable: boolean;
}

/** Health status of a credential */
export type CredentialHealth = 'valid' | 'expiring' | 'expired' | 'not_found' | 'error';

/** Status info returned by credential health checks */
export interface CredentialStatus {
  provider: ProviderName;
  source: CredentialSourceType | 'none';
  health: CredentialHealth;
  expiresAt?: number;
  /** Human-readable description (e.g., "OAuth token expires in 2h") */
  detail: string;
}

/** Data persisted per credential in the encrypted store */
export interface StoredCredential {
  provider: ProviderName;
  source: CredentialSourceType;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  scopes?: string[];
  createdAt: number;
  lastUsed: number;
}

/** Interface that all credential sources must implement */
export interface CredentialSource {
  /** Source type identifier */
  readonly type: CredentialSourceType;
  /** Attempt to resolve a credential for the given provider. Returns null if not available. */
  resolve(provider: ProviderName): Promise<ResolvedCredential | null>;
}
