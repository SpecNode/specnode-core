import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { FileScanner } from './FileScanner.js';
import { ContentHasher } from './ContentHasher.js';
import { SymbolExtractor, extractExports } from './SymbolExtractor.js';
import { DependencyAnalyzer } from './DependencyAnalyzer.js';
import { countTokens } from './TokenCounter.js';
import type { RepomapEntry, SymbolInfo } from './types.js';
import type { StateManager } from '../StateManager.js';

interface DepMapEntry {
  imports: string[];
  connectivityScore: number;
}

export class MapperEngine {
  private stateManager: StateManager;
  private projectRoot: string;
  private fileScanner: FileScanner;
  private contentHasher: ContentHasher;
  private symbolExtractor: SymbolExtractor;

  /**
   * In-memory connectivity cache. Recomputed on each sync() and persisted to SQLite.
   */
  private depMap: Map<string, DepMapEntry> = new Map();

  constructor(stateManager: StateManager, projectRoot: string) {
    this.stateManager = stateManager;
    this.projectRoot = projectRoot;
    this.fileScanner = new FileScanner();
    this.contentHasher = new ContentHasher();
    this.symbolExtractor = new SymbolExtractor();
  }

  /**
   * Perform an incremental sync of the repository map.
   *
   * Pass 1: Hash comparison — only re-index files whose content has changed.
   *         Persists with imports=null (dependency edges computed in pass 2).
   *
   * Pass 2: Dependency analysis — run DependencyAnalyzer on ALL files (not just changed),
   *         store result in this.depMap, then re-upsert every file's imports column
   *         inside a single BEGIN/COMMIT transaction.
   *
   * Returns scan stats: { scanned, updated, removed }.
   */
  async sync(): Promise<{ scanned: number; updated: number; removed: number }> {
    try {
      // Step 1: Discover all current TS/JS files
      const currentPaths = await this.fileScanner.scan(this.projectRoot);
      const scanned = currentPaths.length;

      // Step 2: Remove stale entries for deleted files
      const removed = this.stateManager.deleteRepomapEntriesNotIn(currentPaths);

      // Step 3: First pass — hash comparison, extract symbols, persist (imports=null)
      let updated = 0;

      await this.fileScanner.processAll(currentPaths, async (filePath: string) => {
        try {
          const hash = await this.contentHasher.hash(filePath);
          const existing = this.stateManager.getRepomapEntry(filePath);

          if (existing && existing.hash === hash) {
            // No change — skip re-indexing
            return;
          }

          const source = await readFile(filePath, 'utf-8');
          const symbols: SymbolInfo[] = extractExports(filePath, source);
          const tokens = countTokens(source);

          // Depth heuristic: 'symbol' if file is large or has exports; 'structural' otherwise
          const stat = await import('node:fs/promises').then(m => m.stat(filePath));
          const depthLevel: 'structural' | 'symbol' =
            stat.size > 10240 || symbols.length > 0 ? 'symbol' : 'structural';

          this.stateManager.upsertRepomapEntry({
            path: filePath,
            hash,
            tokens,
            symbols: JSON.stringify(symbols),
            depthLevel,
            imports: null, // Will be set in pass 2
            connectivityScore: 0, // Will be set in pass 2
            updatedAt: Date.now(),
          });

          updated++;
        } catch (err) {
          console.error(`[MapperEngine] Error processing ${filePath}:`, err);
        }
      });

      // Step 4: Second pass — dependency analysis on ALL current files
      const fileContents: Array<{ path: string; source: string }> = [];
      for (const filePath of currentPaths) {
        try {
          const source = await readFile(filePath, 'utf-8');
          fileContents.push({ path: filePath, source });
        } catch (err) {
          console.error(`[MapperEngine] Error reading ${filePath} for dependency analysis:`, err);
        }
      }

      const analyzer = new DependencyAnalyzer(currentPaths);
      const depAnalysisResult = analyzer.analyze(fileContents);

      // Store in-memory depMap for getEntries()/getMap()
      this.depMap = new Map();
      for (const [filePath, info] of depAnalysisResult) {
        this.depMap.set(filePath, {
          imports: info.imports,
          connectivityScore: info.connectivityScore,
        });
      }

      // Re-upsert imports for ALL files in a single transaction
      const db = this.stateManager.getDb();
      db.exec('BEGIN');
      try {
        for (const [filePath, depEntry] of this.depMap) {
          const existing = this.stateManager.getRepomapEntry(filePath);
          if (existing) {
            this.stateManager.upsertRepomapEntry({
              path: existing.path,
              hash: existing.hash,
              tokens: existing.tokens,
              symbols: existing.symbols,
              depthLevel: existing.depth_level,
              imports: JSON.stringify(depEntry.imports),
              connectivityScore: depEntry.connectivityScore,
              updatedAt: Date.now(),
            });
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        console.error('[MapperEngine] Transaction failed during imports re-upsert:', err);
      }

      // Step 5: Record last sync timestamp
      this.stateManager.setMapperState('last_sync_at', Date.now().toString());

      return { scanned, updated, removed };
    } catch (err) {
      console.error('[MapperEngine] sync() failed:', err);
      return { scanned: 0, updated: 0, removed: 0 };
    }
  }

  /**
   * Return a budget-aware text repomap for LLM prompt injection.
   * Entries are sorted by connectivity score (most connected first).
   * Stops adding entries when tokenBudget would be exceeded.
   */
  getMap(tokenBudget: number = 8000): string {
    const entries = this.getEntries();
    const lines: string[] = [];
    let runningTokens = 0;

    for (const entry of entries) {
      // Build the rendered block for this entry
      const entryLines: string[] = [entry.relativePath];
      if (entry.symbols.length > 0) {
        for (const sym of entry.symbols) {
          entryLines.push(`  ${sym.kind} ${sym.name}`);
        }
      } else {
        entryLines.push('  (structural only)');
      }
      entryLines.push(''); // blank separator

      const entryText = entryLines.join('\n');
      const entryTokens = countTokens(entryText);

      if (runningTokens + entryTokens > tokenBudget) {
        break;
      }

      lines.push(...entryLines);
      runningTokens += entryTokens;
    }

    return lines.join('\n').trimEnd();
  }

  /**
   * Return structured RepomapEntry array sorted by connectivity score (desc).
   * Reads DB rows and enriches them with in-memory depMap connectivity scores.
   * Falls back to sorting by tokens DESC if depMap is empty (no sync() ran this session).
   */
  getEntries(): RepomapEntry[] {
    const rows = this.stateManager.getRepomapEntries();

    const entries: RepomapEntry[] = rows.map(row => {
      let symbols: SymbolInfo[] = [];
      try {
        symbols = row.symbols ? (JSON.parse(row.symbols) as SymbolInfo[]) : [];
      } catch {
        symbols = [];
      }

      let imports: string[] = [];
      try {
        imports = row.imports ? (JSON.parse(row.imports) as string[]) : [];
      } catch {
        imports = [];
      }

      const depEntry = this.depMap.get(row.path);
      const connectivityScore = depEntry ? depEntry.connectivityScore : row.connectivity_score;

      const relativePath = path.relative(this.projectRoot, row.path);

      return {
        path: row.path,
        relativePath,
        hash: row.hash,
        tokens: row.tokens,
        symbols,
        depthLevel: (row.depth_level as 'structural' | 'symbol') ?? 'structural',
        imports,
        connectivityScore,
        updatedAt: row.updated_at,
      };
    });

    // Sort by connectivity score desc; fall back to tokens desc if no scores available
    const hasConnectivity = entries.some(e => e.connectivityScore > 0);
    entries.sort((a, b) => {
      if (hasConnectivity) {
        return b.connectivityScore - a.connectivityScore;
      }
      return b.tokens - a.tokens;
    });

    return entries;
  }

  /**
   * Read the last sync timestamp from mapper_state.
   * Returns null if no sync has run yet.
   */
  getLastSyncAt(): number | null {
    const value = this.stateManager.getMapperState('last_sync_at');
    if (!value) return null;
    const parsed = parseInt(value, 10);
    return isNaN(parsed) ? null : parsed;
  }

  /**
   * Sum of all token counts across all repomap entries.
   */
  getTotalTokens(): number {
    const rows = this.stateManager.getRepomapEntries();
    return rows.reduce((sum, row) => sum + row.tokens, 0);
  }
}
