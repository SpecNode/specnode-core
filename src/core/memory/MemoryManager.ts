import { readdir, readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { join, basename } from 'path';
import { StateManager, ADR } from '../StateManager.js';

/**
 * MemoryManager wraps StateManager ADR methods with business logic.
 *
 * Markdown files in `.specnode/adrs/` are the human-readable source of truth.
 * SQLite (via StateManager) is the query engine enabling FTS5 full-text search.
 *
 * sync() reconciles disk ↔ DB bidirectionally:
 *   - Reads .md files on disk → upserts into SQLite (disk wins for content).
 *   - Writes DB-only ADRs back to Markdown (so humans can see/edit them).
 */
export class MemoryManager {
  private stateManager: StateManager;
  private adrsDir: string;

  constructor(stateManager: StateManager, adrsDir: string) {
    this.stateManager = stateManager;
    this.adrsDir = adrsDir;
  }

  /**
   * Sync ADRs between disk (.specnode/adrs/*.md) and SQLite.
   *
   * Disk → DB: reads each .md file, parses title from first `# Heading`,
   * uses remaining content as body, upserts into adrs table.
   *
   * DB → Disk: writes any active ADR that has no corresponding .md file.
   */
  async sync(): Promise<void> {
    // Ensure adrs directory exists
    if (!existsSync(this.adrsDir)) {
      await mkdir(this.adrsDir, { recursive: true });
    }

    // --- Disk → DB pass ---
    const files = await readdir(this.adrsDir).catch(() => [] as string[]);
    const mdFiles = files.filter((f) => f.endsWith('.md'));

    const diskIds = new Set<string>();

    for (const file of mdFiles) {
      const filePath = join(this.adrsDir, file);
      const raw = await readFile(filePath, 'utf-8');
      const { id, title, content } = this._parseAdrFile(file, raw);
      diskIds.add(id);

      const existing = this.stateManager.getADR(id);
      if (existing) {
        // Disk wins: update content in DB
        this.stateManager.updateADR(id, title, content);
      } else {
        // New ADR from disk — insert
        this._insertADRWithId(id, title, content);
      }
    }

    // --- DB → Disk pass ---
    const activeADRs = this.stateManager.getActiveADRs();
    for (const adr of activeADRs) {
      if (!diskIds.has(adr.id)) {
        // Write DB-only ADR back to Markdown
        const fileName = this._adrFileName(adr);
        const filePath = join(this.adrsDir, fileName);
        const markdown = this._serializeAdr(adr);
        await writeFile(filePath, markdown, 'utf-8');
      }
    }
  }

  /**
   * Returns all ADRs with status = 'active'.
   * Used by PlanEngine to inject current architectural constraints into planning prompts.
   */
  getActiveADRs(): ADR[] {
    return this.stateManager.getActiveADRs();
  }

  /**
   * Creates a new ADR in SQLite and writes it to disk.
   * Returns the generated UUID for the new ADR.
   */
  async createADR(title: string, content: string): Promise<string> {
    const id = this.stateManager.createADR(title, content);
    // Write to disk immediately
    const adr = this.stateManager.getADR(id);
    if (adr) {
      if (!existsSync(this.adrsDir)) {
        await mkdir(this.adrsDir, { recursive: true });
      }
      const fileName = this._adrFileName(adr);
      const filePath = join(this.adrsDir, fileName);
      const markdown = this._serializeAdr(adr);
      await writeFile(filePath, markdown, 'utf-8');
    }
    return id;
  }

  /**
   * Marks an existing ADR as superseded by another ADR.
   * Called after the superseding ADR has been created.
   */
  supersedeADR(oldId: string, newId: string): void {
    this.stateManager.supersedeADR(oldId, newId);
  }

  /**
   * Full-text search across ADRs using FTS5 BM25 ranking.
   */
  search(query: string): ADR[] {
    return this.stateManager.searchADRs(query);
  }

  /**
   * Get ADRs relevant to a set of proposed node names/descriptions.
   * Searches FTS5 for each name, deduplicates by id, returns top matches.
   */
  getRelevantContext(nodeNames: string[]): ADR[] {
    const seen = new Set<string>();
    const results: ADR[] = [];

    for (const name of nodeNames) {
      try {
        const matches = this.stateManager.searchADRs(name);
        for (const adr of matches) {
          if (!seen.has(adr.id)) {
            seen.add(adr.id);
            results.push(adr);
          }
        }
      } catch {
        // FTS5 query may fail on special chars — skip gracefully
      }
    }

    return results;
  }

  /**
   * Parse an ADR markdown file.
   * Derives a stable id from the filename (strips .md extension).
   * Title comes from the first `# Heading` line; rest is content.
   */
  private _parseAdrFile(
    fileName: string,
    raw: string
  ): { id: string; title: string; content: string } {
    const id = basename(fileName, '.md');
    const lines = raw.split('\n');

    let title = id;
    let contentStart = 0;

    // Find the first heading
    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(/^#\s+(.+)$/);
      if (match) {
        title = match[1].trim();
        contentStart = i + 1;
        break;
      }
    }

    const content = lines.slice(contentStart).join('\n').trim();
    return { id, title, content };
  }

  /**
   * Serialize an ADR to Markdown for disk storage.
   */
  private _serializeAdr(adr: ADR): string {
    const lines: string[] = [
      `# ${adr.title}`,
      '',
      `<!-- id: ${adr.id} -->`,
      `<!-- status: ${adr.status} -->`,
      `<!-- created_at: ${adr.created_at} -->`,
      '',
      adr.content,
    ];
    return lines.join('\n');
  }

  /**
   * Derive a safe filename for an ADR (uses id directly).
   */
  private _adrFileName(adr: ADR): string {
    return `${adr.id}.md`;
  }

  /**
   * Insert an ADR with a specific id (from disk filename).
   * Bypasses StateManager.createADR() which generates a new UUID.
   */
  private _insertADRWithId(id: string, title: string, content: string): void {
    const db = this.stateManager.getDb();
    db.prepare('INSERT OR IGNORE INTO adrs (id, title, content) VALUES (?, ?, ?)').run(
      id,
      title,
      content
    );
  }
}
