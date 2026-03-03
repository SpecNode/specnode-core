import { Project } from 'ts-morph';
import { existsSync, writeFileSync } from 'node:fs';
import { join, dirname, basename, extname } from 'node:path';

/**
 * TestGenerator uses the ts-morph TypeScript compiler API to parse a source
 * file's exported declarations and generate a skeleton `*.test.ts` file next
 * to the source. Each exported name gets a failing `it` block so that the LLM
 * debugger (or a human) sees exactly which signatures must be covered before
 * validation can pass.
 *
 * Idempotent: if a test file already exists for the source file, it is NOT
 * overwritten. This prevents destroying hand-written tests.
 */
export class TestGenerator {
  /**
   * Parses the exported declarations from `sourceFilePath` using ts-morph.
   * If the file has exports and no corresponding `[filename].test.ts` exists
   * in the same directory, a skeleton test file is generated.
   *
   * @param sourceFilePath  Absolute path to the `.ts` source file.
   * @returns               The path of the generated test file, or `null` if
   *                        no file was written (no exports, or test already exists).
   */
  generateTestSkeleton(sourceFilePath: string): string | null {
    const project = new Project({ skipAddingFilesFromTsConfig: true });
    const sourceFile = project.addSourceFileAtPath(sourceFilePath);

    // Extract all exported declaration names
    const exportedDeclarations = sourceFile.getExportedDeclarations();
    const exportNames: string[] = [];
    for (const [name] of exportedDeclarations) {
      exportNames.push(name);
    }

    if (exportNames.length === 0) {
      // Nothing to test — skip generation
      return null;
    }

    // Derive the test file path: same directory, same base name, .test.ts extension
    const dir = dirname(sourceFilePath);
    const base = basename(sourceFilePath, extname(sourceFilePath));
    const testFilePath = join(dir, `${base}.test.ts`);

    if (existsSync(testFilePath)) {
      // Do NOT overwrite existing test files
      return null;
    }

    // Build a relative import path from the test file back to the source.
    // Since both files share the same directory, the import is always `./<base>`.
    const importPath = `./${base}.js`;

    const lines: string[] = [
      `import { describe, it, expect } from 'vitest';`,
      `import { ${exportNames.join(', ')} } from '${importPath}';`,
      ``,
    ];

    for (const name of exportNames) {
      lines.push(`describe('${name}', () => {`);
      lines.push(`  it('should be implemented', () => {`);
      lines.push(`    // TODO: replace this failing placeholder with a real assertion`);
      lines.push(`    void ${name};`);
      lines.push(`    expect(true).toBe(false);`);
      lines.push(`  });`);
      lines.push(`});`);
      lines.push(``);
    }

    writeFileSync(testFilePath, lines.join('\n'), 'utf8');
    return testFilePath;
  }
}
