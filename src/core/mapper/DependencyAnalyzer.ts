import ts from 'typescript';
import path from 'node:path';
import fs from 'node:fs';

/**
 * Candidate extensions to try when resolving an import path without an extension.
 */
const RESOLVE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.js'];

/**
 * Try to resolve a bare path (no extension) to an actual file on disk.
 * Returns the resolved absolute path if found, otherwise the original path.
 */
function resolveExtension(basePath: string): string {
  // If it already has a recognized extension and exists, return as-is.
  if (fs.existsSync(basePath)) return basePath;

  for (const ext of RESOLVE_EXTENSIONS) {
    const candidate = basePath + ext;
    if (fs.existsSync(candidate)) return candidate;
  }

  // Return basePath even if not found — callers can filter non-existent paths.
  return basePath;
}

/**
 * Extract resolved absolute import paths from a source file.
 * Only includes relative imports (starting with '.' or '..').
 * Bare specifiers (node_modules) are ignored.
 */
export function extractImports(filePath: string, source: string): string[] {
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true
  );

  const imports: string[] = [];
  const dir = path.dirname(filePath);

  for (const node of sourceFile.statements) {
    if (!ts.isImportDeclaration(node)) continue;

    const specifier = node.moduleSpecifier;
    if (!ts.isStringLiteral(specifier)) continue;

    const spec = specifier.text;
    // Only process relative imports; skip bare specifiers (node_modules)
    if (!spec.startsWith('.')) continue;

    const resolved = path.resolve(dir, spec);
    const actualPath = resolveExtension(resolved);
    imports.push(actualPath);
  }

  return imports;
}

export interface ConnectivityInfo {
  imports: string[];
  inDegree: number;
  outDegree: number;
  connectivityScore: number;
}

/**
 * DependencyAnalyzer builds an in-memory connectivity map across a set of files.
 * Uses ts.createSourceFile for import parsing (no dependency-cruiser).
 */
export class DependencyAnalyzer {
  private allFilePaths: Set<string>;
  private result: Map<string, ConnectivityInfo> = new Map();

  constructor(allFilePaths: string[]) {
    this.allFilePaths = new Set(allFilePaths);
  }

  /**
   * Analyze all provided files and compute in-degree, out-degree, and connectivity scores.
   * Returns a Map keyed by absolute file path.
   */
  analyze(
    files: Array<{ path: string; source: string }>
  ): Map<string, ConnectivityInfo> {
    // First pass: extract all imports (outDegree)
    const importMap = new Map<string, string[]>();
    for (const file of files) {
      // Normalize resolved paths to forward slashes so they match globby-produced allFilePaths on Windows
      const imports = extractImports(file.path, file.source).map(p => p.replace(/\\/g, '/'));
      // Only track imports that point to files within the scanned set
      const internalImports = imports.filter(imp => this.allFilePaths.has(imp));
      importMap.set(file.path, internalImports);
    }

    // Second pass: compute inDegree (how many files import this file)
    const inDegreeMap = new Map<string, number>();
    for (const filePath of this.allFilePaths) {
      inDegreeMap.set(filePath, 0);
    }
    for (const [, imports] of importMap) {
      for (const imp of imports) {
        inDegreeMap.set(imp, (inDegreeMap.get(imp) ?? 0) + 1);
      }
    }

    // Build result map
    this.result = new Map();
    for (const filePath of this.allFilePaths) {
      const imports = importMap.get(filePath) ?? [];
      const outDegree = imports.length;
      const inDegree = inDegreeMap.get(filePath) ?? 0;
      this.result.set(filePath, {
        imports,
        inDegree,
        outDegree,
        connectivityScore: inDegree + outDegree,
      });
    }

    return this.result;
  }

  /**
   * Get the connectivity score for a specific file path.
   * Returns 0 if path is not in the analyzed set.
   */
  getConnectivityScore(filePath: string): number {
    return this.result.get(filePath)?.connectivityScore ?? 0;
  }
}
