import ts from 'typescript';
import type { SymbolInfo } from './types.js';

/**
 * Detect TypeScript ScriptKind from file extension.
 * Per research pitfall 3: ScriptKind mismatch causes silent parse failures for TSX and JSX.
 */
function detectScriptKind(filePath: string): ts.ScriptKind {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (lower.endsWith('.ts')) return ts.ScriptKind.TS;
  if (lower.endsWith('.jsx')) return ts.ScriptKind.JSX;
  // .js, .mjs, .cjs
  return ts.ScriptKind.JS;
}

/**
 * Check whether a node has an export modifier.
 */
function hasExportModifier(node: ts.Node): boolean {
  const modifiers = ts.getModifiers(node as ts.HasModifiers);
  if (!modifiers) return false;
  return modifiers.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
}

/**
 * Check whether a node has a default modifier.
 */
function hasDefaultModifier(node: ts.Node): boolean {
  const modifiers = ts.getModifiers(node as ts.HasModifiers);
  if (!modifiers) return false;
  return modifiers.some(m => m.kind === ts.SyntaxKind.DefaultKeyword);
}

/**
 * Extract exported symbols from TypeScript/JavaScript source using ts.createSourceFile (AST-only).
 * Does NOT use ts.createProgram or dependency-cruiser.
 */
export function extractExports(filePath: string, source: string): SymbolInfo[] {
  const scriptKind = detectScriptKind(filePath);
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    scriptKind
  );

  const symbols: SymbolInfo[] = [];

  for (const node of sourceFile.statements) {
    if (!hasExportModifier(node)) {
      // Handle: export default [expression/declaration]
      if (
        ts.isExportAssignment(node) ||
        (ts.isFunctionDeclaration(node) && hasDefaultModifier(node)) ||
        (ts.isClassDeclaration(node) && hasDefaultModifier(node))
      ) {
        // export default without a name
        if (ts.isFunctionDeclaration(node)) {
          symbols.push({ name: node.name ? node.name.text : 'default', kind: 'function' });
        } else if (ts.isClassDeclaration(node)) {
          symbols.push({ name: node.name ? node.name.text : 'default', kind: 'class' });
        } else {
          symbols.push({ name: 'default', kind: 'const' });
        }
      }
      continue;
    }

    if (ts.isFunctionDeclaration(node) && node.name) {
      symbols.push({ name: node.name.text, kind: 'function' });
    } else if (ts.isClassDeclaration(node) && node.name) {
      symbols.push({ name: node.name.text, kind: 'class' });
    } else if (ts.isInterfaceDeclaration(node)) {
      symbols.push({ name: node.name.text, kind: 'interface' });
    } else if (ts.isTypeAliasDeclaration(node)) {
      symbols.push({ name: node.name.text, kind: 'type' });
    } else if (ts.isEnumDeclaration(node)) {
      symbols.push({ name: node.name.text, kind: 'enum' });
    } else if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          symbols.push({ name: decl.name.text, kind: 'const' });
        }
      }
    } else if (ts.isFunctionDeclaration(node) && hasDefaultModifier(node)) {
      // export default function
      symbols.push({ name: node.name ? node.name.text : 'default', kind: 'function' });
    } else if (ts.isClassDeclaration(node) && hasDefaultModifier(node)) {
      // export default class
      symbols.push({ name: node.name ? node.name.text : 'default', kind: 'class' });
    }
  }

  return symbols;
}

/**
 * Extract method call expressions of the form object.method(args) from source.
 */
export interface CallExpressionInfo {
  object: string;
  method: string;
  args: string[];
  file: string;
  line: number;
}

export function extractCallExpressions(filePath: string, source: string): CallExpressionInfo[] {
  if (!source.trim()) return [];

  const scriptKind = detectScriptKind(filePath);
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );

  const results: CallExpressionInfo[] = [];

  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const propAccess = node.expression;
      const method = propAccess.name.text;
      const object = ts.isIdentifier(propAccess.expression)
        ? propAccess.expression.text
        : propAccess.expression.getText(sourceFile);

      const args: string[] = [];
      for (const arg of node.arguments) {
        if (ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)) {
          args.push('<function>');
        } else {
          args.push(arg.getText(sourceFile));
        }
      }

      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
      results.push({ object, method, args, file: filePath, line });
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return results;
}

/**
 * SymbolExtractor class wrapping extractExports for consistent interface.
 */
export class SymbolExtractor {
  extract(filePath: string, source: string): SymbolInfo[] {
    return extractExports(filePath, source);
  }
}
