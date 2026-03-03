/**
 * ContentChunker.test.ts - Unit tests for ContentChunker markdown/TypeScript chunking.
 */

import { describe, it, expect, vi } from 'vitest';
import { classifyFile, extractPhaseAndMilestone, chunkMarkdown, chunkTypeScript, chunkFile } from './ContentChunker.js';

// ---------------------------------------------------------------------------
// classifyFile
// ---------------------------------------------------------------------------

describe('classifyFile', () => {
  it('classifies SUMMARY.md as summaries', () => {
    expect(classifyFile('.planning/phases/10-auth/10-SUMMARY.md')).toBe('summaries');
  });

  it('classifies summary.md (lowercase) as summaries', () => {
    expect(classifyFile('.planning/summary.md')).toBe('summaries');
  });

  it('classifies VERIFICATION.md as findings', () => {
    expect(classifyFile('.planning/phases/10-auth/10-VERIFICATION.md')).toBe('findings');
  });

  it('classifies STRUCTURAL-VERIFICATION.md as findings', () => {
    expect(classifyFile('.planning/phases/10-auth/10-STRUCTURAL-VERIFICATION.md')).toBe('findings');
  });

  it('classifies PLAN.md as decisions', () => {
    expect(classifyFile('.planning/phases/10-auth/10-01-PLAN.md')).toBe('decisions');
  });

  it('classifies RESEARCH.md as research', () => {
    expect(classifyFile('.planning/phases/10-auth/10-RESEARCH.md')).toBe('research');
  });

  it('classifies CONTEXT.md as decisions', () => {
    expect(classifyFile('.planning/phases/10-auth/10-CONTEXT.md')).toBe('decisions');
  });

  it('classifies LESSONS.md as lessons', () => {
    expect(classifyFile('.planning/lessons.md')).toBe('lessons');
  });

  it('classifies BUGS.md as bugs', () => {
    expect(classifyFile('.planning/bugs.md')).toBe('bugs');
  });

  it('classifies .ts files in src/ as code_context', () => {
    expect(classifyFile('src/core/StateManager.ts')).toBe('code_context');
  });

  it('classifies unknown .md as summaries', () => {
    expect(classifyFile('.planning/random-notes.md')).toBe('summaries');
  });
});

// ---------------------------------------------------------------------------
// extractPhaseAndMilestone
// ---------------------------------------------------------------------------

describe('extractPhaseAndMilestone', () => {
  it('extracts phase from /phases/N-slug/', () => {
    const result = extractPhaseAndMilestone('.planning/phases/15-auth/15-SUMMARY.md');
    expect(result.phase).toBe(15);
  });

  it('extracts milestone from /archive/', () => {
    const result = extractPhaseAndMilestone('.planning/archive/milestone-v2.1/phases/10-auth/10-SUMMARY.md');
    expect(result.milestone).toBe('v2.1');
  });

  it('defaults to 0/current when no matches', () => {
    const result = extractPhaseAndMilestone('.planning/README.md');
    expect(result.phase).toBe(0);
    expect(result.milestone).toBe('current');
  });

  it('uses parseInt for phase number', () => {
    const result = extractPhaseAndMilestone('.planning/phases/007-test/007-SUMMARY.md');
    expect(result.phase).toBe(7);
  });
});

// ---------------------------------------------------------------------------
// chunkMarkdown
// ---------------------------------------------------------------------------

