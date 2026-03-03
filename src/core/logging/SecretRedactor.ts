import type { RedactionPattern } from './types.js';

const DEFAULT_PATTERNS: RedactionPattern[] = [
  { name: 'openai-key', pattern: /sk-[A-Za-z0-9]{20,}/g, replacement: 'sk-***' },
  { name: 'bearer-token', pattern: /Bearer\s+[A-Za-z0-9\-._~+/]+=*/g, replacement: 'Bearer ***' },
  { name: 'basic-auth', pattern: /Basic\s+[A-Za-z0-9+/]+=*/g, replacement: 'Basic ***' },
  { name: 'password-env', pattern: /PASSWORD\s*=\s*\S+/gi, replacement: 'PASSWORD=***' },
  { name: 'api-key-env', pattern: /API_KEY\s*=\s*\S+/gi, replacement: 'API_KEY=***' },
  { name: 'secret-env', pattern: /SECRET\s*=\s*\S+/gi, replacement: 'SECRET=***' },
  { name: 'token-env', pattern: /TOKEN\s*=\s*\S+/gi, replacement: 'TOKEN=***' },
  { name: 'key-param', pattern: /key=[A-Za-z0-9\-._~+/]+=*/gi, replacement: 'key=***' },
  { name: 'anthropic-key', pattern: /sk-ant-[A-Za-z0-9\-]{20,}/g, replacement: 'sk-ant-***' },
  { name: 'github-token', pattern: /gh[pousr]_[A-Za-z0-9]{36,}/g, replacement: 'gh*_***' },
];

export class SecretRedactor {
  private readonly patterns: RedactionPattern[];

  constructor(extraPatterns?: RedactionPattern[]) {
    this.patterns = [...DEFAULT_PATTERNS, ...(extraPatterns ?? [])];
  }

  redact(text: string): string {
    let result = text;
    for (const p of this.patterns) {
      // Reset lastIndex for global regexes
      p.pattern.lastIndex = 0;
      result = result.replace(p.pattern, p.replacement);
    }
    return result;
  }

  addPattern(pattern: RedactionPattern): void {
    this.patterns.push(pattern);
  }

  getPatternNames(): string[] {
    return this.patterns.map(p => p.name);
  }
}
