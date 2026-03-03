/**
 * VectorStore.test.ts - Unit tests for VectorStore LanceDB + SQLite fallback.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mkdtempSync, existsSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { VectorStore } from './VectorStore.js';
import { StateManager } from '../StateManager.js';
import type { LLMRouter } from '../connectivity/LLMRouter.js';

const lance = vi.hoisted(() => {
  const table = {
    add: vi.fn(),
    vectorSearch: vi.fn(),
  };
  const db = {
    tableNames: vi.fn(),
    openTable: vi.fn(),
    createTable: vi.fn(),
    dropTable: vi.fn(),
  };
  const connect = vi.fn();
  return { table, db, connect };
});

vi.mock('@lancedb/lancedb', () => ({
  connect: lance.connect,
}));

function buildMocks() {
  const stateManager = {
    getMapperState: vi.fn().mockReturnValue(null),
    setMapperState: vi.fn(),
    getWaveSummaries: vi.fn().mockReturnValue([]),
    getWaveSummaryCount: vi.fn().mockReturnValue(0),
  } as unknown as StateManager;

  const llmRouter = {
    embed: vi.fn().mockResolvedValue({
      embedding: Array(256).fill(0.1),
      dimensions: 256,
      model: 'text-embedding-3-small',
      provider: 'openai',
      latencyMs: 100,
      usage: { tokens: 50 },
    }),
  } as unknown as LLMRouter;

  return { stateManager, llmRouter };
}

describe('VectorStore', () => {
  let stateManager: ReturnType<typeof buildMocks>['stateManager'];
  let llmRouter: ReturnType<typeof buildMocks>['llmRouter'];

  beforeEach(() => {
    vi.clearAllMocks();

    const mocks = buildMocks();
    stateManager = mocks.stateManager;
    llmRouter = mocks.llmRouter;

    lance.connect.mockResolvedValue(lance.db);
    lance.db.tableNames.mockResolvedValue([]);
    lance.db.openTable.mockResolvedValue(lance.table);
    lance.db.createTable.mockResolvedValue(lance.table);
    lance.db.dropTable.mockResolvedValue(undefined);
    lance.table.add.mockResolvedValue(undefined);
    lance.table.vectorSearch.mockReset();
  });

  it('initialize() sets available=false when LanceDB import/connect rejects', async () => {
    lance.connect.mockRejectedValueOnce(new Error('LanceDB not available'));

    const vs = new VectorStore({ vectorDir: '/tmp/test-vector', stateManager, llmRouter });
    await vs.initialize();

    expect(vs.isAvailable()).toBe(false);
  });

  it('initialize() creates vector directory and sets available=true on success', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vector-init-'));
    const vectorDir = join(root, 'vector');

    const vs = new VectorStore({ vectorDir, stateManager, llmRouter });
    expect(existsSync(vectorDir)).toBe(false);

    await vs.initialize();

    expect(vs.isAvailable()).toBe(true);
    expect(existsSync(vectorDir)).toBe(true);

    rmSync(root, { recursive: true, force: true });
  });

  it('query() returns _sqliteFallback() with fallback=true and harmonic scores when unavailable', async () => {
    lance.connect.mockRejectedValueOnce(new Error('LanceDB not available'));
    (stateManager.getWaveSummaries as any).mockReturnValue([
      {
        id: 'sum-1',
        phase_id: 'phase-01',
        wave_index: 0,
        summary_text: 'Wave 0 summary',
        files_changed: null,
        decisions: null,
        errors: null,
        commands_run: null,
        created_at: '2026-02-26T00:00:00Z',
      },
      {
        id: 'sum-2',
        phase_id: 'phase-01',
        wave_index: 1,
        summary_text: 'Wave 1 summary',
        files_changed: null,
        decisions: null,
        errors: null,
        commands_run: null,
        created_at: '2026-02-26T00:01:00Z',
      },
      {
        id: 'sum-3',
        phase_id: 'phase-01',
        wave_index: 2,
        summary_text: 'Wave 2 summary',
        files_changed: null,
        decisions: null,
        errors: null,
        commands_run: null,
        created_at: '2026-02-26T00:02:00Z',
      },
    ]);

    const vs = new VectorStore({ vectorDir: '/tmp/test-vector', stateManager, llmRouter });
    await vs.initialize();

    const results = await vs.query([0.1, 0.2, 0.3], 5);
    expect(results).toHaveLength(3);
    expect(results.every((r) => r.fallback)).toBe(true);
    expect(results[0].score).toBeCloseTo(1.0, 8);
    expect(results[1].score).toBeCloseTo(0.5, 8);
    expect(results[2].score).toBeCloseTo(1 / 3, 8);
  });

  it('rebuild() re-embeds all SQLite rows via LLMRouter.embed()', async () => {
    (stateManager.getWaveSummaries as any).mockReturnValue([
      {
        id: 'sum-1',
        phase_id: 'phase-01',
        wave_index: 0,
        summary_text: 'Wave 0 completed',
        files_changed: null,
        decisions: null,
        errors: null,
        commands_run: null,
        created_at: '2026-02-26T00:00:00Z',
      },
      {
        id: 'sum-2',
        phase_id: 'phase-01',
        wave_index: 1,
        summary_text: 'Wave 1 completed',
        files_changed: null,
        decisions: null,
        errors: null,
        commands_run: null,
        created_at: '2026-02-26T00:01:00Z',
      },
    ]);

    const vs = new VectorStore({ vectorDir: '/tmp/test-vector', stateManager, llmRouter });
    await vs.initialize();

    const result = await vs.rebuild();
    expect(llmRouter.embed).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ rebuilt: 2, skipped: 0 });
  });

  it('dimension mismatch rebuild retries current entry', async () => {
    (stateManager.getMapperState as any)
      .mockImplementationOnce(() => '128')
      .mockImplementationOnce(() => null)
      .mockImplementation(() => null);

    const vs = new VectorStore({ vectorDir: '/tmp/test-vector', stateManager, llmRouter });
    await vs.initialize();

    const rebuildSpy = vi.spyOn(vs, 'rebuild').mockResolvedValue({ rebuilt: 0, skipped: 0 });

    await vs.upsert({
      id: 'sum-retry',
      vector: Array(256).fill(0.2),
      text: 'Needs retry after rebuild',
      phaseId: 'phase-01',
      waveIndex: 0,
      createdAt: '2026-02-26T00:00:00Z',
    });

    expect(rebuildSpy).toHaveBeenCalledOnce();
    expect(lance.db.createTable).toHaveBeenCalledTimes(1);
    const firstRecord = lance.db.createTable.mock.calls[0][1][0];
    expect(firstRecord.id).toBe('sum-retry');
  });

  it('serializes table creation for concurrent upsert calls', async () => {
    let resolveCreate: ((value: unknown) => void) | null = null;
    const createPromise = new Promise((resolve) => {
      resolveCreate = resolve;
    });

    lance.db.createTable.mockReturnValueOnce(createPromise);

    const vs = new VectorStore({ vectorDir: '/tmp/test-vector', stateManager, llmRouter });
    await vs.initialize();

    const p1 = vs.upsert({
      id: 'sum-1',
      vector: [0.1, 0.2],
      text: 'first',
      phaseId: 'phase-01',
      waveIndex: 0,
      createdAt: '2026-02-26T00:00:00Z',
    });

    const p2 = vs.upsert({
      id: 'sum-2',
      vector: [0.1, 0.2],
      text: 'second',
      phaseId: 'phase-01',
      waveIndex: 1,
      createdAt: '2026-02-26T00:01:00Z',
    });

    expect(lance.db.createTable).toHaveBeenCalledTimes(1);
    resolveCreate!(lance.table);
    await Promise.all([p1, p2]);

    expect(lance.db.createTable).toHaveBeenCalledTimes(1);
    expect(lance.table.add).toHaveBeenCalledTimes(1);
    expect(lance.table.add.mock.calls[0][0][0].id).toBe('sum-2');
  });

  it('StateManager.insertWaveSummary persists all wave_summaries columns', () => {
    const root = mkdtempSync(join(tmpdir(), 'wavesummary-'));
    const dbPath = join(root, 'state.db');

    const sm = new StateManager(dbPath);
    sm.initialize();
    sm.createProject('vectorstore-test');
    sm.ensurePhaseExists('phase-11');

    sm.insertWaveSummary({
      id: 'sum-persist',
      phaseId: 'phase-11',
      waveIndex: 2,
      summaryText: 'Compression wave summary',
      filesChanged: ['src/a.ts', 'src/b.ts'],
      decisions: ['Use SQLite source of truth'],
      errors: ['None'],
      commandsRun: ['npx vitest run'],
    });

    const rows = sm.getWaveSummaries('phase-11');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('sum-persist');
    expect(rows[0].phase_id).toBe('phase-11');
    expect(rows[0].wave_index).toBe(2);
    expect(rows[0].summary_text).toBe('Compression wave summary');
    expect(JSON.parse(rows[0].files_changed ?? '[]')).toEqual(['src/a.ts', 'src/b.ts']);
    expect(JSON.parse(rows[0].decisions ?? '[]')).toEqual(['Use SQLite source of truth']);
    expect(JSON.parse(rows[0].errors ?? '[]')).toEqual(['None']);
    expect(JSON.parse(rows[0].commands_run ?? '[]')).toEqual(['npx vitest run']);

    sm.close();
    rmSync(root, { recursive: true, force: true });
  });
});
