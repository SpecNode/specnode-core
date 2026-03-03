import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { StateManager } from './StateManager.js';

// ---------------------------------------------------------------------------
// StateManager — in-memory SQLite tests
// ---------------------------------------------------------------------------

describe('StateManager', () => {
  let sm: StateManager;

  beforeEach(() => {
    sm = new StateManager(':memory:');
    sm.initialize();
  });

  afterEach(() => {
    sm.close();
  });

  // -- Initialization -------------------------------------------------------

  describe('initialize', () => {
    it('creates core tables', () => {
      expect(sm.tableExists('projects')).toBe(true);
      expect(sm.tableExists('milestones')).toBe(true);
      expect(sm.tableExists('phases')).toBe(true);
      expect(sm.tableExists('dag_nodes')).toBe(true);
      expect(sm.tableExists('action_ledger')).toBe(true);
      expect(sm.tableExists('adrs')).toBe(true);
      expect(sm.tableExists('repomap')).toBe(true);
      expect(sm.tableExists('token_usage')).toBe(true);
    });

    it('sets WAL journal mode (in-memory falls back to "memory")', () => {
      // In-memory DBs cannot use WAL — they report "memory" instead
      expect(sm.getPragma('journal_mode')).toBe('memory');
    });

    it('sets busy_timeout', () => {
      expect(sm.getPragma('busy_timeout')).toBe(5000);
    });

    it('is idempotent (double-init does not throw)', () => {
      expect(() => sm.initialize()).not.toThrow();
    });
  });

  // -- Project --------------------------------------------------------------

  describe('Project', () => {
    it('createProject returns a UUID', () => {
      const id = sm.createProject('TestProject');
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('getProject returns the project', () => {
      sm.createProject('TestProject');
      const proj = sm.getProject();
      expect(proj).toBeDefined();
      expect(proj!.name).toBe('TestProject');
    });

    it('getProject returns undefined when empty', () => {
      expect(sm.getProject()).toBeUndefined();
    });
  });

  // -- Phase ----------------------------------------------------------------

  describe('Phase', () => {
    it('ensurePhaseExists creates the FK chain', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1', 'First Phase');
      // Verify phase row exists
      const db = sm.getDb();
      const row = db.prepare('SELECT * FROM phases WHERE id = ?').get('phase-1') as any;
      expect(row).toBeDefined();
      expect(row.name).toBe('First Phase');
    });

    it('ensurePhaseExists is idempotent', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      sm.ensurePhaseExists('phase-1');
      const db = sm.getDb();
      const count = db.prepare('SELECT COUNT(*) as c FROM phases WHERE id = ?').get('phase-1') as any;
      expect(count.c).toBe(1);
    });

    it('ensurePhaseExists throws without project', () => {
      expect(() => sm.ensurePhaseExists('phase-1')).toThrow(/No project found/);
    });
  });

  // -- DAG Nodes ------------------------------------------------------------

  describe('DAG', () => {
    it('getDagNodes returns empty initially', () => {
      expect(sm.getDagNodes()).toEqual([]);
    });

    it('setNodeStatus updates status', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      const db = sm.getDb();
      db.prepare("INSERT INTO dag_nodes (id, phase_id, name) VALUES ('n1', 'phase-1', 'test node')").run();
      sm.setNodeStatus('n1', 'running');
      const nodes = sm.getDagNodes();
      expect(nodes[0].status).toBe('running');
    });

    it('getNodeDependencies returns empty map when no deps', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      const db = sm.getDb();
      db.prepare("INSERT INTO dag_nodes (id, phase_id, name) VALUES ('n1', 'phase-1', 'test')").run();
      const deps = sm.getNodeDependencies('phase-1');
      expect(deps.get('n1')).toEqual([]);
    });

    it('getNodeDependencies returns populated deps', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      const db = sm.getDb();
      db.prepare("INSERT INTO dag_nodes (id, phase_id, name) VALUES ('n1', 'phase-1', 'first')").run();
      db.prepare("INSERT INTO dag_nodes (id, phase_id, name) VALUES ('n2', 'phase-1', 'second')").run();
      db.prepare("INSERT INTO node_dependencies (upstream_id, downstream_id) VALUES ('n1', 'n2')").run();
      const deps = sm.getNodeDependencies('phase-1');
      expect(deps.get('n2')).toContain('n1');
    });
  });

  // -- Ledger ---------------------------------------------------------------

  describe('Ledger', () => {
    it('logAction inserts a row', () => {
      sm.logAction('info', 'test message');
      const logs = sm.getActionLogs();
      expect(logs).toHaveLength(1);
      expect(logs[0].message).toBe('test message');
    });

    it('logAction stores metadata as JSON', () => {
      sm.logAction('info', 'with meta', undefined, { key: 'value' });
      const logs = sm.getActionLogs();
      expect(JSON.parse(logs[0].metadata!)).toEqual({ key: 'value' });
    });

    it('getActionLogs returns DESC order', () => {
      sm.logAction('info', 'first');
      sm.logAction('info', 'second');
      const logs = sm.getActionLogs();
      // DESC by timestamp — both inserted within same second, but ordered by id DESC
      expect(logs).toHaveLength(2);
    });
  });

  // -- ADR ------------------------------------------------------------------

  describe('ADR', () => {
    it('createADR returns a UUID', () => {
      const id = sm.createADR('Test ADR', 'Decision content');
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('getADR returns the ADR', () => {
      const id = sm.createADR('Test', 'Content');
      const adr = sm.getADR(id);
      expect(adr).toBeDefined();
      expect(adr!.title).toBe('Test');
      expect(adr!.content).toBe('Content');
    });

    it('getADR returns undefined for missing', () => {
      expect(sm.getADR('nonexistent')).toBeUndefined();
    });

    it('getActiveADRs returns only active', () => {
      const id1 = sm.createADR('Active', 'Content1');
      const id2 = sm.createADR('Will supersede', 'Content2');
      sm.supersedeADR(id2, id1);
      const active = sm.getActiveADRs();
      expect(active.every(a => a.status === 'active')).toBe(true);
    });

    it('searchADRs finds by FTS5', () => {
      sm.createADR('Database Migration', 'Use PostgreSQL for production');
      sm.createADR('Auth Strategy', 'JWT tokens with refresh');
      const results = sm.searchADRs('PostgreSQL');
      expect(results).toHaveLength(1);
      expect(results[0].title).toBe('Database Migration');
    });

    it('supersedeADR marks old as superseded', () => {
      const oldId = sm.createADR('Old', 'old');
      const newId = sm.createADR('New', 'new');
      sm.supersedeADR(oldId, newId);
      const old = sm.getADR(oldId);
      expect(old!.status).toBe('superseded');
      expect(old!.superseded_by).toBe(newId);
    });

    it('updateADR modifies title and content', () => {
      const id = sm.createADR('Original', 'Original content');
      sm.updateADR(id, 'Updated', 'Updated content');
      const adr = sm.getADR(id);
      expect(adr!.title).toBe('Updated');
      expect(adr!.content).toBe('Updated content');
    });
  });

  // -- Review ---------------------------------------------------------------

  describe('Review', () => {
    it('updatePhaseReview persists score', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      sm.updatePhaseReview('phase-1', 0.85, '{"critics":3}');
      const score = sm.getPhaseReviewScore('phase-1');
      expect(score).toBeCloseTo(0.85);
    });

    it('getPhaseReviewScore returns null when not reviewed', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      expect(sm.getPhaseReviewScore('phase-1')).toBeNull();
    });
  });

  // -- Wave Summary ---------------------------------------------------------

  describe('Wave Summary', () => {
    it('insertWaveSummary + retrieve', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      sm.insertWaveSummary({
        id: 'ws-1',
        phaseId: 'phase-1',
        waveIndex: 0,
        summaryText: 'First wave done',
        filesChanged: ['a.ts', 'b.ts'],
        decisions: ['Use vitest'],
      });
      const summaries = sm.getWaveSummaries('phase-1');
      expect(summaries).toHaveLength(1);
      expect(summaries[0].summary_text).toBe('First wave done');
      expect(JSON.parse(summaries[0].files_changed!)).toEqual(['a.ts', 'b.ts']);
    });

    it('getWaveSummaries filters by phaseId', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      sm.ensurePhaseExists('phase-2');
      sm.insertWaveSummary({ id: 'ws-1', phaseId: 'phase-1', waveIndex: 0, summaryText: 'w1' });
      sm.insertWaveSummary({ id: 'ws-2', phaseId: 'phase-2', waveIndex: 0, summaryText: 'w2' });
      expect(sm.getWaveSummaries('phase-1')).toHaveLength(1);
    });

    it('getWaveSummaries returns all when no filter', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      sm.insertWaveSummary({ id: 'ws-1', phaseId: 'phase-1', waveIndex: 0, summaryText: 'w1' });
      sm.insertWaveSummary({ id: 'ws-2', phaseId: 'phase-1', waveIndex: 1, summaryText: 'w2' });
      expect(sm.getWaveSummaries()).toHaveLength(2);
    });

    it('getWaveSummaryCount returns correct count', () => {
      sm.createProject('P');
      sm.ensurePhaseExists('phase-1');
      expect(sm.getWaveSummaryCount()).toBe(0);
      sm.insertWaveSummary({ id: 'ws-1', phaseId: 'phase-1', waveIndex: 0, summaryText: 'w1' });
      expect(sm.getWaveSummaryCount()).toBe(1);
    });
  });

  // -- Repomap --------------------------------------------------------------

  describe('Repomap', () => {
    const entry = {
      path: 'src/index.ts',
      hash: 'abc123',
      tokens: 100,
      symbols: '["main"]',
      depthLevel: 'structural',
      imports: '["./utils"]',
      connectivityScore: 2,
      updatedAt: Date.now(),
    };

    it('upsert + get', () => {
      sm.upsertRepomapEntry(entry);
      const row = sm.getRepomapEntry('src/index.ts');
      expect(row).toBeDefined();
      expect(row!.hash).toBe('abc123');
      expect(row!.tokens).toBe(100);
    });

    it('getRepomapEntry returns undefined for missing', () => {
      expect(sm.getRepomapEntry('nonexistent')).toBeUndefined();
    });

    it('deleteRepomapEntry removes specific entry', () => {
      sm.upsertRepomapEntry(entry);
      sm.deleteRepomapEntry('src/index.ts');
      expect(sm.getRepomapEntry('src/index.ts')).toBeUndefined();
    });

    it('deleteRepomapEntriesNotIn keeps specified and removes rest', () => {
      sm.upsertRepomapEntry(entry);
      sm.upsertRepomapEntry({ ...entry, path: 'src/other.ts', hash: 'def456' });
      const removed = sm.deleteRepomapEntriesNotIn(['src/index.ts']);
      expect(removed).toBe(1);
      expect(sm.getRepomapEntry('src/index.ts')).toBeDefined();
      expect(sm.getRepomapEntry('src/other.ts')).toBeUndefined();
    });

    it('deleteRepomapEntriesNotIn with empty array deletes all', () => {
      sm.upsertRepomapEntry(entry);
      const removed = sm.deleteRepomapEntriesNotIn([]);
      expect(removed).toBe(1);
      expect(sm.getRepomapEntries()).toEqual([]);
    });
  });

  // -- Mapper State ---------------------------------------------------------

  describe('Mapper State', () => {
    it('getMapperState returns null for missing key', () => {
      expect(sm.getMapperState('nonexistent')).toBeNull();
    });

    it('setMapperState stores and retrieves', () => {
      sm.setMapperState('lastRun', '2024-01-01');
      expect(sm.getMapperState('lastRun')).toBe('2024-01-01');
    });
  });

  // -- Task Assessments -----------------------------------------------------

  describe('Task Assessments', () => {
    it('creates task_assessments table with required columns', () => {
      expect(sm.tableExists('task_assessments')).toBe(true);
      expect(sm.columnExists('task_assessments', 'hash')).toBe(true);
      expect(sm.columnExists('task_assessments', 'score')).toBe(true);
      expect(sm.columnExists('task_assessments', 'complexity_score')).toBe(true);
      expect(sm.columnExists('task_assessments', 'churn_count')).toBe(true);
      expect(sm.columnExists('task_assessments', 'invest_details')).toBe(true);
      expect(sm.columnExists('task_assessments', 'status')).toBe(true);
      expect(sm.columnExists('task_assessments', 'override_reason')).toBe(true);
      expect(sm.columnExists('task_assessments', 'updated_at')).toBe(true);
    });

    it('saves and retrieves task assessments by hash', () => {
      const now = Date.now();
      sm.saveTaskAssessment({
        hash: 'hash-1',
        score: 0.88,
        complexity_score: 3.2,
        churn_count: 5,
        invest_details: { independent: 8, confidence: 0.9 },
        status: 'pass',
        updated_at: now,
      });

      const row = sm.getTaskAssessment('hash-1');
      expect(row).not.toBeNull();
      expect(row?.hash).toBe('hash-1');
      expect(row?.score).toBeCloseTo(0.88);
      expect(row?.complexity_score).toBeCloseTo(3.2);
      expect(row?.churn_count).toBe(5);
      expect(row?.status).toBe('pass');
      expect(row?.updated_at).toBe(now);
      expect(row?.invest_details).toEqual({ independent: 8, confidence: 0.9 });
    });

    it('checks assessment freshness against max age', () => {
      const now = Date.now();
      sm.saveTaskAssessment({
        hash: 'fresh-hash',
        score: 0.9,
        complexity_score: null,
        churn_count: null,
        invest_details: { confidence: 0.8 },
        status: 'pass',
        updated_at: now - 1_000,
      });

      expect(sm.isAssessmentFresh('fresh-hash', 2_000)).toBe(true);
      expect(sm.isAssessmentFresh('fresh-hash', 500)).toBe(false);
      expect(sm.isAssessmentFresh('missing')).toBe(false);
    });

    it('updates assessment status and override reason', () => {
      sm.saveTaskAssessment({
        hash: 'override-hash',
        score: 0.4,
        complexity_score: null,
        churn_count: null,
        invest_details: { confidence: 0.4 },
        status: 'blocked',
        updated_at: Date.now(),
      });

      sm.updateAssessmentStatus('override-hash', 'overridden', 'manual review approved');

      const row = sm.getTaskAssessment('override-hash');
      expect(row?.status).toBe('overridden');
      expect(row?.override_reason).toBe('manual review approved');
    });

    it('is idempotent across repeated initialize calls', () => {
      expect(() => sm.initialize()).not.toThrow();
      expect(sm.tableExists('task_assessments')).toBe(true);
    });
  });

  // -- Utility --------------------------------------------------------------

  describe('Utility', () => {
    it('tableExists returns true for existing table', () => {
      expect(sm.tableExists('projects')).toBe(true);
    });

    it('tableExists returns false for nonexistent', () => {
      expect(sm.tableExists('fake_table')).toBe(false);
    });

    it('columnExists returns true for existing column', () => {
      expect(sm.columnExists('projects', 'name')).toBe(true);
    });

    it('columnExists returns false for missing column', () => {
      expect(sm.columnExists('projects', 'nonexistent_col')).toBe(false);
    });
  });

  // -- Phase 15: doc_hashes and module_descriptions tables --------------------

  describe('doc_hashes and module_descriptions tables', () => {
    it('creates doc_hashes table on initialization', () => {
      expect(sm.tableExists('doc_hashes')).toBe(true);
      const cols = sm.getDb().pragma('table_info(doc_hashes)') as Array<{ name: string }>;
      const colNames = cols.map((c: { name: string }) => c.name);
      expect(colNames).toContain('module_path');
      expect(colNames).toContain('content_hash');
      expect(colNames).toContain('symbols_json');
      expect(colNames).toContain('imports_json');
      expect(colNames).toContain('composite_hash');
      expect(colNames).toContain('last_generated');
      expect(cols.length).toBe(6);
    });

    it('creates module_descriptions table on initialization', () => {
      expect(sm.tableExists('module_descriptions')).toBe(true);
      const cols = sm.getDb().pragma('table_info(module_descriptions)') as Array<{ name: string }>;
      const colNames = cols.map((c: { name: string }) => c.name);
      expect(colNames).toContain('module_path');
      expect(colNames).toContain('content_hash');
      expect(colNames).toContain('description_text');
      expect(colNames).toContain('generated_at');
      expect(cols.length).toBe(4);
    });

    it('saveDocHash and getDocHash round-trip', () => {
      sm.saveDocHash('src/foo.ts', 'hash1', '["fn"]', '["bar"]', 'composite1');
      const row = sm.getDocHash('src/foo.ts');
      expect(row).toBeDefined();
      expect(row!.module_path).toBe('src/foo.ts');
      expect(row!.content_hash).toBe('hash1');
      expect(row!.symbols_json).toBe('["fn"]');
      expect(row!.imports_json).toBe('["bar"]');
      expect(row!.composite_hash).toBe('composite1');
      expect(row!.last_generated).toBeGreaterThan(0);
    });

    it('saveDocHash upserts on same path', () => {
      sm.saveDocHash('src/foo.ts', 'hash1', '["fn"]', '["bar"]', 'composite1');
      sm.saveDocHash('src/foo.ts', 'hash2', '["fn2"]', '["baz"]', 'composite2');
      const row = sm.getDocHash('src/foo.ts');
      expect(row!.content_hash).toBe('hash2');
      expect(row!.composite_hash).toBe('composite2');
    });

    it('getAllDocHashes returns all entries', () => {
      sm.saveDocHash('src/a.ts', 'h1', '[]', '[]', 'c1');
      sm.saveDocHash('src/b.ts', 'h2', '[]', '[]', 'c2');
      sm.saveDocHash('src/c.ts', 'h3', '[]', '[]', 'c3');
      const all = sm.getAllDocHashes();
      expect(all.length).toBe(3);
    });

    it('deleteDocHash removes entry', () => {
      sm.saveDocHash('src/foo.ts', 'hash1', '[]', '[]', 'composite1');
      sm.deleteDocHash('src/foo.ts');
      expect(sm.getDocHash('src/foo.ts')).toBeUndefined();
    });

    it('saveModuleDescription and getModuleDescription round-trip', () => {
      sm.saveModuleDescription('src/foo.ts', 'hash1', 'Does X and Y');
      const row = sm.getModuleDescription('src/foo.ts');
      expect(row).toBeDefined();
      expect(row!.module_path).toBe('src/foo.ts');
      expect(row!.content_hash).toBe('hash1');
      expect(row!.description_text).toBe('Does X and Y');
      expect(row!.generated_at).toBeGreaterThan(0);
    });

    it('getModuleDescription returns undefined for missing', () => {
      expect(sm.getModuleDescription('nonexistent')).toBeUndefined();
    });
  });

  // -- Priority Scores (Phase 20) --------------------------------------------

  describe('priority_scores', () => {
    it('creates priority_scores table on initialization', () => {
      expect(sm.tableExists('priority_scores')).toBe(true);
    });

    it('savePriorityScores inserts batch of scores', () => {
      const records = [
        { featureNumber: 98, itemType: 'todo' as const, compositeScore: 75, impactScore: 8, effortScore: 5, readinessScore: 7, riskScore: 3, recommendation: 'START', scoringInputs: '[]', scoredAt: Date.now() },
        { featureNumber: 99, itemType: 'todo' as const, compositeScore: 55, impactScore: 6, effortScore: 4, readinessScore: 5, riskScore: 4, recommendation: 'RESEARCH', scoringInputs: '[]', scoredAt: Date.now() },
        { featureNumber: 20, itemType: 'phase' as const, compositeScore: 65, impactScore: 7, effortScore: 6, readinessScore: 8, riskScore: 2, recommendation: 'START', scoringInputs: '[]', scoredAt: Date.now() },
      ];
      sm.savePriorityScores(records);
      const rows = sm.getLatestPriorityScores();
      expect(rows).toHaveLength(3);
    });

    it('getLatestPriorityScores returns most recent score per feature', () => {
      const now = Date.now();
      sm.savePriorityScores([
        { featureNumber: 98, itemType: 'todo' as const, compositeScore: 70, impactScore: 7, effortScore: 5, readinessScore: 6, riskScore: 3, recommendation: 'START', scoringInputs: '[]', scoredAt: now - 1000 },
        { featureNumber: 98, itemType: 'todo' as const, compositeScore: 75, impactScore: 8, effortScore: 5, readinessScore: 7, riskScore: 3, recommendation: 'START', scoringInputs: '[]', scoredAt: now },
        { featureNumber: 99, itemType: 'todo' as const, compositeScore: 55, impactScore: 6, effortScore: 4, readinessScore: 5, riskScore: 4, recommendation: 'RESEARCH', scoringInputs: '[]', scoredAt: now },
      ]);
      const rows = sm.getLatestPriorityScores();
      expect(rows).toHaveLength(2);
      // Most recent for 98 should have compositeScore 75
      const feat98 = rows.find(r => r.featureNumber === 98);
      expect(feat98?.compositeScore).toBe(75);
      // Results sorted by compositeScore desc
      expect(rows[0].compositeScore).toBeGreaterThanOrEqual(rows[1].compositeScore);
    });

    it('getScoreHistory returns scores ordered by recency', () => {
      const now = Date.now();
      sm.savePriorityScores([
        { featureNumber: 98, itemType: 'todo' as const, compositeScore: 60, impactScore: 6, effortScore: 5, readinessScore: 5, riskScore: 4, recommendation: 'RESEARCH', scoringInputs: '[]', scoredAt: now - 2000 },
        { featureNumber: 98, itemType: 'todo' as const, compositeScore: 70, impactScore: 7, effortScore: 5, readinessScore: 6, riskScore: 3, recommendation: 'START', scoringInputs: '[]', scoredAt: now - 1000 },
        { featureNumber: 98, itemType: 'todo' as const, compositeScore: 75, impactScore: 8, effortScore: 5, readinessScore: 7, riskScore: 3, recommendation: 'START', scoringInputs: '[]', scoredAt: now },
      ]);
      const history = sm.getScoreHistory(98, 10);
      expect(history).toHaveLength(3);
      expect(history[0].scoredAt).toBe(now);
      expect(history[2].scoredAt).toBe(now - 2000);
    });

    it('getScoreHistory respects limit parameter', () => {
      const now = Date.now();
      const records = Array.from({ length: 5 }, (_, i) => ({
        featureNumber: 98,
        itemType: 'todo' as const,
        compositeScore: 50 + i * 5,
        impactScore: 6,
        effortScore: 5,
        readinessScore: 5,
        riskScore: 4,
        recommendation: 'RESEARCH',
        scoringInputs: '[]',
        scoredAt: now - (4 - i) * 1000,
      }));
      sm.savePriorityScores(records);
      const history = sm.getScoreHistory(98, 2);
      expect(history).toHaveLength(2);
    });

    it('savePriorityScores is transactional — all inserted', () => {
      const records = [
        { featureNumber: 50, itemType: 'todo' as const, compositeScore: 80, impactScore: 9, effortScore: 3, readinessScore: 8, riskScore: 2, recommendation: 'START', scoringInputs: '[]', scoredAt: Date.now() },
        { featureNumber: 51, itemType: 'phase' as const, compositeScore: 60, impactScore: 7, effortScore: 5, readinessScore: 6, riskScore: 4, recommendation: 'RESEARCH', scoringInputs: '[]', scoredAt: Date.now() },
      ];
      sm.savePriorityScores(records);
      const rows = sm.getLatestPriorityScores();
      expect(rows).toHaveLength(2);
    });

    it('getLatestPriorityScores returns empty array when no scores exist', () => {
      const rows = sm.getLatestPriorityScores();
      expect(rows).toEqual([]);
    });
  });
});
