/**
 * VectorStore — LanceDB + SQLite fallback for wave summary embeddings.
 *
 * LanceDB is a rebuildable cache; SQLite `wave_summaries` is the authoritative
 * source of truth. If LanceDB is unavailable (missing binary, import failure),
 * all queries fall back to recency-based retrieval from SQLite.
 *
 * Dimension portability: stores embedding_dim in mapper_state. If a mismatch
 * is detected on upsert, triggers a full rebuild from SQLite via LLMRouter.embed().
 */

import { join } from 'path';
import { mkdirSync } from 'fs';
import type { StateManager } from '../StateManager.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

export interface VectorEntry {
  id: string;
  vector: number[];
  text: string;
  phaseId: string;
  waveIndex: number;
  createdAt: string;
}

export interface VectorQueryResult {
  id: string;
  text: string;
  phaseId: string;
  waveIndex: number;
  score: number;
  createdAt: string;
  fallback: boolean;
}

// ---------------------------------------------------------------------------
// VectorStore
// ---------------------------------------------------------------------------

export interface VectorStoreOptions {
  vectorDir: string;
  stateManager: StateManager;
  llmRouter: LLMRouter;
}

export class VectorStore {
  private available: boolean = false;
  private db: any = null;
  private table: any = null;
  private rebuilding: boolean = false;
  private _tableInitPromise: Promise<void> | null = null;
  private readonly vectorDir: string;
  private readonly stateManager: StateManager;
  private readonly llmRouter: LLMRouter;
  private static readonly TABLE_NAME = 'wave_embeddings';
  private static readonly BATCH_SIZE = 5;
  private static readonly BATCH_DELAY_MS = 500;

  constructor(opts: VectorStoreOptions) {
    this.vectorDir = opts.vectorDir;
    this.stateManager = opts.stateManager;
    this.llmRouter = opts.llmRouter;
  }

  /**
   * Attempts to dynamically import LanceDB and open/create the database.
   * On failure: sets available=false and writes a warning to stderr. No retry.
   */
  async initialize(): Promise<void> {
    try {
      // @ts-ignore — dynamic optional import; may not have type declarations
      const lancedb = await import('@lancedb/lancedb');
      mkdirSync(this.vectorDir, { recursive: true });
      this.db = await lancedb.connect(this.vectorDir);

      // Check if table exists
      const tableNames = await this.db.tableNames();
      if (tableNames.includes(VectorStore.TABLE_NAME)) {
        this.table = await this.db.openTable(VectorStore.TABLE_NAME);
      }

      this.available = true;
    } catch (err) {
      this.available = false;
      process.stderr.write(
        `[VectorStore] LanceDB unavailable: ${err instanceof Error ? err.message : String(err)}. Using SQLite fallback.\n`
      );
    }
  }

  isAvailable(): boolean {
    return this.available;
  }

  /**
   * Inserts or updates an embedding in LanceDB.
   * Checks mapper_state.embedding_dim for dimension mismatch. On mismatch: rebuild().
   */
  async upsert(entry: VectorEntry): Promise<void> {
    return this._upsertInternal(entry, false);
  }

  private async _upsertInternal(entry: VectorEntry, retriedAfterRebuild: boolean): Promise<void> {
    if (!this.available || !this.db) return;

    // Check dimension consistency
    const storedDim = this.stateManager.getMapperState('embedding_dim');
    const entryDim = entry.vector.length;

    if (storedDim && Number(storedDim) !== entryDim && !this.rebuilding) {
      if (retriedAfterRebuild) {
        process.stderr.write(
          `[VectorStore] Dimension mismatch persists after rebuild: stored=${storedDim}, new=${entryDim}. Skipping entry ${entry.id}.\n`
        );
        return;
      }
      process.stderr.write(
        `[VectorStore] Dimension mismatch: stored=${storedDim}, new=${entryDim}. Triggering rebuild.\n`
      );
      this.rebuilding = true;
      try {
        await this.rebuild();
      } finally {
        this.rebuilding = false;
      }
      return this._upsertInternal(entry, true);
    }

    // Store dimension if not yet set
    if (!storedDim) {
      this.stateManager.setMapperState('embedding_dim', String(entryDim));
    }

    try {
      const record = {
        id: entry.id,
        vector: entry.vector,
        text: entry.text,
        phaseId: entry.phaseId,
        waveIndex: entry.waveIndex,
        createdAt: entry.createdAt,
      };

      if (!this.table) {
        if (!this._tableInitPromise) {
          this._tableInitPromise = (async () => {
            this.table = await this.db.createTable(VectorStore.TABLE_NAME, [record]);
          })().finally(() => {
            this._tableInitPromise = null;
          });
          await this._tableInitPromise;
          return;
        }
        await this._tableInitPromise;
      }

      if (this.table) {
        await this.table.add([record]);
      }
    } catch (err) {
      process.stderr.write(
        `[VectorStore] upsert failed: ${err instanceof Error ? err.message : String(err)}\n`
      );
    }
  }

