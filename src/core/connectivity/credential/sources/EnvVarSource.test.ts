import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EnvVarSource } from './EnvVarSource.js';

describe('EnvVarSource', () => {
  let source: EnvVarSource;
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    source = new EnvVarSource();
    // Save existing env vars
    savedEnv['OPENAI_API_KEY'] = process.env.OPENAI_API_KEY;
    savedEnv['ANTHROPIC_API_KEY'] = process.env.ANTHROPIC_API_KEY;
    savedEnv['GOOGLE_GENERATIVE_AI_KEY'] = process.env.GOOGLE_GENERATIVE_AI_KEY;
    // Clear them
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_KEY;
  });

  afterEach(() => {
    // Restore env vars
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('resolve() returns credential when OPENAI_API_KEY is set', async () => {
    process.env.OPENAI_API_KEY = 'sk-test-openai-key';
    const result = await source.resolve('openai');
    expect(result).not.toBeNull();
    expect(result!.apiKey).toBe('sk-test-openai-key');
    expect(result!.source).toBe('env_var');
    expect(result!.provider).toBe('openai');
  });

  it('resolve() returns credential when ANTHROPIC_API_KEY is set', async () => {
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test-key';
    const result = await source.resolve('anthropic');
    expect(result).not.toBeNull();
    expect(result!.apiKey).toBe('sk-ant-test-key');
    expect(result!.provider).toBe('anthropic');
  });

  it('resolve() returns credential when GOOGLE_GENERATIVE_AI_KEY is set', async () => {
    process.env.GOOGLE_GENERATIVE_AI_KEY = 'AIzaSy-test-key';
    const result = await source.resolve('google');
    expect(result).not.toBeNull();
    expect(result!.apiKey).toBe('AIzaSy-test-key');
    expect(result!.provider).toBe('google');
  });

  it('resolve() returns null when env var is empty string', async () => {
    process.env.OPENAI_API_KEY = '';
    const result = await source.resolve('openai');
    expect(result).toBeNull();
  });

  it('resolve() returns null when env var is undefined', async () => {
    delete process.env.OPENAI_API_KEY;
    const result = await source.resolve('openai');
    expect(result).toBeNull();
  });

  it('resolve() returns null for ollama provider', async () => {
    const result = await source.resolve('ollama');
    expect(result).toBeNull();
  });

  it('resolve() returns correct source type env_var', async () => {
    process.env.OPENAI_API_KEY = 'sk-test';
    const result = await source.resolve('openai');
    expect(result!.source).toBe('env_var');
  });

  it('resolve() returns refreshable: false', async () => {
    process.env.OPENAI_API_KEY = 'sk-test';
    const result = await source.resolve('openai');
    expect(result!.refreshable).toBe(false);
  });
});
