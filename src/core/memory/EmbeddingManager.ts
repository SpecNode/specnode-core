/**
 * EmbeddingManager — LanceDB wrapper for 7 content-type vector tables.
 *
 * Follows VectorStore pattern: dynamic LanceDB import, graceful fallback,
 * dimension consistency checks. Manages tables: summaries, lessons, decisions,
 * findings, code_context, research, bugs.
 */

import { join } from 'path';
import { mkdirSync } from 'fs';
import pLimit from 'p-limit';
import type { StateManager } from '../StateManager.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { ConfigManager } from '../connectivity/ConfigManager.js';
import type { ContentType, VectorRecord, RetrievalResult, RetrievalOptions, EmbeddingsConfig } from './types.js';
import { CONTENT_TYPE_TABLES } from './types.js';

export class EmbeddingManager {
  private available = false;
  private db: any = null;
  private tables: Map<ContentType, any> = new Map();
  private _tableInitPromises: Map<ContentType, Promise<any>> = new Map();
  private readonly vectorDir: string;
  private readonly stateManager: StateManager;
  private readonly llmRouter: LLMRouter;
  private readonly configManager: ConfigManager;

  constructor(opts: { vectorDir: string; stateManager: StateManager; llmRouter: LLMRouter; configManager: ConfigManager }) {
    this.vectorDir = opts.vectorDir;
    this.stateManager = opts.stateManager;
    this.llmRouter = opts.llmRouter;
    this.configManager = opts.configManager;
  }

  async initialize(): Promise<void> {
    try {
      // @ts-ignore — dynamic optional import; may not have type declarations
      const lancedb = await import('@lancedb/lancedb');
      mkdirSync(this.vectorDir, { recursive: true });
      this.db = await lancedb.connect(this.vectorDir);

      const tableNames = await this.db.tableNames();
      for (const name of CONTENT_TYPE_TABLES) {
        if (tableNames.includes(name)) {
          const table = await this.db.openTable(name);
          this.tables.set(name, table);
        }
      }

      this.available = true;
    } catch (err) {
      this.available = false;
      process.stderr.write(
        `[EmbeddingManager] LanceDB unavailable: ${err instanceof Error ? err.message : String(err)}. Semantic memory disabled.\n`
      );
    }
  }

  isAvailable(): boolean {
    return this.available;
  }

  private async _getOrCreateTable(contentType: ContentType, initialRecords: VectorRecord[]): Promise<any> {
    if (this.tables.has(contentType)) return this.tables.get(contentType)!;
    if (!this._tableInitPromises.has(contentType)) {
      this._tableInitPromises.set(contentType, (async () => {
        const tableNames = await this.db.tableNames();
        if (tableNames.includes(contentType)) {
          const table = await this.db.openTable(contentType);
          this.tables.set(contentType, table);
          return table;
        }
        const table = await this.db.createTable(contentType, initialRecords);
        this.tables.set(contentType, table);
        return table;
      })());
    }
    return this._tableInitPromises.get(contentType)!;
  }

  async upsert(contentType: ContentType, records: VectorRecord[]): Promise<number> {
    if (!this.available || !this.db || records.length === 0) return 0;

    // Dimension consistency check
    const storedDim = this.stateManager.getVectorMetadata('embedding_dim');
    const newDim = records[0].vector.length;
    if (storedDim !== null && Number(storedDim) !== newDim) {
      throw new Error(
        `Embedding dimension mismatch (stored: ${storedDim}, received: ${newDim}). Run \`sn memory index --reindex\` to rebuild.`
      );
    }

    const table = await this._getOrCreateTable(contentType, records);
    // If table was just created with records as initial data, they are already inserted
    if (!this.tables.has(contentType) || this.tables.get(contentType) !== table) {
      this.tables.set(contentType, table);
    } else {
      // Table existed before — add records
      await table.add(records);
    }

    this.stateManager.setVectorMetadata('embedding_dim', String(newDim));
    return records.length;
  }

  async search(query: number[], contentType: ContentType, topK: number = 10): Promise<RetrievalResult[]> {
    if (!this.available || !this.tables.has(contentType)) return [];

    try {
      const table = this.tables.get(contentType)!;
      const results = await table.vectorSearch(query).limit(topK).toArray();

      return results
        .map((r: any) => ({
          content: r.content ?? '',
          score: r._distance !== undefined ? 1 / (1 + r._distance) : 0.5,
          source_file: r.source_file ?? '',
          phase: r.phase ?? 0,
          milestone: r.milestone ?? '',
          content_type: r.content_type ?? contentType,
          heading_path: r.heading_path ?? '',
          token_count: r.token_count ?? 0,
        }))
        .sort((a: RetrievalResult, b: RetrievalResult) => b.score - a.score);
    } catch {
      return [];
    }
  }

  async searchAll(query: number[], options: RetrievalOptions = {}): Promise<RetrievalResult[]> {
    const types = options.contentTypes ?? CONTENT_TYPE_TABLES;
    const topK = options.topK ?? 10;
    const allResults: RetrievalResult[] = [];

    for (const ct of types) {
      const results = await this.search(query, ct, topK);
      allResults.push(...results);
    }

    let filtered = allResults.sort((a, b) => b.score - a.score);

    if (options.phaseRange) {
      filtered = filtered.filter(
        r => r.phase >= options.phaseRange!.min && r.phase <= options.phaseRange!.max
      );
    }

    if (options.milestoneFilter) {
      filtered = filtered.filter(r => r.milestone === options.milestoneFilter);
    }

    return filtered.slice(0, topK);
  }

  async deleteBySourceFile(sourceFile: string, contentType: ContentType): Promise<void> {
    if (!this.available || !this.tables.has(contentType)) return;
    try {
      const table = this.tables.get(contentType)!;
      const escaped = sourceFile.replace(/'/g, "''");
      await table.delete(`source_file = '${escaped}'`);
    } catch {
      // Non-fatal
    }
  }

  async embed(text: string): Promise<number[]> {
    const config = this.configManager.getEmbeddingsConfig();
    try {
      const response = await this.llmRouter.embed(1, text);
      return response.embedding;
    } catch (primaryErr) {
      if (config.fallback && config.fallback !== config.provider) {
        process.stderr.write(
          `[EmbeddingManager] Primary provider (${config.provider}) failed, trying fallback (${config.fallback})...\n`
        );
        const response = await this.llmRouter.embed(1, text, { modelOverride: config.model });
        return response.embedding;
      }
      throw primaryErr;
    }
  }

  async getTableStats(): Promise<Record<ContentType, number>> {
    const stats = {} as Record<ContentType, number>;
    for (const name of CONTENT_TYPE_TABLES) {
      if (this.tables.has(name)) {
        try {
          stats[name] = await this.tables.get(name)!.countRows();
        } catch {
          stats[name] = 0;
        }
      } else {
        stats[name] = 0;
      }
    }
    return stats;
  }

  async dropAllTables(): Promise<void> {
    if (!this.available || !this.db) return;
    for (const name of CONTENT_TYPE_TABLES) {
      try {
        await this.db.dropTable(name);
      } catch {
        // Table may not exist
      }
    }
    this.tables.clear();
    this._tableInitPromises.clear();
  }
}
