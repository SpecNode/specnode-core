import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { TestGenerator } from './TestGenerator.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Write a temporary .ts source file and return its absolute path. */
async function writeTsFile(dir: string, name: string, content: string): Promise<string> {
  const filePath = join(dir, name);
  await writeFile(filePath, content, 'utf8');
  return filePath;
}

// ---------------------------------------------------------------------------
// TestGenerator
// ---------------------------------------------------------------------------

describe('TestGenerator', () => {
  let tmpDir: string;
  let generator: TestGenerator;

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'test-gen-'));
    generator = new TestGenerator();
  });

  afterEach(async () => {
    try {
      await rm(tmpDir, { recursive: true, force: true });
    } catch {
      /* best-effort cleanup on Windows */
    }
  });

  // -------------------------------------------------------------------------
  // Happy path: exported function
  // -------------------------------------------------------------------------

  it('generates a skeleton test file for a source file with an exported function', async () => {
    const src = await writeTsFile(
      tmpDir,
      'add.ts',
      'export function add(a: number, b: number): number { return a + b; }',
    );

    const result = generator.generateTestSkeleton(src);

    const expectedTestPath = join(tmpDir, 'add.test.ts');
    expect(result).toBe(expectedTestPath);
    expect(existsSync(expectedTestPath)).toBe(true);
  });

  it('generated file imports the exported symbol from the source file', async () => {
    const src = await writeTsFile(
      tmpDir,
      'add.ts',
      'export function add(a: number, b: number): number { return a + b; }',
    );

    generator.generateTestSkeleton(src);

    const content = await readFile(join(tmpDir, 'add.test.ts'), 'utf8');
    expect(content).toContain("import { add } from './add.js'");
  });

  it('generated file contains a describe block named after each export', async () => {
    const src = await writeTsFile(
      tmpDir,
      'add.ts',
      'export function add(a: number, b: number): number { return a + b; }',
    );

    generator.generateTestSkeleton(src);

    const content = await readFile(join(tmpDir, 'add.test.ts'), 'utf8');
    expect(content).toContain("describe('add'");
  });

  it('generated file contains a failing it block', async () => {
    const src = await writeTsFile(
      tmpDir,
      'add.ts',
      'export function add(a: number, b: number): number { return a + b; }',
    );

    generator.generateTestSkeleton(src);

    const content = await readFile(join(tmpDir, 'add.test.ts'), 'utf8');
    expect(content).toContain('expect(true).toBe(false)');
  });

  // -------------------------------------------------------------------------
  // Multiple exports
  // -------------------------------------------------------------------------

  it('generates a describe block for every export in a multi-export file', async () => {
    const src = await writeTsFile(
      tmpDir,
      'math.ts',
      [
        'export function add(a: number, b: number): number { return a + b; }',
        'export function subtract(a: number, b: number): number { return a - b; }',
        'export const PI = 3.14159;',
      ].join('\n'),
    );

    generator.generateTestSkeleton(src);

    const content = await readFile(join(tmpDir, 'math.test.ts'), 'utf8');
    expect(content).toContain("describe('add'");
    expect(content).toContain("describe('subtract'");
    expect(content).toContain("describe('PI'");
    expect(content).toContain("import { add, subtract, PI } from './math.js'");
  });

  // -------------------------------------------------------------------------
  // Class export
  // -------------------------------------------------------------------------

  it('handles exported classes', async () => {
    const src = await writeTsFile(
      tmpDir,
      'Greeter.ts',
      'export class Greeter { greet(): string { return "hello"; } }',
    );

    const result = generator.generateTestSkeleton(src);

    expect(result).toBe(join(tmpDir, 'Greeter.test.ts'));
    const content = await readFile(join(tmpDir, 'Greeter.test.ts'), 'utf8');
    expect(content).toContain("describe('Greeter'");
    expect(content).toContain("import { Greeter } from './Greeter.js'");
  });

  // -------------------------------------------------------------------------
  // Idempotent: no overwrite when test file already exists
  // -------------------------------------------------------------------------

  it('returns null and does not overwrite an existing test file', async () => {
    const src = await writeTsFile(
      tmpDir,
      'add.ts',
      'export function add(a: number, b: number): number { return a + b; }',
    );

    const existingTestContent = '// existing hand-written test\n';
    await writeFile(join(tmpDir, 'add.test.ts'), existingTestContent, 'utf8');

    const result = generator.generateTestSkeleton(src);

    expect(result).toBeNull();
    // Verify the existing test file was not modified
    const content = await readFile(join(tmpDir, 'add.test.ts'), 'utf8');
    expect(content).toBe(existingTestContent);
  });

  // -------------------------------------------------------------------------
  // No exports: no file generated
  // -------------------------------------------------------------------------

  it('returns null and generates no file for a source file with no exports', async () => {
    const src = await writeTsFile(
      tmpDir,
      'internal.ts',
      'const secret = 42; function helper() { return secret; }',
    );

    const result = generator.generateTestSkeleton(src);

    expect(result).toBeNull();
    expect(existsSync(join(tmpDir, 'internal.test.ts'))).toBe(false);
  });

  // -------------------------------------------------------------------------
  // Vitest import header
  // -------------------------------------------------------------------------

  it('generated file imports describe, it, and expect from vitest', async () => {
    const src = await writeTsFile(
      tmpDir,
      'thing.ts',
      'export const thing = 1;',
    );

    generator.generateTestSkeleton(src);

    const content = await readFile(join(tmpDir, 'thing.test.ts'), 'utf8');
    expect(content).toContain("import { describe, it, expect } from 'vitest'");
  });
});
