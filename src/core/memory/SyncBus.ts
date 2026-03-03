/**
 * SyncBus — Event-driven auto-indexing for StateManager mutations.
 *
 * Subscribes to StateManager.events and asynchronously indexes affected content
 * into the vector database without blocking state mutations.
 */

import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';
import type { StateManager, StateEvents } from '../StateManager.js';
import type { EmbeddingManager } from './EmbeddingManager.js';
import { chunkFile } from './ContentChunker.js';
import { ContentHasher } from '../mapper/ContentHasher.js';
import type { ContentChunk, VectorRecord, ContentType } from './types.js';

export class SyncBus {
  private readonly stateManager: StateManager;
  private readonly embeddingManager: EmbeddingManager;
  private readonly projectRoot: string;
  private queue: Array<() => Promise<void>> = [];
  private processing = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly DEBOUNCE_MS = 500;
  private readonly hasher = new ContentHasher();

  constructor(opts: { stateManager: StateManager; embeddingManager: EmbeddingManager; projectRoot: string }) {
    this.stateManager = opts.stateManager;
    this.embeddingManager = opts.embeddingManager;
    this.projectRoot = opts.projectRoot;
  }

  start(): void {
    this.stateManager.events.on('phase:transition', (data: StateEvents['phase:transition']) => {
      this._enqueue(() => this._handlePhaseTransition(data));
    });
    this.stateManager.events.on('lesson:added', (data: StateEvents['lesson:added']) => {
      this._enqueue(() => this._handleLessonAdded(data));
    });
    this.stateManager.events.on('bug:created', (data: StateEvents['bug:created']) => {
      this._enqueue(() => this._handleBugCreated(data));
    });
    this.stateManager.events.on('bug:resolved', (data: StateEvents['bug:resolved']) => {
      this._enqueue(() => this._handleBugResolved(data));
    });
  }

  stop(): void {
    this.stateManager.events.removeAllListeners('phase:transition');
    this.stateManager.events.removeAllListeners('lesson:added');
    this.stateManager.events.removeAllListeners('bug:created');
    this.stateManager.events.removeAllListeners('bug:resolved');
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
  }

  async sync(): Promise<void> {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    await this._processQueue();
  }

  private _enqueue(fn: () => Promise<void>): void {
    this.queue.push(fn);
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this._processQueue(), this.DEBOUNCE_MS);
  }

  private async _processQueue(): Promise<void> {
    if (this.processing || this.queue.length === 0) return;
    this.processing = true;

    const items = this.queue.splice(0);
    for (const fn of items) {
      try {
        await fn();
      } catch (err) {
        process.stderr.write(
          `[SyncBus] Queue item failed: ${err instanceof Error ? err.message : String(err)}\n`
        );
      }
    }

    this.processing = false;
  }

  private _isDbOpen(): boolean {
    try {
      this.stateManager.getVectorMetadata('_syncbus_health_check');
      return true;
    } catch {
      return false;
    }
  }

  private async _embedAndUpsert(content: string, contentType: ContentType, sourceKey: string, meta: { phase: number; milestone: string }): Promise<void> {
    if (!this.embeddingManager.isAvailable()) return;
    if (!this._isDbOpen()) {
      process.stderr.write('[SyncBus] StateManager closed, skipping embedding.\n');
      return;
    }

    // Idempotency: check content hash
    const contentHash = this.hasher.hashSync(content);
    const storedHash = this.stateManager.getContentChunkHash(sourceKey);
    if (storedHash === contentHash) return; // Already indexed

    const vector = await this.embeddingManager.embed(content);
    const record: VectorRecord = {
      id: sourceKey,
      phase: meta.phase,
      milestone: meta.milestone,
      content,
      vector,
      source_file: sourceKey,
      content_type: contentType,
      content_hash: contentHash,
      token_count: content.split(/\s+/).length, // approximate
      heading_path: sourceKey,
      frozen: false,
      created_at: new Date().toISOString(),
    };

    await this.embeddingManager.upsert(contentType, [record]);
    this.stateManager.upsertContentChunk({
      id: sourceKey,
      source_file: sourceKey,
      content_hash: contentHash,
      content_type: contentType,
      phase_number: meta.phase,
      milestone: meta.milestone,
      chunk_count: 1,
      frozen: false,
    });
  }

  private async _handlePhaseTransition(data: StateEvents['phase:transition']): Promise<void> {
    if (data.new_status !== 'completed' && data.new_status !== 'shipped') return;

    const phaseDir = join(this.projectRoot, '.planning', 'phases', `${data.phase_number}-${data.slug}`);
    if (!existsSync(phaseDir)) return;

    const mdFiles = readdirSync(phaseDir).filter(f => f.endsWith('.md'));
    for (const fileName of mdFiles) {
      const filePath = join(phaseDir, fileName);
      try {
        const content = readFileSync(filePath, 'utf-8');
        const chunks = chunkFile(filePath, content);
        for (const chunk of chunks) {
          await this._embedAndUpsert(chunk.content, chunk.content_type, filePath + '#' + chunk.heading_path, {
            phase: data.phase_number,
            milestone: 'current',
          });
        }
      } catch {
        // File read failure — skip
      }
    }
  }

  private async _handleLessonAdded(data: StateEvents['lesson:added']): Promise<void> {
    const lesson = this.stateManager.getLessonById(data.lesson_id);
    if (!lesson) return;

    const content = `Lesson: ${data.title}\nPhase: ${data.phase_number} (${data.phase_slug})\n${lesson.lesson}`;
    await this._embedAndUpsert(content, 'lessons', `lesson:${data.lesson_id}`, {
      phase: data.phase_number,
      milestone: 'current',
    });
  }

  private async _handleBugCreated(data: StateEvents['bug:created']): Promise<void> {
    const content = `Bug: ${data.title}\nSeverity: ${data.severity}`;
    await this._embedAndUpsert(content, 'bugs', `bug:${data.bug_id}`, {
      phase: 0,
      milestone: 'current',
    });
  }

  private async _handleBugResolved(data: StateEvents['bug:resolved']): Promise<void> {
    // Delete old entry
    await this.embeddingManager.deleteBySourceFile(`bug:${data.bug_id}`, 'bugs');
    if (this._isDbOpen()) {
      this.stateManager.deleteContentChunksForFile(`bug:${data.bug_id}`);
    }

    const content = `Bug resolved: ${data.bug_id}\nResolution: ${data.resolution}`;
    await this._embedAndUpsert(content, 'bugs', `bug:${data.bug_id}`, {
      phase: 0,
      milestone: 'current',
    });
  }
}
