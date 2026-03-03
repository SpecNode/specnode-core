import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { SCHEMA } from '../schema.js';
import { UserManager } from './UserManager.js';

describe('UserManager', () => {
  let db: Database.Database;
  let mgr: UserManager;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(SCHEMA);
    mgr = new UserManager(db);
  });

  it('creates and retrieves user', () => {
    const u = mgr.createUser('alice', 'admin', 'Alice');
    expect(u.username).toBe('alice');
    expect(u.role).toBe('admin');
    expect(mgr.getUser(u.id)!.displayName).toBe('Alice');
  });

  it('getUserByUsername', () => {
    mgr.createUser('bob');
    expect(mgr.getUserByUsername('bob')!.username).toBe('bob');
    expect(mgr.getUserByUsername('nobody')).toBeUndefined();
  });

  it('listUsers sorted by username', () => {
    mgr.createUser('zara'); mgr.createUser('alice');
    const list = mgr.listUsers();
    expect(list[0].username).toBe('alice');
  });

  it('updateRole', () => {
    const u = mgr.createUser('carol', 'user');
    mgr.updateRole(u.id, 'admin');
    expect(mgr.getUser(u.id)!.role).toBe('admin');
  });

  it('deleteUser removes user and permissions', () => {
    const u = mgr.createUser('dave');
    mgr.grantPermission(u.id, 'tool:*');
    mgr.deleteUser(u.id);
    expect(mgr.getUser(u.id)).toBeUndefined();
  });

  it('grantPermission and getPermissions', () => {
    const u = mgr.createUser('eve');
    mgr.grantPermission(u.id, 'tool:*');
    mgr.grantPermission(u.id, 'session:own');
    expect(mgr.getPermissions(u.id)).toHaveLength(2);
  });

  it('revokePermission', () => {
    const u = mgr.createUser('frank');
    mgr.grantPermission(u.id, 'config:write');
    expect(mgr.revokePermission(u.id, 'config:write')).toBe(true);
    expect(mgr.revokePermission(u.id, 'config:write')).toBe(false);
  });

  it('hasPermission with glob matching', () => {
    const u = mgr.createUser('grace');
    mgr.grantPermission(u.id, 'tool:*');
    expect(mgr.hasPermission(u.id, 'tool:execute')).toBe(true);
    expect(mgr.hasPermission(u.id, 'config:write')).toBe(false);
  });

  it('hasPermission with wildcard *', () => {
    const u = mgr.createUser('heidi');
    mgr.grantPermission(u.id, '*');
    expect(mgr.hasPermission(u.id, 'anything')).toBe(true);
  });

  it('defaults to user role', () => {
    const u = mgr.createUser('ivan');
    expect(u.role).toBe('user');
  });
});
