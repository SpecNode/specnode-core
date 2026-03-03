/**
 * ContextParser — Markdown AST-based CONTEXT.md parser and validator.
 *
 * Parses a CONTEXT.md file into a validated ContextBlueprint using:
 *   - mdast-util-from-markdown for AST-based section extraction (avoids regex false positives)
 *   - Zod for schema validation with a 10-word minimum per required section
 *
 * Exports: ContextParser, ContextBlueprint, UnderspecifiedContextError
 */

import { fromMarkdown } from 'mdast-util-from-markdown';
import { z } from 'zod';
import type { Heading, RootContent } from 'mdast';

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

export interface ContextBlueprint {
  why: string;
  how: string;
  todos: string;
  extra: { name: string; content: string }[];
}

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

const CONTEXT_EXAMPLE_SNIPPET = `
Example of a valid CONTEXT.md:

\`\`\`markdown
## Why
We need to implement user authentication because the current system has no
access control, exposing all data publicly. This will secure the endpoints
and enable role-based feature gating.

## How
Use JWT with RS256 signing. The AuthService will issue tokens on login,
store refresh tokens in the database, and middleware will validate each
request. The token TTL is 15 minutes with a 7-day refresh window.

## To-Dos
- [ ] Create AuthService with login/logout/refresh methods
- [ ] Add JWT middleware to protected routes
- [ ] Write integration tests for the auth flow
- [ ] Update API documentation
\`\`\`
`.trim();

export class UnderspecifiedContextError extends Error {
  public readonly found: string[];
  public readonly missing: string[];

  constructor(found: string[], missing: string[]) {
    const foundList =
      found.length > 0 ? found.join(', ') : '(none)';
    const missingList =
      missing.length > 0 ? missing.join(', ') : '(none)';

    const message = [
      'CONTEXT.md validation failed.',
      '',
      `  Found sections    : ${foundList}`,
      `  Missing/Invalid   : ${missingList}`,
      '',
      CONTEXT_EXAMPLE_SNIPPET,
    ].join('\n');

    super(message);
    this.name = 'UnderspecifiedContextError';
    this.found = found;
    this.missing = missing;
  }
}

// ---------------------------------------------------------------------------
// Zod schema
// ---------------------------------------------------------------------------

/**
 * Counts words in a string using whitespace splitting (ignores empty tokens).
 */
function countWords(str: string): number {
  return str.trim().split(/\s+/).filter(Boolean).length;
}

const minWordsSchema = (sectionName: string) =>
  z.string().refine(
    (val) => countWords(val) >= 10,
    { message: `Section "${sectionName}" must contain at least 10 words.` }
  );

const ContextBlueprintSchema = z.object({
  why: minWordsSchema('Why'),
  how: minWordsSchema('How'),
  todos: minWordsSchema('To-Dos'),
  extra: z.array(
    z.object({
      name: z.string(),
      content: z.string(),
    })
  ),
});

// ---------------------------------------------------------------------------
// Required section mapping
// ---------------------------------------------------------------------------

const REQUIRED_SECTIONS = ['Why', 'How', 'To-Dos'] as const;
type RequiredSection = typeof REQUIRED_SECTIONS[number];

const REQUIRED_SECTION_KEYS: Record<RequiredSection, keyof Omit<ContextBlueprint, 'extra'>> = {
  Why: 'why',
  How: 'how',
  'To-Dos': 'todos',
};

// ---------------------------------------------------------------------------
// ContextParser
// ---------------------------------------------------------------------------

