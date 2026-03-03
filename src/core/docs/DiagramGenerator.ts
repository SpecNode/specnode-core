import type { RepomapEntry } from '../mapper/types.js';
import * as path from 'node:path';

export class DiagramGenerator {
  // NOTE: Paths like "foo-bar.ts" and "foo_bar.ts" collide after sanitization. Extremely unlikely in practice. [H:LS-3]
  private sanitizeNodeId(relativePath: string): string {
    return relativePath.replace(/[^a-zA-Z0-9_]/g, '_');
  }

  private getModuleName(relativePath: string): string {
    return path.basename(relativePath, path.extname(relativePath));
  }

  private getDirectoryGroup(relativePath: string): string {
    return path.dirname(relativePath).replace(/\\/g, '/');
  }

  private getTopLevelGroup(relativePath: string): string {
    const parts = relativePath.replace(/\\/g, '/').split('/');
    return parts.slice(0, 2).join('/');
  }

  generateDependencyGraph(entries: RepomapEntry[], projectRoot: string): string {
    const dirGroups = new Map<string, RepomapEntry[]>();
    const pathLookup = new Map<string, RepomapEntry>();

    for (const entry of entries) {
      pathLookup.set(entry.path, entry);
      const dir = this.getDirectoryGroup(entry.relativePath);
      if (!dirGroups.has(dir)) dirGroups.set(dir, []);
      dirGroups.get(dir)!.push(entry);
    }

    if (entries.length <= 20) {
      return this.buildSingleDiagram(entries, dirGroups, pathLookup);
    }

    // Split by top-level group
    const topLevelGroups = new Map<string, RepomapEntry[]>();
    for (const entry of entries) {
      const tlg = this.getTopLevelGroup(entry.relativePath);
      if (!topLevelGroups.has(tlg)) topLevelGroups.set(tlg, []);
      topLevelGroups.get(tlg)!.push(entry);
    }

    const diagrams: string[] = [];
    const sortedGroups = [...topLevelGroups.keys()].sort();
    for (const groupName of sortedGroups) {
      const groupEntries = topLevelGroups.get(groupName)!;
      const groupDirGroups = new Map<string, RepomapEntry[]>();
      for (const entry of groupEntries) {
        const dir = this.getDirectoryGroup(entry.relativePath);
        if (!groupDirGroups.has(dir)) groupDirGroups.set(dir, []);
        groupDirGroups.get(dir)!.push(entry);
      }
      const scopeSet = new Set(groupEntries.map(e => e.path));
      diagrams.push(`#### ${groupName}\n\n` + this.buildDiagramForScope(groupEntries, groupDirGroups, pathLookup, scopeSet));
    }

    return diagrams.join('\n\n');
  }

  private buildSingleDiagram(
    entries: RepomapEntry[],
    dirGroups: Map<string, RepomapEntry[]>,
    pathLookup: Map<string, RepomapEntry>
  ): string {
    const scopeSet = new Set(entries.map(e => e.path));
    return this.buildDiagramForScope(entries, dirGroups, pathLookup, scopeSet);
  }

  private buildDiagramForScope(
    scopeEntries: RepomapEntry[],
    dirGroups: Map<string, RepomapEntry[]>,
    pathLookup: Map<string, RepomapEntry>,
    scopeSet: Set<string>
  ): string {
    const lines: string[] = ['graph TB'];

    const sortedDirs = [...dirGroups.keys()].sort();
    for (const dir of sortedDirs) {
      const entriesInDir = dirGroups.get(dir)!.filter(e => scopeSet.has(e.path));
      if (entriesInDir.length === 0) continue;
      const sanitizedDir = this.sanitizeNodeId(dir);
      lines.push(`  subgraph ${sanitizedDir}["${dir}"]`);
      for (const entry of entriesInDir) {
        const nodeId = this.sanitizeNodeId(entry.relativePath);
        const moduleName = this.getModuleName(entry.relativePath);
        lines.push(`    ${nodeId}["${moduleName}"]`);
      }
      lines.push('  end');
    }

    for (const entry of scopeEntries) {
      const sourceId = this.sanitizeNodeId(entry.relativePath);
      for (const imp of entry.imports) {
        const target = pathLookup.get(imp);
        if (target && scopeSet.has(target.path)) {
          const targetId = this.sanitizeNodeId(target.relativePath);
          lines.push(`  ${sourceId} --> ${targetId}`);
        }
      }
    }

    return '```mermaid\n' + lines.join('\n') + '\n```';
  }

