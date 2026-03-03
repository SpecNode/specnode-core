import { describe, it, expect, beforeEach } from 'vitest';
import { ProcessMapContextInjector } from './ProcessMapContextInjector.js';
import { ProcessMapBuilder } from './ProcessMapBuilder.js';
import type { ExtractionResult } from './types.js';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

const tmpDir = join(os.tmpdir(), 'sn-injector-test-' + Date.now());
const mapDir = join(tmpDir, 'process-maps');

function makeExtraction(): ExtractionResult {
  return {
    framework: 'express',
    routes: [
      { method: 'GET', path: '/users', handler: 'getUsers', file: 'src/api.ts', line: 10, middleware: [] },
    ],
    event_handlers: [],
    cron_jobs: [],
    middleware: [],
    migrations: [],
    ci_pipelines: [],
    errors: [],
  };
}

describe('ProcessMapContextInjector', () => {
  beforeEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
    mkdirSync(tmpDir, { recursive: true });
  });

  it('returns empty XML when no maps exist', () => {
    const builder = new ProcessMapBuilder(mapDir);
    const injector = new ProcessMapContextInjector(builder);
    const result = injector.getProcessContext();
    expect(result.xml).toBe('');
    expect(result.mapCount).toBe(0);
  });

  it('returns XML with process context when maps exist', () => {
    const builder = new ProcessMapBuilder(mapDir);
    const map = builder.buildFromExtraction('test-api', 'Test', makeExtraction(), tmpDir);
    builder.writeMap(map);

    const injector = new ProcessMapContextInjector(builder);
    const result = injector.getProcessContext();
    expect(result.xml).toContain('<process_context>');
    expect(result.xml).toContain('test-api');
    expect(result.xml).toContain('express');
    expect(result.mapCount).toBe(1);
    expect(result.mapsUsed).toContain('test-api');
  });

  it('respects token budget', () => {
    const builder = new ProcessMapBuilder(mapDir);
    // Create multiple maps
    for (let i = 0; i < 5; i++) {
      const map = builder.buildFromExtraction(`map-${i}`, `Map ${i}`, makeExtraction(), tmpDir);
      builder.writeMap(map);
    }

    const injector = new ProcessMapContextInjector(builder);
    // Very small budget
    const result = injector.getProcessContext(50);
    // Should include at most 1-2 maps due to budget
    expect(result.mapCount).toBeLessThanOrEqual(2);
  });

  it('getMapContext returns context for specific map', () => {
    const builder = new ProcessMapBuilder(mapDir);
    const map = builder.buildFromExtraction('specific', 'Specific', makeExtraction(), tmpDir);
    builder.writeMap(map);

    const injector = new ProcessMapContextInjector(builder);
    const result = injector.getMapContext('specific');
    expect(result.xml).toContain('specific');
    expect(result.mapCount).toBe(1);
  });

  it('getMapContext returns empty for missing map', () => {
    const builder = new ProcessMapBuilder(mapDir);
    const injector = new ProcessMapContextInjector(builder);
    const result = injector.getMapContext('nonexistent');
    expect(result.xml).toBe('');
    expect(result.mapCount).toBe(0);
  });

  it('includes actors in XML output', () => {
    const builder = new ProcessMapBuilder(mapDir);
    const map = builder.buildFromExtraction('actors-test', 'Test', makeExtraction(), tmpDir);
    builder.writeMap(map);

    const injector = new ProcessMapContextInjector(builder);
    const result = injector.getProcessContext();
    expect(result.xml).toContain('<actors>');
    expect(result.xml).toContain('System');
  });

  it('includes node information', () => {
    const builder = new ProcessMapBuilder(mapDir);
    const map = builder.buildFromExtraction('nodes-test', 'Test', makeExtraction(), tmpDir);
    builder.writeMap(map);

    const injector = new ProcessMapContextInjector(builder);
    const result = injector.getProcessContext();
    expect(result.xml).toContain('<nodes>');
    expect(result.xml).toContain('GET /users');
    expect(result.nodeCount).toBeGreaterThan(0);
  });
});
