import { describe, it, expect } from 'vitest';
import { extractExports, SymbolExtractor } from './SymbolExtractor.js';

// ---------------------------------------------------------------------------
// extractExports
// ---------------------------------------------------------------------------

describe('extractExports', () => {
  it('extracts an exported function', () => {
    const src = 'export function greet(name: string) { return name; }';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'greet', kind: 'function' });
  });

  it('extracts an exported class', () => {
    const src = 'export class MyService {}';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'MyService', kind: 'class' });
  });

  it('extracts an exported interface', () => {
    const src = 'export interface Config { port: number; }';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'Config', kind: 'interface' });
  });

  it('extracts an exported type alias', () => {
    const src = 'export type ID = string;';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'ID', kind: 'type' });
  });

  it('extracts an exported enum', () => {
    const src = 'export enum Status { Active, Inactive }';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'Status', kind: 'enum' });
  });

  it('extracts an exported const', () => {
    const src = 'export const MAX_RETRIES = 3;';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'MAX_RETRIES', kind: 'const' });
  });

  it('extracts export default function with name', () => {
    const src = 'export default function setup() {}';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'setup', kind: 'function' });
  });

  it('extracts export default function without name', () => {
    const src = 'export default function() {}';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'default', kind: 'function' });
  });

  it('extracts export default class', () => {
    const src = 'export default class App {}';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'App', kind: 'class' });
  });

  it('extracts export default expression', () => {
    const src = 'export default { key: "value" };';
    const symbols = extractExports('test.ts', src);
    expect(symbols).toContainEqual({ name: 'default', kind: 'const' });
  });

  it('ignores non-exported declarations', () => {
    const src = `
      function internal() {}
      const secret = 42;
      export function publicFn() {}
    `;
    const symbols = extractExports('test.ts', src);
    expect(symbols).toHaveLength(1);
    expect(symbols[0].name).toBe('publicFn');
  });

  it('handles TSX ScriptKind', () => {
    const src = `
      export function Component() { return <div>Hello</div>; }
    `;
    const symbols = extractExports('component.tsx', src);
    expect(symbols).toContainEqual({ name: 'Component', kind: 'function' });
  });

  it('handles JSX ScriptKind', () => {
    const src = `
      export function Widget() { return <span>Hi</span>; }
    `;
    const symbols = extractExports('widget.jsx', src);
    expect(symbols).toContainEqual({ name: 'Widget', kind: 'function' });
  });
});

// ---------------------------------------------------------------------------
// SymbolExtractor class
// ---------------------------------------------------------------------------

describe('SymbolExtractor', () => {
  it('extract() delegates to extractExports', () => {
    const extractor = new SymbolExtractor();
    const src = 'export function hello() {}';
    expect(extractor.extract('test.ts', src)).toEqual(extractExports('test.ts', src));
  });
});
