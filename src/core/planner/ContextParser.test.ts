import { describe, it, expect } from 'vitest';
import { ContextParser, UnderspecifiedContextError } from './ContextParser.js';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

/**
 * A valid CONTEXT.md with all required sections (>= 10 words each)
 * plus an extra ## Context section.
 */
const VALID_CONTEXT_MD = `
# Phase 5: User Authentication

## Why
We need to implement user authentication because the current system has no
access control at all, exposing all data publicly. This will secure the
endpoints and enable role-based feature gating across the platform.

## How
Use JWT with RS256 signing. The AuthService will issue tokens on login,
store refresh tokens in the database, and middleware will validate each
request before it reaches protected handlers.

## To-Dos
- [ ] Create AuthService with login, logout, and refresh methods
- [ ] Add JWT middleware to all protected routes in the API
- [ ] Write integration tests for the authentication flow
- [ ] Update API documentation to reflect the new auth requirements

## Context
This project uses Express.js and better-sqlite3 as its primary data store.
All endpoints are prefixed with /api/v1 and follow REST conventions.
`.trim();

/**
 * Build a minimal valid CONTEXT.md with custom section contents.
 */
function buildContext(overrides: {
  why?: string;
  how?: string;
  todos?: string;
}): string {
  const defaults = {
    why: 'The system currently has no access control exposing all user data publicly without restriction.',
    how: 'Implement JWT-based authentication using RS256 signing with a 15-minute access token TTL.',
    todos: '- [ ] Create AuthService\n- [ ] Add middleware\n- [ ] Write integration tests\n- [ ] Update docs',
  };
  const merged = { ...defaults, ...overrides };
  return `## Why\n${merged.why}\n\n## How\n${merged.how}\n\n## To-Dos\n${merged.todos}`;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ContextParser', () => {
  // Test 1: Valid CONTEXT.md parses correctly
  describe('valid CONTEXT.md', () => {
    it('parses why, how, and todos sections correctly', () => {
      const blueprint = ContextParser.parse(VALID_CONTEXT_MD);
      expect(blueprint.why).toContain('access control');
      expect(blueprint.how).toContain('JWT');
      expect(blueprint.todos).toContain('AuthService');
    });

    it('captures extra ## sections into the extra array', () => {
      const blueprint = ContextParser.parse(VALID_CONTEXT_MD);
      expect(blueprint.extra).toHaveLength(1);
      expect(blueprint.extra[0].name).toBe('Context');
      expect(blueprint.extra[0].content).toContain('Express.js');
    });

    it('returns empty extra array when no extra sections exist', () => {
      const md = buildContext({});
      const blueprint = ContextParser.parse(md);
      expect(blueprint.extra).toHaveLength(0);
    });

    it('correctly trims whitespace from section content', () => {
      const blueprint = ContextParser.parse(VALID_CONTEXT_MD);
      expect(blueprint.why).not.toMatch(/^\s/);
      expect(blueprint.why).not.toMatch(/\s$/);
    });
  });

  // Test 2: Missing sections throw UnderspecifiedContextError
  describe('missing sections', () => {
    it('throws UnderspecifiedContextError when ## Why is missing', () => {
      const md = `## How\nImplement JWT-based auth with RS256 signing and middleware validation for every request.\n\n## To-Dos\n- [ ] Create AuthService\n- [ ] Add middleware\n- [ ] Write integration tests for all flows`;
      expect(() => ContextParser.parse(md)).toThrow(UnderspecifiedContextError);
      try {
        ContextParser.parse(md);
      } catch (err) {
        expect(err).toBeInstanceOf(UnderspecifiedContextError);
        const e = err as UnderspecifiedContextError;
        expect(e.missing.some((m) => m.includes('Why'))).toBe(true);
      }
    });

    it('throws UnderspecifiedContextError when ## How is missing', () => {
      const md = `## Why\nThe system currently has no access control exposing all user data publicly.\n\n## To-Dos\n- [ ] Create AuthService\n- [ ] Add middleware\n- [ ] Write tests and docs`;
      expect(() => ContextParser.parse(md)).toThrow(UnderspecifiedContextError);
      try {
        ContextParser.parse(md);
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        expect(e.missing.some((m) => m.includes('How'))).toBe(true);
      }
    });

    it('throws UnderspecifiedContextError when ## To-Dos is missing', () => {
      const md = `## Why\nThe system currently has no access control exposing all user data publicly.\n\n## How\nImplement JWT-based authentication with RS256 signing and proper middleware for each request.`;
      expect(() => ContextParser.parse(md)).toThrow(UnderspecifiedContextError);
      try {
        ContextParser.parse(md);
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        expect(e.missing.some((m) => m.includes('To-Dos'))).toBe(true);
      }
    });

    it('lists all three sections as missing when document is empty', () => {
      expect(() => ContextParser.parse('')).toThrow(UnderspecifiedContextError);
      try {
        ContextParser.parse('');
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        expect(e.missing.some((m) => m.includes('Why'))).toBe(true);
        expect(e.missing.some((m) => m.includes('How'))).toBe(true);
        expect(e.missing.some((m) => m.includes('To-Dos'))).toBe(true);
      }
    });

    it('error message includes "Found sections" and "Missing/Invalid" labels', () => {
      try {
        ContextParser.parse('');
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        expect(e.message).toContain('Found sections');
        expect(e.message).toContain('Missing/Invalid');
      }
    });

    it('error message includes the CONTEXT.md example snippet', () => {
      try {
        ContextParser.parse('');
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        expect(e.message).toContain('## Why');
        expect(e.message).toContain('## How');
        expect(e.message).toContain('## To-Dos');
      }
    });
  });

  // Test 3: Short sections (< 10 words) throw UnderspecifiedContextError
  describe('short sections (< 10 words)', () => {
    it('throws when ## Why has fewer than 10 words', () => {
      const md = buildContext({ why: 'Too short.' }); // 2 words
      expect(() => ContextParser.parse(md)).toThrow(UnderspecifiedContextError);
      try {
        ContextParser.parse(md);
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        expect(e.missing.some((m) => m.includes('Why'))).toBe(true);
        expect(e.missing.some((m) => m.includes('10 words') || m.includes('at least'))).toBe(true);
      }
    });

    it('throws when ## How has fewer than 10 words', () => {
      const md = buildContext({ how: 'Use JWT.' }); // 2 words
      expect(() => ContextParser.parse(md)).toThrow(UnderspecifiedContextError);
      try {
        ContextParser.parse(md);
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        expect(e.missing.some((m) => m.includes('How'))).toBe(true);
      }
    });

    it('throws when ## To-Dos has fewer than 10 words', () => {
      const md = buildContext({ todos: '- [ ] One task only.' }); // 4 words
      expect(() => ContextParser.parse(md)).toThrow(UnderspecifiedContextError);
      try {
        ContextParser.parse(md);
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        expect(e.missing.some((m) => m.includes('To-Dos'))).toBe(true);
      }
    });

    it('does not throw when all sections have exactly 10 words', () => {
      const tenWords = 'one two three four five six seven eight nine ten';
      const md = buildContext({ why: tenWords, how: tenWords, todos: tenWords });
      expect(() => ContextParser.parse(md)).not.toThrow();
    });

    it('lists the valid section in found[] and the short section in missing[]', () => {
      const md = buildContext({ why: 'Too short.' });
      try {
        ContextParser.parse(md);
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        // found should contain How and To-Dos (they are present and valid)
        expect(e.found.some((f) => f.includes('How'))).toBe(true);
        expect(e.found.some((f) => f.includes('To-Dos'))).toBe(true);
      }
    });
  });

  // Test 4: False positives — # Why inside a code block must NOT count as a heading
  describe('false positives in code blocks', () => {
    it('does not treat # Why inside a fenced code block as a heading', () => {
      const md = `
## Why
The system currently lacks access control, exposing all user data publicly without any restriction.

## How
Use JWT with RS256 signing to secure all endpoints and validate tokens in middleware.

## To-Dos
- [ ] Create AuthService
- [ ] Add middleware to all protected routes
- [ ] Write integration tests
- [ ] Update documentation

\`\`\`markdown
# Why this is in a code block
## Why
This should be ignored by the parser entirely.
\`\`\`
`.trim();

      // Should NOT throw — the # Why and ## Why inside the code block are not real headings
      expect(() => ContextParser.parse(md)).not.toThrow();
      const blueprint = ContextParser.parse(md);
      // The extra array should NOT contain a second "Why" entry
      expect(blueprint.extra).toHaveLength(0);
    });

    it('does not treat ## How inside an indented code block as a heading', () => {
      const md = `
## Why
The system currently lacks access control, exposing all user data publicly without restriction.

## How
Use JWT tokens with proper validation middleware for every protected API endpoint request.

## To-Dos
- [ ] Create AuthService
- [ ] Add middleware to routes
- [ ] Write integration tests
- [ ] Update API documentation

    ## How (this is indented — code block in markdown)
    This indented content should be treated as a code block, not a heading.
`.trim();

      expect(() => ContextParser.parse(md)).not.toThrow();
    });
  });

  // Test 5: Duplicate required headings throw an error
  describe('duplicate required headings', () => {
    it('throws UnderspecifiedContextError when ## Why appears twice', () => {
      const md = `
## Why
The system currently lacks proper access control exposing all data without restriction.

## Why
A second why section that duplicates the first one and causes ambiguity.

## How
Implement JWT authentication with proper RS256 signing and middleware validation.

## To-Dos
- [ ] Create AuthService
- [ ] Add middleware
- [ ] Write integration tests
`.trim();

      expect(() => ContextParser.parse(md)).toThrow(UnderspecifiedContextError);
    });

    it('throws UnderspecifiedContextError when ## How appears twice', () => {
      const md = `
## Why
The system currently lacks proper access control exposing all user data publicly.

## How
First how section describing JWT with RS256 signing for authentication.

## How
Second how section that duplicates the first one causing ambiguity.

## To-Dos
- [ ] Create AuthService
- [ ] Add middleware
- [ ] Write integration tests
`.trim();

      expect(() => ContextParser.parse(md)).toThrow(UnderspecifiedContextError);
    });

    it('throws UnderspecifiedContextError when ## To-Dos appears twice', () => {
      const md = `
## Why
The system currently lacks proper access control exposing all user data publicly.

## How
Implement JWT authentication with proper RS256 signing and middleware validation.

## To-Dos
- [ ] Create AuthService

## To-Dos
- [ ] A duplicate to-dos section that causes ambiguity for the parser.
`.trim();

      expect(() => ContextParser.parse(md)).toThrow(UnderspecifiedContextError);
    });

    it('error message mentions "Duplicate" for duplicate headings', () => {
      const md = `
## Why
The system currently lacks access control exposing all user data publicly.

## Why
A second why section duplicating the first and causing ambiguity in parsing.

## How
Implement JWT authentication with RS256 signing and middleware token validation.

## To-Dos
- [ ] Create AuthService
- [ ] Add middleware
- [ ] Write tests
`.trim();

      try {
        ContextParser.parse(md);
      } catch (err) {
        const e = err as UnderspecifiedContextError;
        // The missing array should mention the duplicate
        const allMessages = [...e.found, ...e.missing].join(' ');
        expect(allMessages).toMatch(/[Dd]uplicate/);
      }
    });
  });
});