export class ContextParser {
  /**
   * Parse and validate a CONTEXT.md string into a ContextBlueprint.
   *
   * Algorithm:
   *   1. Parse markdown into an AST using mdast-util-from-markdown.
   *   2. Find all depth-2 headings (## ...).
   *   3. Check for duplicate required headings — throw if found.
   *   4. Extract section content by slicing the raw markdown string from
   *      the heading's end offset to the start of the next same-or-higher heading.
   *   5. Validate with Zod (10-word minimum on required sections).
   *   6. Return ContextBlueprint or throw UnderspecifiedContextError.
   *
   * @throws UnderspecifiedContextError if sections are missing, duplicated, or too short.
   */
  static parse(markdown: string): ContextBlueprint {
    const tree = fromMarkdown(markdown);

    // Collect all depth-2 heading nodes with their text content
    interface HeadingEntry {
      text: string;
      node: Heading;
      index: number; // position in tree.children
    }

    const depth2Headings: HeadingEntry[] = [];

    for (let i = 0; i < tree.children.length; i++) {
      const child = tree.children[i];
      if (child.type === 'heading' && child.depth === 2) {
        // Extract heading text from its child text nodes
        const text = child.children
          .filter((c): c is Extract<typeof c, { type: 'text' }> => c.type === 'text')
          .map((c) => c.value)
          .join('');
        depth2Headings.push({ text, node: child, index: i });
      }
    }

    // Check for duplicate required headings
    for (const requiredName of REQUIRED_SECTIONS) {
      const matches = depth2Headings.filter((h) => h.text === requiredName);
      if (matches.length > 1) {
        const found = depth2Headings.map((h) => h.text);
        const missing: string[] = [];
        throw new UnderspecifiedContextError(found, [
          `Duplicate "## ${requiredName}" heading found (${matches.length} occurrences). Remove duplicates.`,
        ]);
      }
    }

    // Extract content for each heading by slicing raw markdown
    // Content spans from the heading's end offset to the start of the next heading (depth <= 2)
    const sectionContents = new Map<string, string>();

    for (let i = 0; i < depth2Headings.length; i++) {
      const entry = depth2Headings[i];
      const headingNode = entry.node;

      // Start of content: immediately after the heading line
      const contentStart = headingNode.position?.end?.offset;
      if (contentStart === undefined) {
        sectionContents.set(entry.text, '');
        continue;
      }

      // Find end of content: start of the next heading with depth <= 2, or EOF
      let contentEnd = markdown.length;
      for (let j = entry.index + 1; j < tree.children.length; j++) {
        const sibling = tree.children[j] as RootContent;
        if (sibling.type === 'heading' && sibling.depth <= 2) {
          const siblingStart = sibling.position?.start?.offset;
          if (siblingStart !== undefined) {
            contentEnd = siblingStart;
            break;
          }
        }
      }

      const rawContent = markdown.slice(contentStart, contentEnd).trim();
      sectionContents.set(entry.text, rawContent);
    }

    // Build raw object to validate
    const rawObject: {
      why?: string;
      how?: string;
      todos?: string;
      extra: { name: string; content: string }[];
    } = { extra: [] };

    for (const [headingText, content] of sectionContents.entries()) {
      if (headingText === 'Why') {
        rawObject.why = content;
      } else if (headingText === 'How') {
        rawObject.how = content;
      } else if (headingText === 'To-Dos') {
        rawObject.todos = content;
      } else {
        rawObject.extra.push({ name: headingText, content });
      }
    }

    // Validate with Zod
    const result = ContextBlueprintSchema.safeParse(rawObject);

    if (!result.success) {
      // Build found / missing lists from Zod errors
      const foundSections: string[] = [];
      const missingOrInvalid: string[] = [];

      // Sections that are present in the document (even if invalid)
      for (const name of REQUIRED_SECTIONS) {
        const key = REQUIRED_SECTION_KEYS[name];
        if (rawObject[key] !== undefined) {
          foundSections.push(`## ${name}`);
        }
      }

      // Map Zod errors to readable messages
      for (const issue of result.error.issues) {
        const path = issue.path[0] as string | undefined;
        if (path === 'why' || path === 'how' || path === 'todos') {
          const sectionName = (path === 'why' ? 'Why' : path === 'how' ? 'How' : 'To-Dos') as RequiredSection;
          missingOrInvalid.push(`## ${sectionName}: ${issue.message}`);
        } else if (issue.code === 'invalid_type' || !path) {
          // Missing required key
          const missingKeys = result.error.issues
            .filter((i) => i.code === 'invalid_type')
            .map((i) => `## ${String(i.path[0])}`);
          missingOrInvalid.push(...missingKeys);
        }
      }

      // Deduplicate and add fully missing sections
      for (const name of REQUIRED_SECTIONS) {
        const key = REQUIRED_SECTION_KEYS[name];
        if (rawObject[key] === undefined && !missingOrInvalid.some((m) => m.startsWith(`## ${name}`))) {
          missingOrInvalid.push(`## ${name}: section not found`);
        }
      }

      const uniqueMissing = [...new Set(missingOrInvalid)];
      throw new UnderspecifiedContextError(foundSections, uniqueMissing);
    }

    return result.data;
  }
}
