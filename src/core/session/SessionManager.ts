import { randomUUID } from 'crypto';
import type Database from 'better-sqlite3';
import type { Session, SessionTurn, CreateSessionOptions, AddTurnOptions, SessionStatus } from './types.js';

export class SessionManager {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createSession(opts: CreateSessionOptions = {}): Session {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(
      `INSERT INTO sessions (id, title, model, provider, status, token_count, turn_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', 0, 0, ?, ?)`
    ).run(id, opts.title ?? null, opts.model ?? null, opts.provider ?? null, now, now);

    return {
      id,
      title: opts.title,
      model: opts.model,
      provider: opts.provider,
      status: 'active',
      tokenCount: 0,
      turnCount: 0,
      createdAt: now,
      updatedAt: now,
    };
  }

  addTurn(sessionId: string, opts: AddTurnOptions): SessionTurn {
    const id = randomUUID();
    const now = new Date().toISOString();
    const tokenCount = opts.tokenCount ?? 0;
    const metadata = opts.metadata ? JSON.stringify(opts.metadata) : null;

    this.db.prepare(
      `INSERT INTO session_turns (id, session_id, role, content, token_count, model, provider, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, sessionId, opts.role, opts.content, tokenCount, opts.model ?? null, opts.provider ?? null, metadata, now);

    this.db.prepare(
      `UPDATE sessions SET
         token_count = token_count + ?,
         turn_count = turn_count + 1,
         updated_at = ?
       WHERE id = ?`
    ).run(tokenCount, now, sessionId);

    return {
      id,
      sessionId,
      role: opts.role,
      content: opts.content,
      tokenCount,
      model: opts.model,
      provider: opts.provider,
      metadata: opts.metadata,
      createdAt: now,
    };
  }

  getSession(sessionId: string): Session | undefined {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as any;
    if (!row) return undefined;
    return this._mapSession(row);
  }

  getTurns(sessionId: string, opts?: { limit?: number; offset?: number }): SessionTurn[] {
    const limit = opts?.limit ?? 1000;
    const offset = opts?.offset ?? 0;
    const rows = this.db.prepare(
      'SELECT * FROM session_turns WHERE session_id = ? ORDER BY created_at ASC LIMIT ? OFFSET ?'
    ).all(sessionId, limit, offset) as any[];
    return rows.map(r => this._mapTurn(r));
  }

  getTokenCount(sessionId: string): number {
    const row = this.db.prepare('SELECT token_count FROM sessions WHERE id = ?').get(sessionId) as any;
    return row?.token_count ?? 0;
  }

  listSessions(opts?: { status?: SessionStatus; limit?: number }): Session[] {
    const status = opts?.status;
    const limit = opts?.limit ?? 50;
    if (status) {
      const rows = this.db.prepare(
        'SELECT * FROM sessions WHERE status = ? ORDER BY updated_at DESC LIMIT ?'
      ).all(status, limit) as any[];
      return rows.map(r => this._mapSession(r));
    }
    const rows = this.db.prepare(
      'SELECT * FROM sessions ORDER BY updated_at DESC LIMIT ?'
    ).all(limit) as any[];
    return rows.map(r => this._mapSession(r));
  }

  archiveSession(sessionId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(
      "UPDATE sessions SET status = 'archived', updated_at = ? WHERE id = ?"
    ).run(now, sessionId);
  }

  deleteSession(sessionId: string): void {
    const txn = this.db.transaction(() => {
      this.db.prepare('DELETE FROM session_turns WHERE session_id = ?').run(sessionId);
      this.db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
    });
    txn();
  }

  private _mapSession(row: any): Session {
    return {
      id: row.id,
      title: row.title ?? undefined,
      model: row.model ?? undefined,
      provider: row.provider ?? undefined,
      status: row.status as SessionStatus,
      tokenCount: row.token_count,
      turnCount: row.turn_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private _mapTurn(row: any): SessionTurn {
    return {
      id: row.id,
      sessionId: row.session_id,
      role: row.role as any,
      content: row.content,
      tokenCount: row.token_count,
      model: row.model ?? undefined,
      provider: row.provider ?? undefined,
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
      createdAt: row.created_at,
    };
  }
}
