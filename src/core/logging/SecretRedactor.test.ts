import { describe, it, expect } from 'vitest';
import { SecretRedactor } from './SecretRedactor.js';

describe('SecretRedactor', () => {
  const redactor = new SecretRedactor();

  it('redacts OpenAI API keys', () => {
    expect(redactor.redact('key is sk-abc123def456ghi789jkl012mno')).toBe('key is sk-***');
  });

  it('redacts Anthropic API keys', () => {
    expect(redactor.redact('sk-ant-abc123-def456ghi789jkl012mno')).toBe('sk-ant-***');
  });

  it('redacts Bearer tokens', () => {
    expect(redactor.redact('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.test')).toBe(
      'Authorization: Bearer ***'
    );
  });

  it('redacts Basic auth', () => {
    expect(redactor.redact('Authorization: Basic dXNlcjpwYXNz')).toBe('Authorization: Basic ***');
  });

  it('redacts PASSWORD= env vars', () => {
    expect(redactor.redact('DATABASE_PASSWORD=supersecret123')).toBe('DATABASE_PASSWORD=***');
  });

  it('redacts API_KEY= env vars', () => {
    expect(redactor.redact('MY_API_KEY=abc123xyz')).toBe('MY_API_KEY=***');
  });

  it('redacts key= params', () => {
    expect(redactor.redact('url?key=abc123def456')).toBe('url?key=***');
  });

  it('redacts GitHub tokens', () => {
    expect(redactor.redact('token: ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij1234')).toBe('token: gh*_***');
  });

  it('handles multiple secrets in one string', () => {
    const input = 'sk-longapikey1234567890ab Bearer eyJ123.test PASSWORD=secret';
    const result = redactor.redact(input);
    expect(result).not.toContain('longapikey');
    expect(result).not.toContain('eyJ123');
    expect(result).not.toContain('secret');
  });

  it('leaves clean text unchanged', () => {
    const clean = 'This is a normal log message with no secrets.';
    expect(redactor.redact(clean)).toBe(clean);
  });

  it('supports custom patterns', () => {
    const custom = new SecretRedactor([
      { name: 'custom', pattern: /CUSTOM_\w+/g, replacement: 'CUSTOM_***' },
    ]);
    expect(custom.redact('value is CUSTOM_secret_thing')).toBe('value is CUSTOM_***');
  });

  it('addPattern works after construction', () => {
    const r = new SecretRedactor();
    r.addPattern({ name: 'ssn', pattern: /\d{3}-\d{2}-\d{4}/g, replacement: '***-**-****' });
    expect(r.redact('SSN: 123-45-6789')).toBe('SSN: ***-**-****');
  });
});