  /**
   * Queries for the closest embeddings. LanceDB if available, else SQLite fallback.
   */
  async query(queryVector: number[], limit: number): Promise<VectorQueryResult[]> {
    if (!this.available || !this.table) {
      return this._sqliteFallback(limit);
    }

    try {
      const results = await this.table
        .vectorSearch(queryVector)
        .limit(limit)
        .toArray();

      return results.map((r: any) => ({
        id: r.id,
        text: r.text,
        phaseId: r.phaseId,
        waveIndex: r.waveIndex,
        score: r._distance !== undefined ? 1 / (1 + r._distance) : 0.5,
        createdAt: r.createdAt,
        fallback: false,
      }));
    } catch {
      return this._sqliteFallback(limit);
    }
  }

  /**
   * Drops LanceDB table, re-embeds all wave_summaries rows via LLMRouter.embed().
   * Returns count of rebuilt and skipped entries.
   */
  async rebuild(): Promise<{ rebuilt: number; skipped: number }> {
    let rebuilt = 0;
    let skipped = 0;
    const wasRebuilding = this.rebuilding;
    this.rebuilding = true;

    try {
      // Drop existing LanceDB table
      if (this.available && this.db) {
        try {
          const tableNames = await this.db.tableNames();
          if (tableNames.includes(VectorStore.TABLE_NAME)) {
            await this.db.dropTable(VectorStore.TABLE_NAME);
          }
          this.table = null;
        } catch {
          // Non-fatal: continue with rebuild
        }
      }

      // Re-embed all wave_summaries from SQLite
      const summaries = this.stateManager.getWaveSummaries();

      for (let i = 0; i < summaries.length; i += VectorStore.BATCH_SIZE) {
        const batch = summaries.slice(i, i + VectorStore.BATCH_SIZE);

        const settled = await Promise.allSettled(
          batch.map(async (summary) => {
            const embResult = await this.llmRouter.embed(1, summary.summary_text);

            // Keep mapper_state dimension aligned with rebuilt embeddings.
            this.stateManager.setMapperState('embedding_dim', String(embResult.dimensions));

            await this._upsertInternal(
              {
                id: summary.id,
                vector: embResult.embedding,
                text: summary.summary_text,
                phaseId: summary.phase_id,
                waveIndex: summary.wave_index,
                createdAt: summary.created_at,
              },
              false
            );
          })
        );

        for (const result of settled) {
          if (result.status === 'fulfilled') {
            rebuilt++;
          } else {
            skipped++;
          }
        }

        if (i + VectorStore.BATCH_SIZE < summaries.length) {
          await new Promise<void>((resolve) => {
            setTimeout(resolve, VectorStore.BATCH_DELAY_MS);
          });
        }
      }

      return { rebuilt, skipped };
    } finally {
      this.rebuilding = wasRebuilding;
    }
  }

  /**
   * SQLite fallback: returns latest N summaries ordered by created_at DESC.
   * Assigns harmonic descending scores (1.0, 0.5, 0.333...).
   */
  private _sqliteFallback(limit: number): VectorQueryResult[] {
    const summaries = this.stateManager.getWaveSummaries();
    const topN = summaries.slice(0, limit);

    return topN.map((s, i) => ({
      id: s.id,
      text: s.summary_text,
      phaseId: s.phase_id,
      waveIndex: s.wave_index,
      score: 1.0 / (i + 1),
      createdAt: s.created_at,
      fallback: true,
    }));
  }
}