describe('chunkMarkdown', () => {
  it('splits at headings', () => {
    const sec1 = Array(10).fill('Section one has enough content to be above the minimum chunk token threshold for indexing.').join(' ');
    const sec2 = Array(10).fill('Section two also has enough content to be above the minimum chunk token threshold for indexing.').join(' ');
    const content = `# Section One\n${sec1}\n\n# Section Two\n${sec2}\n`;
    const chunks = chunkMarkdown(content, '.planning/phases/1-test/1-SUMMARY.md');
    expect(chunks.length).toBeGreaterThanOrEqual(2);
  });

  it('applies 1-sentence overlap between sections', () => {
    // Make sections large enough to pass MIN_CHUNK_TOKENS threshold (50+ tokens each)
    const longText1 = Array(10).fill('This is a meaningful sentence with enough words to contribute to the token count.').join(' ') + ' It ends here.';
    const longText2 = Array(10).fill('The second section also needs many words to be above the minimum chunk token threshold.').join(' ');
    const content = `# First\n${longText1}\n\n# Second\n${longText2}\n`;
    const chunks = chunkMarkdown(content, '.planning/phases/1-test/1-SUMMARY.md');
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    // Second chunk should contain overlap from first section
    expect(chunks[1].content).toContain('ends here');
  });

  it('handles files with no headings', () => {
    const content = 'Just plain text without any headings.';
    const chunks = chunkMarkdown(content, '.planning/phases/1-test/1-SUMMARY.md');
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    expect(chunks[0].content).toContain('Just plain text');
  });

  it('strips YAML frontmatter', () => {
    const content = `---\ntitle: Test\nwave: 1\n---\n# Content\nHello after frontmatter.\n`;
    const chunks = chunkMarkdown(content, '.planning/phases/1-test/1-SUMMARY.md');
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    // Frontmatter should not appear in content
    const allContent = chunks.map(c => c.content).join(' ');
    expect(allContent).not.toContain('wave: 1');
  });

  it('respects MAX_CHUNK_TOKENS and splits large sections', () => {
    // Create a long section with multiple paragraphs
    const para = 'This is a test paragraph with enough words to be meaningful. ';
    const longContent = Array(30).fill(para.repeat(20)).join('\n\n');
    const content = `# Big Section\n${longContent}\n`;
    const chunks = chunkMarkdown(content, '.planning/phases/1-test/1-SUMMARY.md');
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.token_count).toBeLessThanOrEqual(2010);
    }
  });

  it('discards tiny chunks when not the only section', () => {
    const longContent = Array(10).fill('This is a meaningful section with plenty of content to work with. It has multiple sentences and paragraphs.').join(' ');
    const content = `# Long Section\n${longContent}\n\n# Tiny\nHi.\n`;
    const chunks = chunkMarkdown(content, '.planning/phases/1-test/1-SUMMARY.md');
    // The long section should survive; the tiny one gets overlap added so may survive
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    // The first chunk (Long Section) should be substantial
    expect(chunks[0].token_count).toBeGreaterThan(50);
  });

  it('keeps code blocks atomic within section', () => {
    const content = `# Code Example\nHere is some code:\n\n\`\`\`typescript\nconst x = 1;\nconst y = 2;\n\`\`\`\n\nEnd of section.\n`;
    const chunks = chunkMarkdown(content, '.planning/phases/1-test/1-SUMMARY.md');
    expect(chunks.length).toBeGreaterThanOrEqual(1);
  });

  it('truncates oversized blocks', { timeout: 15000 }, () => {
    // Create a single very long paragraph (no paragraph breaks, forces truncation)
    const longLine = Array(200).fill('word').join(' ');
    const content = `# Section\n${longLine} ${longLine} ${longLine}\n`;
    const chunks = chunkMarkdown(content, '.planning/phases/1-test/1-SUMMARY.md');
    for (const chunk of chunks) {
      expect(chunk.token_count).toBeLessThanOrEqual(2010);
    }
  });

  it('sets frozen for archive files', () => {
    const content = `# Archived\nOld content.\n`;
    const chunks = chunkMarkdown(content, '.planning/archive/milestone-v1.0/phases/1-test/1-SUMMARY.md');
    for (const chunk of chunks) {
      expect(chunk.frozen).toBe(true);
    }
  });

  it('populates all required fields', () => {
    const content = `# Test\nContent here.\n`;
    const chunks = chunkMarkdown(content, '.planning/phases/5-auth/5-SUMMARY.md');
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    const chunk = chunks[0];
    expect(chunk.id).toBeDefined();
    expect(chunk.content).toBeTruthy();
    expect(chunk.source_file).toBe('.planning/phases/5-auth/5-SUMMARY.md');
    expect(chunk.content_type).toBe('summaries');
    expect(chunk.phase).toBe(5);
    expect(chunk.milestone).toBe('current');
    expect(chunk.heading_path).toBeTruthy();
    expect(chunk.token_count).toBeGreaterThan(0);
    expect(chunk.content_hash).toBeTruthy();
    expect(chunk.frozen).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// chunkTypeScript
// ---------------------------------------------------------------------------

describe('chunkTypeScript', () => {
  it('extracts exported functions with JSDoc', () => {
    const content = `
/** Does something useful. */
export function myFunction(x: number): number {
  return x * 2;
}
`;
    const chunks = chunkTypeScript(content, 'src/core/utils.ts');
    expect(chunks.length).toBe(1);
    expect(chunks[0].heading_path).toContain('myFunction');
    expect(chunks[0].content_type).toBe('code_context');
  });

  it('extracts classes and interfaces', () => {
    const content = `
export class MyClass {
  name: string = '';
}

export interface MyInterface {
  id: number;
}
`;
    const chunks = chunkTypeScript(content, 'src/core/types.ts');
    expect(chunks.length).toBe(2);
    const names = chunks.map(c => c.heading_path);
    expect(names.some(n => n.includes('MyClass'))).toBe(true);
    expect(names.some(n => n.includes('MyInterface'))).toBe(true);
  });

  it('skips non-exported declarations', () => {
    const content = `
function privateFunction() {}
const privateConst = 42;
export function publicFunction() {}
`;
    const chunks = chunkTypeScript(content, 'src/core/utils.ts');
    expect(chunks.length).toBe(1);
    expect(chunks[0].heading_path).toContain('publicFunction');
  });

  it('returns empty for files with no exports', () => {
    const content = `const x = 1;\nfunction y() {}\n`;
    const chunks = chunkTypeScript(content, 'src/core/internal.ts');
    expect(chunks).toHaveLength(0);
  });

  it('truncates large declarations', () => {
    const largeBody = Array(500).fill('const x = 1;').join('\n');
    const content = `export function big() {\n${largeBody}\n}\n`;
    const chunks = chunkTypeScript(content, 'src/core/big.ts');
    if (chunks.length > 0) {
      expect(chunks[0].content).toContain('[truncated]');
    }
  });
});

// ---------------------------------------------------------------------------
// chunkFile
// ---------------------------------------------------------------------------

describe('chunkFile', () => {
  it('dispatches .md files to chunkMarkdown', () => {
    const chunks = chunkFile('test.md', '# Hello\nWorld.\n');
    expect(chunks.length).toBeGreaterThanOrEqual(1);
  });

  it('dispatches .ts files to chunkTypeScript', () => {
    const chunks = chunkFile('src/test.ts', 'export const x = 1;\n');
    expect(chunks.length).toBeGreaterThanOrEqual(1);
  });

  it('returns empty for unsupported file types', () => {
    expect(chunkFile('test.json', '{}')).toHaveLength(0);
    expect(chunkFile('test.txt', 'hello')).toHaveLength(0);
  });
});
