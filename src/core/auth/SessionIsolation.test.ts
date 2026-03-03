import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { SCHEMA } from '../schema.js';
import { SessionManager } from '../session/SessionManager.js';
import { SessionIsolation } from './SessionIsolation.js';

describe('SessionIsolation', () => {
  let db: Database.Database;
  let iso: SessionIsolation;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(SCHEMA);
    iso = new SessionIsolation(new SessionManager(db));
  });

  it('creates session for new user', () => {
    const s = iso.getSessionForUser('user-1');
    expect(s.status).toBe('active');
  });

  it('returns same session on repeated calls', () => {
    const s1 = iso.getSessionForUser('user-1');
    const s2 = iso.getSessionForUser('user-1');
    expect(s1.id).toBe(s2.id);
  });

  it('different users get different sessions', () => {
    const s1 = iso.getSessionForUser('user-1');
    const s2 = iso.getSessionForUser('user-2');
    expect(s1.id).not.toBe(s2.id);
  });

  it('releaseSession archives and removes mapping', () => {
    iso.getSessionForUser('user-1');
    iso.releaseSession('user-1');
    expect(iso.getUserSession('user-1')).toBeUndefined();
  });

  it('creates new session after release', () => {
    const s1 = iso.getSessionForUser('user-1');
    iso.releaseSession('user-1');
    const s2 = iso.getSessionForUser('user-1');
    expect(s2.id).not.toBe(s1.id);
  });

  it('getActiveUserIds', () => {
    iso.getSessionForUser('a');
    iso.getSessionForUser('b');
    expect(iso.getActiveUserIds()).toHaveLength(2);
  });
});