  generateSequenceDiagram(entries: RepomapEntry[], projectRoot: string): string {
    const pathLookup = new Map<string, RepomapEntry>();
    for (const entry of entries) {
      pathLookup.set(entry.path, entry);
    }

    // Compute in-degree and out-degree
    const inDegree = new Map<string, number>();
    const outDegree = new Map<string, number>();
    for (const entry of entries) {
      inDegree.set(entry.path, 0);
      outDegree.set(entry.path, 0);
    }
    for (const entry of entries) {
      let out = 0;
      for (const imp of entry.imports) {
        if (pathLookup.has(imp)) {
          out++;
          inDegree.set(imp, (inDegree.get(imp) || 0) + 1);
        }
      }
      outDegree.set(entry.path, out);
    }

    // Find chain start candidates: outDegree > 0, inDegree <= 1
    const candidates = entries.filter(e =>
      (outDegree.get(e.path) || 0) > 0 && (inDegree.get(e.path) || 0) <= 1
    );

    // Trace chains
    const chains: RepomapEntry[][] = [];
    for (const candidate of candidates) {
      const chain = this.traceImportChain(candidate, pathLookup, new Set());
      if (chain.length >= 3) {
        chains.push(chain);
      }
    }

    if (chains.length === 0) return '';

    // Sort by length descending, take top 2
    chains.sort((a, b) => b.length - a.length);
    const selected = chains.slice(0, 2);

    const diagrams: string[] = [];
    for (const chain of selected) {
      const lines: string[] = ['sequenceDiagram'];
      for (const entry of chain) {
        lines.push(`  participant ${this.getModuleName(entry.relativePath)}`);
      }
      for (let i = 0; i < chain.length - 1; i++) {
        const source = this.getModuleName(chain[i].relativePath);
        const target = this.getModuleName(chain[i + 1].relativePath);
        const label = this.getCallLabel(chain[i + 1]);
        lines.push(`  ${source}->>${target}: ${label}`);
      }
      diagrams.push('```mermaid\n' + lines.join('\n') + '\n```');
    }

    return diagrams.join('\n\n');
  }

  private traceImportChain(
    entry: RepomapEntry,
    lookup: Map<string, RepomapEntry>,
    visited: Set<string>
  ): RepomapEntry[] {
    if (visited.has(entry.path)) return [entry];
    visited.add(entry.path);
    const chain = [entry];
    for (const imp of entry.imports) {
      const target = lookup.get(imp);
      if (target && !visited.has(target.path)) {
        const rest = this.traceImportChain(target, lookup, visited);
        if (rest.length > 0) {
          chain.push(...rest);
          break; // follow longest single chain, don't fan out
        }
      }
    }
    return chain;
  }

  private getCallLabel(entry: RepomapEntry): string {
    // Use first concrete symbol (function/class/const — skip type aliases and interfaces) [H:LP-5]
    const concrete = entry.symbols.find(s =>
      s.kind === 'function' || s.kind === 'class' || s.kind === 'const'
    );
    if (concrete) {
      return concrete.kind === 'function'
        ? `calls ${concrete.name}()`
        : `uses ${concrete.name}`;
    }
    return 'imports';
  }

  generateAllDiagrams(entries: RepomapEntry[], projectRoot: string): string {
    const parts: string[] = [];
    const depGraph = this.generateDependencyGraph(entries, projectRoot);
    if (depGraph) {
      parts.push('### Dependency Overview\n\n' + depGraph);
    }
    const seqDiagram = this.generateSequenceDiagram(entries, projectRoot);
    if (seqDiagram) {
      parts.push('### Key Workflows\n\n' + seqDiagram);
    }
    return parts.join('\n\n');
  }
}
