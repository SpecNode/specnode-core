import type { ProviderName } from '../../types.js';
import type { CredentialSource, ResolvedCredential } from '../types.js';

/** Maps provider names to their expected environment variable names */
const PROVIDER_ENV_VARS: Record<ProviderName, string | null> = {
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  google: 'GOOGLE_GENERATIVE_AI_KEY',
  ollama: null,  // Ollama does not use API keys
};

export class EnvVarSource implements CredentialSource {
  readonly type = 'env_var' as const;

  async resolve(provider: ProviderName): Promise<ResolvedCredential | null> {
    const envVar = PROVIDER_ENV_VARS[provider];
    if (!envVar) return null;  // Provider doesn't use API keys (e.g., Ollama)

    const apiKey = process.env[envVar];
    if (!apiKey || apiKey.trim() === '') return null;

    return {
      apiKey,
      source: 'env_var',
      provider,
      refreshable: false,
      // Env var API keys do not expire
    };
  }
}
