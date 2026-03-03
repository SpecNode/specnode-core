import { describe, it, expect, beforeEach } from 'vitest';
import * as path from 'node:path';
import { DiagramGenerator } from './DiagramGenerator.js';
import type { RepomapEntry, SymbolInfo } from '../mapper/types.js';

const mockEntry = (relPath: string, imports: string[] = [], symbols: SymbolInfo[] = []): RepomapEntry => ({
  path: path.resolve('/project', relPath),
  relativePath: relPath,
  hash: 'abc123',
  tokens: 100,
  symbols: symbols.length > 0 ? symbols : [{ name: path.basename(relPath, '.ts'), kind: 'class' as const }],
  depthLevel: 'symbol' as const,
  imports: imports.map(i => path.resolve('/project', i)),
  connectivityScore: 1,
  updatedAt: Date.now(),
});

describe('DiagramGenerator', () => {
  let generator: DiagramGenerator;

  beforeEach(() => {
    generator = new DiagramGenerator();
  });

  it('generateDependencyGraph produces valid graph TB syntax', () => {
    const a = mockEntry('src/core/A.ts', ['src/core/B.ts']);
    const b = mockEntry('src/core/B.ts');
    const c = mockEntry('src/cli/C.ts', ['src/core/A.ts']);
    const result = generator.generateDependencyGraph([a, b, c], '/project');
    expect(result).toContain('graph TB');
    expect(result).toContain('subgraph');
    expect(result).toContain('```mermaid');
    expect(result).toContain('-->');
  });

  it('sanitizes node IDs to be Mermaid-safe', () => {
    const entry = mockEntry('src/core/mapper/MapperEngine.ts');
    const result = generator.generateDependencyGraph([entry], '/project');
    expect(result).toContain('src_core_mapper_MapperEngine_ts');
  });

  it('uses module names as labels, not file paths', () => {
    const entry = mockEntry('src/core/Foo.ts');
    const result = generator.generateDependencyGraph([entry], '/project');
    expect(result).toContain('["Foo"]');
  });

  it('generateSequenceDiagram produces sequenceDiagram for import chains', () => {
    const entryMod = mockEntry('src/Entry.ts', ['src/Router.ts'], [{ name: 'main', kind: 'function' }]);
    const routerMod = mockEntry('src/Router.ts', ['src/Handler.ts'], [{ name: 'Router', kind: 'class' }]);
    const handlerMod = mockEntry('src/Handler.ts', ['src/Store.ts'], [{ name: 'handleRequest', kind: 'function' }]);
    const storeMod = mockEntry('src/Store.ts', [], [{ name: 'Store', kind: 'class' }]);
    const result = generator.generateSequenceDiagram([entryMod, routerMod, handlerMod, storeMod], '/project');
    expect(result).toContain('sequenceDiagram');
    expect(result).toContain('participant Entry');
    expect(result).toContain('participant Router');
    expect(result).toContain('participant Handler');
    expect(result).toContain('participant Store');
  });

  it('generateSequenceDiagram returns empty when no chains of length >= 3', () => {
    const a = mockEntry('src/A.ts');
    const b = mockEntry('src/B.ts');
    const result = generator.generateSequenceDiagram([a, b], '/project');
    expect(result).toBe('');
  });

  it('generateAllDiagrams combines dependency graph and sequence diagrams', () => {
    const entryMod = mockEntry('src/Entry.ts', ['src/Router.ts'], [{ name: 'main', kind: 'function' }]);
    const routerMod = mockEntry('src/Router.ts', ['src/Handler.ts'], [{ name: 'Router', kind: 'class' }]);
    const handlerMod = mockEntry('src/Handler.ts', ['src/Store.ts'], [{ name: 'handleRequest', kind: 'function' }]);
    const storeMod = mockEntry('src/Store.ts', [], [{ name: 'Store', kind: 'class' }]);
    const result = generator.generateAllDiagrams([entryMod, routerMod, handlerMod, storeMod], '/project');
    expect(result).toContain('graph TB');
    expect(result).toContain('sequenceDiagram');
    expect(result).toContain('### Dependency Overview');
    expect(result).toContain('### Key Workflows');
  });

  it('splits dependency graph at 20+ nodes', () => {
    const entries: RepomapEntry[] = [];
    for (let i = 0; i < 10; i++) entries.push(mockEntry(`src/cli/cmd${i}.ts`));
    for (let i = 0; i < 10; i++) entries.push(mockEntry(`src/core/core${i}.ts`));
    for (let i = 0; i < 5; i++) entries.push(mockEntry(`src/util/util${i}.ts`));
    const result = generator.generateDependencyGraph(entries, '/project');
    const graphCount = (result.match(/graph TB/g) || []).length;
    expect(graphCount).toBeGreaterThan(1);
  });

  it('handles entries with no imports gracefully', () => {
    const a = mockEntry('src/A.ts');
    const b = mockEntry('src/B.ts');
    const c = mockEntry('src/C.ts');
    const result = generator.generateDependencyGraph([a, b, c], '/project');
    expect(result).toContain('graph TB');
    expect(result).not.toContain('-->');
  });

  it('getCallLabel uses first concrete symbol, skips types and interfaces', () => {
    const entry1 = mockEntry('src/Start.ts', ['src/Target.ts'], [{ name: 'main', kind: 'function' }]);
    const entry2 = mockEntry('src/Target.ts', ['src/Deep.ts'], [
      { name: 'FooType', kind: 'type' },
      { name: 'IBar', kind: 'interface' },
      { name: 'doWork', kind: 'function' },
    ]);
    const entry3 = mockEntry('src/Deep.ts', [], [{ name: 'Deep', kind: 'class' }]);
    const result = generator.generateSequenceDiagram([entry1, entry2, entry3], '/project');
    expect(result).toContain('calls doWork()');
    expect(result).not.toContain('FooType');
    expect(result).not.toContain('IBar');
  });
});
