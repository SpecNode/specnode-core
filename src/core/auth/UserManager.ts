import { randomUUID } from 'crypto';
import type Database from 'better-sqlite3';
import type { User, UserRole, UserPermission } from './types.js';

export class UserManager {
  private readonly db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  createUser(username: string, role: UserRole = 'user', displayName?: string): User {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(
      'INSERT INTO users (id, username, display_name, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, username, displayName ?? null, role, now, now);
    return this.getUser(id)!;
  }

  getUser(id: string): User | undefined {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
    return row ? this._mapUser(row) : undefined;
  }

  getUserByUsername(username: string): User | undefined {
    const row = this.db.prepare('SELECT * FROM users WHERE username = ?').get(username) as any;
    return row ? this._mapUser(row) : undefined;
  }

  listUsers(): User[] {
    return (this.db.prepare('SELECT * FROM users ORDER BY username').all() as any[]).map(r => this._mapUser(r));
  }

  updateRole(userId: string, role: UserRole): void {
    this.db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?')
      .run(role, new Date().toISOString(), userId);
  }

  deleteUser(userId: string): void {
    const txn = this.db.transaction(() => {
      this.db.prepare('DELETE FROM user_permissions WHERE user_id = ?').run(userId);
      this.db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    });
    txn();
  }

  grantPermission(userId: string, permission: string): UserPermission {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare('INSERT INTO user_permissions (id, user_id, permission, granted_at) VALUES (?, ?, ?, ?)')
      .run(id, userId, permission, now);
    return { id, userId, permission, grantedAt: now };
  }

  revokePermission(userId: string, permission: string): boolean {
    const r = this.db.prepare('DELETE FROM user_permissions WHERE user_id = ? AND permission = ?')
      .run(userId, permission);
    return r.changes > 0;
  }

  getPermissions(userId: string): UserPermission[] {
    return (this.db.prepare('SELECT * FROM user_permissions WHERE user_id = ?').all(userId) as any[])
      .map(r => ({ id: r.id, userId: r.user_id, permission: r.permission, grantedAt: r.granted_at }));
  }

  hasPermission(userId: string, permission: string): boolean {
    const perms = this.getPermissions(userId);
    return perms.some(p => this._matchGlob(permission, p.permission));
  }

  private _matchGlob(target: string, pattern: string): boolean {
    if (pattern === '*') return true;
    if (pattern === target) return true;
    if (!pattern.includes('*')) return false;
    const regex = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    return regex.test(target);
  }

  private _mapUser(row: any): User {
    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name ?? undefined,
      role: row.role as UserRole,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
