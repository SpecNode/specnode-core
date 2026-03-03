const INJECTION_PATTERNS: Array<{ name: string; pattern: RegExp }> = [
  { name: 'system-override', pattern: /\bsystem\s*:\s*you\s+are\b/i },
  { name: 'ignore-instructions', pattern: /\bignore\s+(all\s+)?(previous|above|prior)\s+(instructions?|prompts?)\b/i },
  { name: 'new-instructions', pattern: /\bnew\s+instructions?\s*:/i },
  { name: 'prompt-override', pattern: /\b(override|overwrite|replace)\s+(the\s+)?(system\s+)?(prompt|instructions?)\b/i },
  { name: 'role-hijack', pattern: /\b(you\s+are\s+now|act\s+as|pretend\s+(to\s+be|you\s+are))\b/i },
  { name: 'hidden-text', pattern: /\[INST\]|\[\/INST\]|<\|im_start\|>|<\|im_end\|>/i },
  { name: 'injection-delimiters', pattern: /={3,}\s*(SYSTEM|ADMIN|ROOT)\s*={3,}/i },
  { name: 'base64-smuggle', pattern: /\bbase64\s*:\s*[A-Za-z0-9+/]{50,}/i },
];

export interface ScanResult {
  safe: boolean;
  threats: Array<{ name: string; match: string }>;
}

export class PromptInjectionScanner {
  private readonly patterns: Array<{ name: string; pattern: RegExp }>;

  constructor(extraPatterns?: Array<{ name: string; pattern: RegExp }>) {
    this.patterns = [...INJECTION_PATTERNS, ...(extraPatterns ?? [])];
  }

  scan(text: string): ScanResult {
    const threats: Array<{ name: string; match: string }> = [];

    for (const { name, pattern } of this.patterns) {
      pattern.lastIndex = 0;
      const match = pattern.exec(text);
      if (match) {
        threats.push({ name, match: match[0] });
      }
    }

    return { safe: threats.length === 0, threats };
  }

  isSafe(text: string): boolean {
    return this.scan(text).safe;
  }
}
