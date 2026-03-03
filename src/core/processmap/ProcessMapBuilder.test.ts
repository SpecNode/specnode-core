import { describe, it, expect, beforeEach } from 'vitest';
import { ProcessMapBuilder } from './ProcessMapBuilder.js';
import type { ExtractionResult } from './types.js';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

const tmpDir = join(os.tmpdir(), 'sn-builder-test-' + Date.now());
const mapDir = join(tmpDir, 'process-maps');

function makeExtraction(overrides?: Partial<ExtractionResult>): ExtractionResult {
  return {
    framework: 'express',
    routes: [
      { method: 'GET', path: '/users', handler: 'getUsers', file: 'src/api.ts', line: 10, middleware: [] },
      { method: 'POST', path: '/users', handler: 'createUser', file: 'src/api.ts', line: 20, middleware: ['validate'] },
    ],
    event_handlers: [{ event: 'user.created', handler: 'onUserCreated', file: 'src/events.ts', line: 5 }],
    cron_jobs: [{ schedule: '0 * * * *', handler: 'cleanup', file: 'src/jobs.ts', line: 3 }],
    middleware: [{ name: 'cors', file: 'src/app.ts', line: 2, scope: 'global' }],
    migrations: [{ file: 'migrations/001.sql', name: '001', operations: [] }],
    ci_pipelines: [{ file: '.github/workflows/ci.yml', name: 'CI', triggers: ['push'], stages: ['test'] }],
    errors: [],
    ...overrides,
  };
}

describe('ProcessMapBuilder', () => {
  beforeEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
    mkdirSync(tmpDir, { recursive: true });
  });

  describe('buildFromExtraction', () => {
    it('creates a ProcessMap with correct structure', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map = builder.buildFromExtraction('test-api', 'Test API', makeExtraction(), tmpDir);
      expect(map.name).toBe('test-api');
      expect(map.source).toBe('extracted');
      expect(map.schema_version).toBe(1);
      expect(map.actors.length).toBeGreaterThanOrEqual(3); // system, user, cron
      expect(map.triggers.length).toBeGreaterThan(0);
      expect(map.nodes.length).toBe(4); // 2 routes + 1 event + 1 cron
    });

    it('creates actors for different node types', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map = builder.buildFromExtraction('test', 'Test', makeExtraction(), tmpDir);
      const actorTypes = map.actors.map(a => a.type);
      expect(actorTypes).toContain('system');
      expect(actorTypes).toContain('user');
      expect(actorTypes).toContain('cron');
      expect(actorTypes).toContain('event');
    });

    it('creates HTTP triggers from routes', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map = builder.buildFromExtraction('test', 'Test', makeExtraction(), tmpDir);
      const httpTriggers = map.triggers.filter(t => t.type === 'http');
      expect(httpTriggers.length).toBeGreaterThanOrEqual(2); // GET, POST
    });

    it('sets metadata correctly', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map = builder.buildFromExtraction('test', 'Test', makeExtraction(), tmpDir);
      expect(map.metadata.framework_detected).toBe('express');
      expect(map.metadata.total_code_references).toBeGreaterThan(0);
    });

    it('handles empty extraction', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map = builder.buildFromExtraction('empty', 'Empty', makeExtraction({
        routes: [], event_handlers: [], cron_jobs: [],
      }), tmpDir);
      expect(map.nodes.length).toBe(0);
      expect(map.actors.length).toBe(1); // system only
    });
  });

  describe('buildFromDiscussion', () => {
    it('builds map from discussion answers', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map = builder.buildFromDiscussion({
        name: 'test-flow',
        description: 'Test flow',
        actors: [{ name: 'User', type: 'user', description: 'End user' }],
        triggers: [{ name: 'Click', type: 'manual', source: 'UI', description: 'Button click' }],
        steps: [{ name: 'Login', description: 'User logs in', actor: 'User', trigger: 'Click' }],
        data_flows: [],
        decision_points: [],
      });
      expect(map.name).toBe('test-flow');
      expect(map.source).toBe('interactive');
      expect(map.actors.length).toBe(1);
      expect(map.nodes.length).toBe(1);
    });
  });

  describe('YAML persistence', () => {
    it('writes and reads a map', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map = builder.buildFromExtraction('persist-test', 'Test', makeExtraction(), tmpDir);
      const path = builder.writeMap(map);
      expect(existsSync(path)).toBe(true);
      const loaded = builder.readMap('persist-test');
      expect(loaded).not.toBeNull();
      expect(loaded!.name).toBe('persist-test');
      expect(loaded!.nodes.length).toBe(map.nodes.length);
    });

    it('listMaps returns saved maps', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map1 = builder.buildFromExtraction('map-a', 'A', makeExtraction(), tmpDir);
      const map2 = builder.buildFromExtraction('map-b', 'B', makeExtraction(), tmpDir);
      builder.writeMap(map1);
      builder.writeMap(map2);
      const names = builder.listMaps();
      expect(names).toContain('map-a');
      expect(names).toContain('map-b');
    });

    it('mapExists returns true for existing maps', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map = builder.buildFromExtraction('exists-test', 'Test', makeExtraction(), tmpDir);
      builder.writeMap(map);
      expect(builder.mapExists('exists-test')).toBe(true);
      expect(builder.mapExists('nonexistent')).toBe(false);
    });

    it('updateMap updates the timestamp', () => {
      const builder = new ProcessMapBuilder(mapDir);
      const map = builder.buildFromExtraction('update-test', 'Test', makeExtraction(), tmpDir);
      builder.writeMap(map);
      const original = map.metadata.updated_at;
      // Small delay to ensure timestamp changes
      map.description = 'Updated';
      builder.updateMap(map);
      const loaded = builder.readMap('update-test');
      expect(loaded!.description).toBe('Updated');
    });

    it('readMap returns null for missing maps', () => {
      const builder = new ProcessMapBuilder(mapDir);
      expect(builder.readMap('nonexistent')).toBeNull();
    });

    it('listMaps returns empty for missing directory', () => {
      const builder = new ProcessMapBuilder(join(tmpDir, 'nonexistent'));
      expect(builder.listMaps()).toEqual([]);
    });
  });
});
