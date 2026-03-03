import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { SCHEMA } from '../schema.js';
import { SessionManager } from './SessionManager.js';

describe('SessionManager', () => {
  let db: Database.Database;
  let mgr: SessionManager;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(SCHEMA);
    mgr = new SessionManager(db);
  });

  it('createSession returns valid session', () => {
    const s = mgr.createSession({ title: 'Test', model: 'gpt-4o', provider: 'openai' });
    expect(s.id).toBeTruthy();
    expect(s.title).toBe('Test');
    expect(s.status).toBe('active');
    expect(s.tokenCount).toBe(0);
    expect(s.turnCount).toBe(0);
  });

  it('createSession with no opts uses defaults', () => {
    const s = mgr.createSession();
    expect(s.status).toBe('active');
    expect(s.title).toBeUndefined();
  });

  it('addTurn creates turn and updates aggregates', () => {
    const s = mgr.createSession();
    const t = mgr.addTurn(s.id, { role: 'user', content: 'hello', tokenCount: 10 });
    expect(t.sessionId).toBe(s.id);
    expect(t.role).toBe('user');
    expect(t.content).toBe('hello');
    expect(t.tokenCount).toBe(10);

    const updated = mgr.getSession(s.id)!;
    expect(updated.tokenCount).toBe(10);
    expect(updated.turnCount).toBe(1);
  });

  it('addTurn accumulates tokens across multiple turns', () => {
    const s = mgr.createSession();
    mgr.addTurn(s.id, { role: 'user', content: 'a', tokenCount: 100 });
    mgr.addTurn(s.id, { role: 'assistant', content: 'b', tokenCount: 200 });
    mgr.addTurn(s.id, { role: 'user', content: 'c', tokenCount: 50 });

    expect(mgr.getTokenCount(s.id)).toBe(350);
    expect(mgr.getSession(s.id)!.turnCount).toBe(3);
  });

  it('addTurn stores metadata as JSON', () => {
    const s = mgr.createSession();
    mgr.addTurn(s.id, { role: 'tool', content: 'result', metadata: { tool: 'search', score: 0.9 } });
    const turns = mgr.getTurns(s.id);
    expect(turns[0].metadata).toEqual({ tool: 'search', score: 0.9 });
  });

  it('getTurns returns ordered turns', () => {
    const s = mgr.createSession();
    mgr.addTurn(s.id, { role: 'user', content: 'first' });
    mgr.addTurn(s.id, { role: 'assistant', content: 'second' });
    mgr.addTurn(s.id, { role: 'user', content: 'third' });

    const turns = mgr.getTurns(s.id);
    expect(turns).toHaveLength(3);
    expect(turns[0].content).toBe('first');
    expect(turns[2].content).toBe('third');
  });

  it('getTurns respects limit and offset', () => {
    const s = mgr.createSession();
    for (let i = 0; i < 10; i++) {
      mgr.addTurn(s.id, { role: 'user', content: `msg-${i}` });
    }
    const page = mgr.getTurns(s.id, { limit: 3, offset: 2 });
    expect(page).toHaveLength(3);
    expect(page[0].content).toBe('msg-2');
  });

  it('getSession returns undefined for missing id', () => {
    expect(mgr.getSession('nonexistent')).toBeUndefined();
  });

  it('getTokenCount returns 0 for missing session', () => {
    expect(mgr.getTokenCount('nonexistent')).toBe(0);
  });

  it('listSessions returns all sessions', () => {
    mgr.createSession({ title: 'A' });
    mgr.createSession({ title: 'B' });
    const list = mgr.listSessions();
    expect(list).toHaveLength(2);
  });

  it('listSessions filters by status', () => {
    const s1 = mgr.createSession({ title: 'active-one' });
    mgr.createSession({ title: 'active-two' });
    mgr.archiveSession(s1.id);

    expect(mgr.listSessions({ status: 'active' })).toHaveLength(1);
    expect(mgr.listSessions({ status: 'archived' })).toHaveLength(1);
  });

  it('archiveSession changes status', () => {
    const s = mgr.createSession();
    mgr.archiveSession(s.id);
    expect(mgr.getSession(s.id)!.status).toBe('archived');
  });

  it('deleteSession removes session and all turns', () => {
    const s = mgr.createSession();
    mgr.addTurn(s.id, { role: 'user', content: 'hello' });
    mgr.addTurn(s.id, { role: 'assistant', content: 'hi' });

    mgr.deleteSession(s.id);
    expect(mgr.getSession(s.id)).toBeUndefined();
    expect(mgr.getTurns(s.id)).toHaveLength(0);
  });
});
