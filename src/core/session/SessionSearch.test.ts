import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { SCHEMA } from '../schema.js';
import { SessionManager } from './SessionManager.js';
import { SessionSearch } from './SessionSearch.js';

describe('SessionSearch', () => {
  let db: Database.Database;
  let mgr: SessionManager;
  let search: SessionSearch;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(SCHEMA);
    mgr = new SessionManager(db);
    search = new SessionSearch(db);
  });

  it('returns FTS5 ranked results', () => {
    const s = mgr.createSession();
    mgr.addTurn(s.id, { role: 'user', content: 'How do I configure webpack for TypeScript?' });
    mgr.addTurn(s.id, { role: 'assistant', content: 'You need to install ts-loader and update your webpack config.' });
    mgr.addTurn(s.id, { role: 'user', content: 'What about babel?' });

    const results = search.search('webpack');
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].turnId).toBeTruthy();
    expect(results[0].sessionId).toBe(s.id);
    expect(results[0].snippet).toContain('webpack');
  });

  it('filters by sessionId', () => {
    const s1 = mgr.createSession();
    const s2 = mgr.createSession();
    mgr.addTurn(s1.id, { role: 'user', content: 'kubernetes deployment strategies' });
    mgr.addTurn(s2.id, { role: 'user', content: 'kubernetes pod networking' });

    const results = search.search('kubernetes', { sessionId: s1.id });
    expect(results).toHaveLength(1);
    expect(results[0].sessionId).toBe(s1.id);
  });

  it('returns empty array for no matches', () => {
    const s = mgr.createSession();
    mgr.addTurn(s.id, { role: 'user', content: 'hello world' });
    const results = search.search('zyxwvutsrqp');
    expect(results).toHaveLength(0);
  });

  it('respects limit', () => {
    const s = mgr.createSession();
    for (let i = 0; i < 10; i++) {
      mgr.addTurn(s.id, { role: 'user', content: `testing search functionality iteration ${i}` });
    }
    const results = search.search('testing', { limit: 3 });
    expect(results).toHaveLength(3);
  });

  it('returns snippets with highlight markers', () => {
    const s = mgr.createSession();
    mgr.addTurn(s.id, { role: 'user', content: 'The quick brown fox jumps over the lazy dog' });
    const results = search.search('fox');
    expect(results).toHaveLength(1);
    expect(results[0].snippet).toContain('<b>');
  });
});
