import { describe, it, expect } from 'vitest';
import { StrictValidator } from './StrictValidator.js';
import type { PlanNodeSchema } from './schema.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeNode(overrides: Partial<PlanNodeSchema> = {}): PlanNodeSchema {
  return {
    id: 'node-01',
    title: 'Add user authentication endpoint',
    node_type: 'implementation',
    command: 'npm test',
    depends_on: [],
    ...overrides,
  };
}

const validator = new StrictValidator();

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('StrictValidator', () => {
  it('passes a valid abstract that meets all rules', () => {
    const node = makeNode({
      abstract:
        'No auth layer exists on POST /login -> Introduce JWT middleware with bcrypt password comparison and 401 guard.',
    });
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('fails Substance Floor when abstract is shorter than 60 chars', () => {
    const node = makeNode({ abstract: 'Too short abstract text.' }); // < 60
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.includes('Substance floor not met'))).toBe(true);
  });

  it('fails Substance Ceiling when abstract exceeds 300 chars', () => {
    const longAbstract = 'A'.repeat(301);
    const node = makeNode({ abstract: longAbstract });
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.includes('Substance ceiling exceeded'))).toBe(true);
  });

  it('fails Noise Filter when abstract starts with "This task involves"', () => {
    const node = makeNode({
      abstract:
        'This task involves setting up JWT authentication with bcrypt password validation and token rotation strategy.',
    });
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.includes('Noise filter failed'))).toBe(true);
  });

  it('fails Noise Filter when abstract starts with "The purpose of this node is"', () => {
    const node = makeNode({
      abstract:
        'The purpose of this node is to introduce JWT middleware with bcrypt password comparison and 401 response guard on login.',
    });
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.includes('Noise filter failed'))).toBe(true);
  });

  it('fails Noise Filter when abstract starts with "In this step, we will"', () => {
    const node = makeNode({
      abstract:
        'In this step, we will configure JWT authentication middleware with bcrypt password checking and session token rotation.',
    });
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.includes('Noise filter failed'))).toBe(true);
  });

  it('fails Noise Filter when abstract starts with "I will now"', () => {
    const node = makeNode({
      abstract:
        'I will now implement JWT authentication middleware with bcrypt hashing and refresh token rotation for secure login.',
    });
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.includes('Noise filter failed'))).toBe(true);
  });

  it('fails Fuzzy Barrier when abstract is nearly identical to the title', () => {
    // Title is long enough that an abstract differing by only one char will
    // exceed the 70% similarity threshold.
    const longTitle = 'Implement JWT-based authentication with bcrypt password hashing and refresh tokens';
    // Abstract is identical except for a trailing period (1 edit on 83-char string -> ~99% similar)
    const node = makeNode({
      title: longTitle,
      abstract: longTitle + '.', // trivially different — 99% similar
    });
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(false);
    expect(result.errors.some((e) => e.includes('Fuzzy barrier failed'))).toBe(true);
  });

  it('fails with "Missing abstract" when abstract is undefined', () => {
    const node = makeNode({ abstract: undefined });
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(false);
    expect(result.errors).toEqual(['Missing abstract']);
  });

  it('fails with "Missing abstract" when abstract is empty string', () => {
    const node = makeNode({ abstract: '' });
    const [result] = validator.validate([node]);
    expect(result.passed).toBe(false);
    expect(result.errors).toEqual(['Missing abstract']);
  });

  it('returns correct nodeId in the result', () => {
    const node = makeNode({ id: 'node-42', abstract: undefined });
    const [result] = validator.validate([node]);
    expect(result.nodeId).toBe('node-42');
  });

  it('validates multiple nodes independently', () => {
    const nodes = [
      makeNode({
        id: 'node-01',
        abstract:
          'No auth layer exists on POST /login -> Introduce JWT middleware with bcrypt password comparison and 401 guard.',
      }),
      makeNode({ id: 'node-02', abstract: undefined }),
    ];
    const results = validator.validate(nodes);
    expect(results[0].passed).toBe(true);
    expect(results[1].passed).toBe(false);
    expect(results[1].errors).toEqual(['Missing abstract']);
  });
});
