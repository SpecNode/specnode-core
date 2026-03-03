import { describe, it, expect } from 'vitest';
import { BestPracticeEngine } from './BestPracticeEngine.js';
import { BEST_PRACTICE_CATALOG } from './best-practice-catalog.js';
import type { ProcessMap } from './types.js';

function makeMap(overrides?: Partial<ProcessMap>): ProcessMap {
  return {
    schema_version: 1,
    name: 'test',
    description: 'Test',
    source: 'extracted',
    actors: [
      { id: 'actor-system', name: 'System', type: 'system', description: 'App' },
      { id: 'actor-user', name: 'User', type: 'user', description: 'User' },
    ],
    triggers: [{ id: 'trigger-http-get', name: 'HTTP GET', type: 'http', source: 'external', description: 'GET' }],
    nodes: [
      { id: 'node-route-0', name: 'GET /users', description: 'List users', actor_id: 'actor-system', code_references: [{ file: 'api.ts', line: 1 }], failure_modes: [], observability: [] },
      { id: 'node-route-1', name: 'POST /users', description: 'Create user', actor_id: 'actor-system', code_references: [{ file: 'api.ts', line: 10 }], failure_modes: [], observability: [] },
      { id: 'node-route-2', name: 'GET /posts', description: 'List posts', actor_id: 'actor-system', code_references: [{ file: 'api.ts', line: 20 }], failure_modes: [], observability: [] },
    ],
    data_flows: [],
    decision_points: [],
    suggestions: [],
    metadata: {
      framework_detected: 'express',
      confidence_summary: { routes: 3, events: 0, cron: 0, middleware: 0, migrations: 0, ci_pipelines: 0 },
      total_code_references: 3,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:00:00Z',
    },
    ...overrides,
  };
}

describe('BestPracticeEngine', () => {
  const engine = new BestPracticeEngine();

  it('has a non-empty catalog', () => {
    expect(engine.getCatalogRuleCount()).toBeGreaterThan(15);
  });

  describe('analyze', () => {
    it('returns suggestions for a basic API map', async () => {
      const suggestions = await engine.analyze(makeMap());
      expect(suggestions.length).toBeGreaterThan(0);
    });

    it('detects missing error handlers (ERR-01)', async () => {
      const suggestions = await engine.analyze(makeMap());
      const err01 = suggestions.find(s => s.rule_id === 'ERR-01');
      expect(err01).toBeDefined();
      expect(err01!.category).toBe('error-handling');
    });

    it('detects missing auth (SEC-01)', async () => {
      const suggestions = await engine.analyze(makeMap());
      const sec01 = suggestions.find(s => s.rule_id === 'SEC-01');
      expect(sec01).toBeDefined();
      expect(sec01!.priority).toBe('critical');
    });

    it('detects missing rate limiting (SEC-02)', async () => {
      const suggestions = await engine.analyze(makeMap());
      const sec02 = suggestions.find(s => s.rule_id === 'SEC-02');
      expect(sec02).toBeDefined();
    });

    it('does not flag auth when auth middleware exists', async () => {
      const map = makeMap({
        nodes: [
          ...makeMap().nodes,
          { id: 'node-route-3', name: 'auth-middleware', description: 'JWT auth guard', actor_id: 'actor-system', code_references: [], failure_modes: [], observability: [] },
        ],
      });
      const suggestions = await engine.analyze(map);
      const sec01 = suggestions.find(s => s.rule_id === 'SEC-01');
      expect(sec01).toBeUndefined();
    });

    it('detects missing logging (OBS-01)', async () => {
      const suggestions = await engine.analyze(makeMap());
      const obs01 = suggestions.find(s => s.rule_id === 'OBS-01');
      expect(obs01).toBeDefined();
    });

    it('returns empty for map with no nodes', async () => {
      const map = makeMap({ nodes: [], triggers: [] });
      const suggestions = await engine.analyze(map);
      // Most rules require routes to trigger
      expect(suggestions.length).toBe(0);
    });
  });

  describe('runCatalogPass', () => {
    it('runs non-PAT rules', () => {
      const results = engine.runCatalogPass(makeMap());
      const patResults = results.filter(s => s.rule_id?.startsWith('PAT-'));
      expect(patResults.length).toBe(0);
    });
  });

  describe('runPatternPass', () => {
    it('runs PAT rules', () => {
      const results = engine.runPatternPass(makeMap());
      // May be empty if no patterns trigger, but should not crash
      expect(Array.isArray(results)).toBe(true);
    });

    it('detects circular data flow (PAT-02)', () => {
      const map = makeMap({
        data_flows: [
          { id: 'f1', from_node_id: 'node-route-0', to_node_id: 'node-route-1', data_type: 'JSON', description: 'A' },
          { id: 'f2', from_node_id: 'node-route-1', to_node_id: 'node-route-0', data_type: 'JSON', description: 'B' },
        ],
      });
      const results = engine.runPatternPass(map);
      const pat02 = results.find(s => s.rule_id === 'PAT-02');
      expect(pat02).toBeDefined();
    });

    it('detects single-branch decisions (PAT-03)', () => {
      const map = makeMap({
        decision_points: [
          { id: 'dp-0', node_id: 'node-route-0', description: 'Test', conditions: [{ label: 'yes', target_node_id: 'node-route-1' }] },
        ],
      });
      const results = engine.runPatternPass(map);
      const pat03 = results.find(s => s.rule_id === 'PAT-03');
      expect(pat03).toBeDefined();
    });
  });

  describe('filterSuggestions', () => {
    it('filters by category', () => {
      const all = [
        { id: '1', category: 'security' as const, priority: 'high' as const, title: 'A', description: '', affected_nodes: [], status: 'pending' as const },
        { id: '2', category: 'performance' as const, priority: 'low' as const, title: 'B', description: '', affected_nodes: [], status: 'pending' as const },
      ];
      const filtered = engine.filterSuggestions(all, { category: 'security' });
      expect(filtered.length).toBe(1);
      expect(filtered[0].id).toBe('1');
    });

    it('filters by min priority', () => {
      const all = [
        { id: '1', category: 'security' as const, priority: 'critical' as const, title: 'A', description: '', affected_nodes: [], status: 'pending' as const },
        { id: '2', category: 'security' as const, priority: 'low' as const, title: 'B', description: '', affected_nodes: [], status: 'pending' as const },
      ];
      const filtered = engine.filterSuggestions(all, { minPriority: 'high' });
      expect(filtered.length).toBe(1);
    });
  });

  describe('updateSuggestionStatus', () => {
    it('accepts a suggestion', () => {
      const map = makeMap({
        suggestions: [{ id: 'sug-1', category: 'security', priority: 'high', title: 'Test', description: 'D', affected_nodes: [], status: 'pending' }],
      });
      const result = engine.updateSuggestionStatus(map, 'sug-1', 'accepted');
      expect(result).toBe(true);
      expect(map.suggestions[0].status).toBe('accepted');
    });

    it('returns false for unknown suggestion', () => {
      const map = makeMap();
      expect(engine.updateSuggestionStatus(map, 'nonexistent', 'accepted')).toBe(false);
    });
  });
});
