import type Database from 'better-sqlite3';
import type { SessionSearchResult } from './types.js';

export class SessionSearch {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  search(query: string, opts?: { limit?: number; sessionId?: string }): SessionSearchResult[] {
    const limit = opts?.limit ?? 20;

    if (opts?.sessionId) {
      const rows = this.db.prepare(
        `SELECT
           st.id AS turn_id,
           st.session_id,
           snippet(session_turns_fts, 0, '<b>', '</b>', '...', 64) AS snippet,
           rank
         FROM session_turns_fts
         JOIN session_turns st ON session_turns_fts.rowid = st.rowid
         WHERE session_turns_fts MATCH ?
           AND st.session_id = ?
         ORDER BY rank
         LIMIT ?`
      ).all(query, opts.sessionId, limit) as any[];
      return rows.map(r => this._mapResult(r));
    }

    const rows = this.db.prepare(
      `SELECT
         st.id AS turn_id,
         st.session_id,
         snippet(session_turns_fts, 0, '<b>', '</b>', '...', 64) AS snippet,
         rank
       FROM session_turns_fts
       JOIN session_turns st ON session_turns_fts.rowid = st.rowid
       WHERE session_turns_fts MATCH ?
       ORDER BY rank
       LIMIT ?`
    ).all(query, limit) as any[];
    return rows.map(r => this._mapResult(r));
  }

  private _mapResult(row: any): SessionSearchResult {
    return {
      turnId: row.turn_id,
      sessionId: row.session_id,
      snippet: row.snippet,
      rank: row.rank,
    };
  }
}
