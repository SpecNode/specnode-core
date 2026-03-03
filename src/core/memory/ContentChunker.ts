/**
 * ContentChunker — Splits markdown and TypeScript files into embeddable chunks.
 *
 * Classifies content into 7 types by file path convention, splits markdown at
 * heading boundaries with 1-sentence overlap, extracts TypeScript exports via AST.
 */

import { fromMarkdown } from 'mdast-util-from-markdown';
import ts from 'typescript';
import { randomUUID } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import { basename, relative, join } from 'path';
import { countTokens } from '../mapper/TokenCounter.js';
import { ContentHasher } from '../mapper/ContentHasher.js';
import type { ContentType, ContentChunk } from './types.js';
import { globby } from 'globby';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_CHUNK_TOKENS = 2000;
const MIN_CHUNK_TOKENS = 50;
const hasher = new ContentHasher();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Walk mdast node tree and concatenate text values. Avoids transitive mdast-util-to-string dependency. */
function nodeToString(node: any): string {
  if (typeof node === 'string') return node;
  if (node.value) return node.value;
  if (node.children) return node.children.map(nodeToString).join('');
  return '';
}

/** Extract the last sentence from a text block for overlap. */
function lastSentence(text: string): string {
  const match = text.match(/[^.!?:]*[.!?:]\s*$/);
  if (match) return match[0].trim();
  return text.slice(-100);
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

export function classifyFile(filePath: string): ContentType {
  if (filePath.includes('src/') && filePath.endsWith('.ts')) return 'code_context';

  const base = basename(filePath).toLowerCase();
  if (base.endsWith('-summary.md') || base === 'summary.md') return 'summaries';
  if (base.endsWith('-verification.md') || base.endsWith('-structural-verification.md')) return 'findings';
  if (base.endsWith('-plan.md') || base.endsWith('-hardened-plan.md') || base.endsWith('-plan-frozen.md')) return 'decisions';
  if (base.endsWith('-research.md')) return 'research';
  if (base.endsWith('-context.md')) return 'decisions';
  if (base === 'lessons.md' || base.endsWith('-lessons.md')) return 'lessons';
  if (base === 'bugs.md' || base.endsWith('-bugs.md')) return 'bugs';
  return 'summaries';
}

export function extractPhaseAndMilestone(filePath: string): { phase: number; milestone: string } {
  const phaseMatch = filePath.match(/phases\/(\d+)-/);
  const phase = phaseMatch ? parseInt(phaseMatch[1], 10) : 0;

  const milestoneMatch = filePath.match(/archive\/milestone-v([\d.]+)/);
  const milestone = milestoneMatch ? `v${milestoneMatch[1]}` : 'current';

  return { phase, milestone };
}

// ---------------------------------------------------------------------------
// Markdown chunking
// ---------------------------------------------------------------------------

export function chunkMarkdown(content: string, filePath: string): ContentChunk[] {
  const meta = extractPhaseAndMilestone(filePath);
  const contentType = classifyFile(filePath);
  const isFrozen = filePath.includes('/archive/');

  // Strip YAML frontmatter
  let body = content;
  if (body.startsWith('---')) {
    const endIdx = body.indexOf('---', 3);
    if (endIdx !== -1) {
      body = body.slice(endIdx + 3).trim();
    }
  }

  // Parse markdown AST
  const tree = fromMarkdown(body);

  // Split at heading boundaries
  const sections: Array<{ heading: string; headingPath: string; content: string }> = [];
  let currentHeading = basename(filePath);
  let currentPath = currentHeading;
  let currentContent = '';
  const headingStack: string[] = [];

  for (const node of tree.children) {
    if (node.type === 'heading') {
      // Save current section
      if (currentContent.trim()) {
        sections.push({ heading: currentHeading, headingPath: currentPath, content: currentContent.trim() });
      }
      // Update heading tracking
      const depth = (node as any).depth as number;
      const headingText = nodeToString(node);
      // Trim stack to current depth
      while (headingStack.length >= depth) headingStack.pop();
      headingStack.push(headingText);
      currentHeading = headingText;
      currentPath = headingStack.join(' > ');
      currentContent = '';
    } else {
      // Render node to text
      if (node.type === 'table') {
        // Flatten table to key:value pairs
        const rows = (node as any).children || [];
        const headerRow = rows[0];
        const headers = headerRow ? (headerRow.children || []).map((cell: any) => nodeToString(cell)) : [];
        for (let i = 1; i < rows.length; i++) {
          const cells = (rows[i].children || []).map((cell: any) => nodeToString(cell));
          const pairs = headers.map((h: string, idx: number) => `${h}: ${cells[idx] || ''}`).join(', ');
          currentContent += pairs + '\n';
        }
      } else {
        currentContent += nodeToString(node) + '\n\n';
      }
    }
  }

  // Save last section
  if (currentContent.trim()) {
    sections.push({ heading: currentHeading, headingPath: currentPath, content: currentContent.trim() });
  }

  // Handle files with no headings
  if (sections.length === 0 && body.trim()) {
    sections.push({ heading: basename(filePath), headingPath: basename(filePath), content: body.trim() });
  }

  // Apply 1-sentence overlap
  for (let i = 1; i < sections.length; i++) {
    const overlap = lastSentence(sections[i - 1].content);
    sections[i].content = overlap + '\n\n' + sections[i].content;
  }

  // Apply size limits and build chunks
  const chunks: ContentChunk[] = [];

  for (const section of sections) {
    let parts: string[];
    const tokenCount = countTokens(section.content);

    if (tokenCount > MAX_CHUNK_TOKENS) {
      // Split at paragraph boundaries
      parts = section.content.split(/\n\n+/).reduce((acc: string[], para: string) => {
        if (acc.length === 0) {
          acc.push(para);
        } else {
          const last = acc[acc.length - 1];
          if (countTokens(last + '\n\n' + para) <= MAX_CHUNK_TOKENS) {
            acc[acc.length - 1] = last + '\n\n' + para;
          } else {
            acc.push(para);
          }
        }
        return acc;
      }, []);
    } else {
      parts = [section.content];
    }

    for (const part of parts) {
      let finalContent = part;
      const tc = countTokens(finalContent);

      // Truncate if still over limit
      if (tc > MAX_CHUNK_TOKENS) {
        const words = finalContent.split(/\s+/);
        let truncated = '';
        for (const word of words) {
          const candidate = truncated ? truncated + ' ' + word : word;
          if (countTokens(candidate) > MAX_CHUNK_TOKENS - 5) break;
          truncated = candidate;
        }
        finalContent = truncated + ' [truncated]';
      }

      const finalTokenCount = countTokens(finalContent);

      // Skip tiny chunks unless it's the only one
      if (finalTokenCount < MIN_CHUNK_TOKENS && sections.length > 1) continue;

      chunks.push({
        id: randomUUID(),
        content: finalContent,
        source_file: filePath,
        content_type: contentType,
        phase: meta.phase,
        milestone: meta.milestone,
        heading_path: section.headingPath,
        token_count: finalTokenCount,
        content_hash: hasher.hashSync(finalContent),
        frozen: isFrozen,
      });
    }
  }

  return chunks;
}

// ---------------------------------------------------------------------------
// TypeScript chunking
// ---------------------------------------------------------------------------

function hasExportModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  const modifiers = ts.getModifiers(node);
  return modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
}

