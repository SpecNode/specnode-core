import * as path from 'node:path';
import { ContentHasher } from '../mapper/ContentHasher.js';
import type { StateManager } from '../StateManager.js';
import type { RepomapEntry } from '../mapper/types.js';

export interface ModuleDrift {
  modulePath: string;
  category: 'new' | 'modified' | 'deleted';
  details: string;
}

export interface DriftResult {
  hasDrift: boolean;
  modules: ModuleDrift[];
  summary: string;
}

export class DriftDetector {
  private stateManager: StateManager;
  private projectRoot: string;
  private hasher: ContentHasher;

  constructor(stateManager: StateManager, projectRoot: string) {
    this.stateManager = stateManager;
    this.projectRoot = projectRoot;
    this.hasher = new ContentHasher();
  }

  computeCompositeHash(entry: RepomapEntry): string {
    const normalizedImports = entry.imports
      .map(imp => path.relative(this.projectRoot, imp))
      .sort();
    return this.hasher.hashSync(
      entry.hash +
      JSON.stringify(entry.symbols.map(s => s.name + ':' + s.kind).sort()) +
      JSON.stringify(normalizedImports)
    );
  }

  detect(entries: RepomapEntry[]): DriftResult {
    const storedHashes = this.stateManager.getAllDocHashes();
    const storedMap = new Map<string, string>();
    for (const row of storedHashes) {
      storedMap.set(row.module_path, row.composite_hash);
    }

    const modules: ModuleDrift[] = [];
    const seenPaths = new Set<string>();

    for (const entry of entries) {
      seenPaths.add(entry.relativePath);
      const compositeHash = this.computeCompositeHash(entry);
      const stored = storedMap.get(entry.relativePath);

      if (!stored) {
        modules.push({
          modulePath: entry.relativePath,
          category: 'new',
          details: 'new module not yet documented',
        });
      } else if (stored !== compositeHash) {
        modules.push({
          modulePath: entry.relativePath,
          category: 'modified',
          details: 'content or exports changed since last generation',
        });
      }
    }

    for (const storedPath of storedMap.keys()) {
      if (!seenPaths.has(storedPath)) {
        modules.push({
          modulePath: storedPath,
          category: 'deleted',
          details: 'module removed from codebase',
        });
      }
    }

    const newCount = modules.filter(m => m.category === 'new').length;
    const modifiedCount = modules.filter(m => m.category === 'modified').length;
    const deletedCount = modules.filter(m => m.category === 'deleted').length;
    const summary = modules.length === 0
      ? 'No documentation drift detected.'
      : `${modules.length} module(s) with drift: ${newCount} new, ${modifiedCount} modified, ${deletedCount} deleted`;

    return { hasDrift: modules.length > 0, modules, summary };
  }

  recordGeneration(entries: RepomapEntry[]): void {
    for (const entry of entries) {
      const compositeHash = this.computeCompositeHash(entry);
      this.stateManager.saveDocHash(
        entry.relativePath,
        entry.hash,
        JSON.stringify(entry.symbols),
        JSON.stringify(entry.imports),
        compositeHash
      );
    }
  }

  clearDeletedModules(entries: RepomapEntry[]): void {
    const entryPaths = new Set(entries.map(e => e.relativePath));
    const storedHashes = this.stateManager.getAllDocHashes();
    for (const stored of storedHashes) {
      if (!entryPaths.has(stored.module_path)) {
        this.stateManager.deleteDocHash(stored.module_path);
      }
    }
  }
}