export function chunkTypeScript(content: string, filePath: string): ContentChunk[] {
  const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true);
  const chunks: ContentChunk[] = [];

  for (const stmt of sourceFile.statements) {
    if (!hasExportModifier(stmt)) continue;

    let name = 'unknown';
    let kind = 'declaration';

    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      name = stmt.name.text;
      kind = 'function';
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      name = stmt.name.text;
      kind = 'class';
    } else if (ts.isInterfaceDeclaration(stmt)) {
      name = stmt.name.text;
      kind = 'interface';
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      name = stmt.name.text;
      kind = 'type';
    } else if (ts.isEnumDeclaration(stmt)) {
      name = stmt.name.text;
      kind = 'enum';
    } else if (ts.isVariableStatement(stmt)) {
      const decl = stmt.declarationList.declarations[0];
      if (decl && ts.isIdentifier(decl.name)) {
        name = decl.name.text;
        kind = 'const';
      }
    } else {
      continue;
    }

    // Extract JSDoc
    const jsDocNodes = (stmt as any).jsDoc;
    let jsDoc = '';
    if (jsDocNodes && Array.isArray(jsDocNodes)) {
      jsDoc = jsDocNodes.map((d: any) => d.comment ?? '').filter(Boolean).join('\n');
      if (jsDoc) jsDoc = '/** ' + jsDoc + ' */\n';
    }

    // Extract declaration text
    let declText = content.substring(stmt.pos, stmt.end).trim();
    if (countTokens(declText) > 1500) {
      const words = declText.split(/\s+/);
      let truncated = '';
      for (const word of words) {
        const candidate = truncated ? truncated + ' ' + word : word;
        if (countTokens(candidate) > 1450) break;
        truncated = candidate;
      }
      declText = truncated + ' [truncated]';
    }

    const chunkContent = `// ${filePath}\n// Export: ${name} (${kind})\n${jsDoc}${declText}`;

    chunks.push({
      id: randomUUID(),
      content: chunkContent,
      source_file: filePath,
      content_type: 'code_context',
      phase: 0,
      milestone: 'current',
      heading_path: `${basename(filePath)} > ${name}`,
      token_count: countTokens(chunkContent),
      content_hash: hasher.hashSync(chunkContent),
      frozen: false,
    });
  }

  return chunks;
}

// ---------------------------------------------------------------------------
// File dispatch
// ---------------------------------------------------------------------------

export function chunkFile(filePath: string, content: string): ContentChunk[] {
  if (filePath.endsWith('.ts') && !filePath.endsWith('.test.ts') && !filePath.endsWith('.d.ts')) {
    return chunkTypeScript(content, filePath);
  }
  if (filePath.endsWith('.md')) {
    return chunkMarkdown(content, filePath);
  }
  return [];
}

// ---------------------------------------------------------------------------
// File scanning
// ---------------------------------------------------------------------------

export async function scanPlanningFiles(planningDir: string): Promise<string[]> {
  const files = await globby('**/*.md', {
    cwd: planningDir,
    absolute: true,
    ignore: ['**/node_modules/**', '**/.git/**', '**/.specnode/**'],
  });
  return files.sort();
}

export async function scanSourceFiles(srcDir: string): Promise<string[]> {
  const files = await globby('**/*.ts', {
    cwd: srcDir,
    absolute: true,
    ignore: ['**/*.test.ts', '**/*.d.ts', '**/node_modules/**', '**/dist/**'],
  });
  return files.sort();
}
