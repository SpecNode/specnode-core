import Database from 'better-sqlite3';
import { SCHEMA } from './schema.js';
import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import type { HealthSnapshotRow } from './pulse/types.js';
import type { Bug, BugRow, BugTimelineEvent, BugTimelineRow, BugStats, BugFilters, BugSeverity, BugCategory, BugStatus } from './quality/types.js';
import { BUG_ID_PREFIX, BUG_ID_PAD_WIDTH } from './quality/types.js';

export interface Project {
  id: string;
  name: string;
  created_at: string;
}

export interface RepomapRow {
  path: string;
  hash: string;
  tokens: number;
  symbols: string | null;
  depth_level: string;
  imports: string | null;
  connectivity_score: number;
  updated_at: number;
}

export interface DagNode {
  id: string;
  phase_id: string;
  name: string;
  status: 'pending' | 'running' | 'success' | 'failed';
  validation_cmd?: string;
  retry_count: number;
  node_type: 'test' | 'implementation' | 'manual_confirmation' | 'mcp_tool';
  command?: string;
  expected_output?: string;
  // Immutable post-persist — no UPDATE path exists (INTENT-03)
  readonly abstract?: string;
}

export interface ActionLog {
  id: number;
  timestamp: string;
  node_id?: string;
  level: string;
  message: string;
  metadata?: string;
}

export interface ADR {
  id: string;
  title: string;
  content: string;
  status: 'active' | 'superseded';
  superseded_by: string | null;
  created_at: string;
  updated_at: string;
}

export type TaskAssessmentStatus = 'pass' | 'blocked' | 'audit_required' | 'overridden';

export interface TaskAssessmentRecord {
  hash: string;
  score: number;
  complexity_score: number | null;
  churn_count: number | null;
  invest_details: Record<string, unknown>;
  status: TaskAssessmentStatus;
  updated_at: number;
  override_reason?: string | null;
}

export interface PhaseLesson {
  id: number;
  phase_number: number;
  phase_slug: string;
  title: string;
  title_hash: string;
  category: 'process' | 'technical' | 'estimation';
  severity: 'critical' | 'important' | 'minor';
  context: string;
  lesson: string;
  tags: string[];
  created_at: number;
}

export interface EstimationCalibration {
  id: number;
  phase_number: number;
  phase_slug: string;
  dimension: 'plans' | 'files' | 'budget' | 'duration';
  predicted: number;
  actual: number;
  accuracy: number;
  created_at: number;
}

export interface StateEvents {
  'phase:transition': { phase_number: number; new_status: string; slug: string };
  'lesson:added': { lesson_id: number; phase_number: number; phase_slug: string; title: string };
  'bug:created': { bug_id: string; title: string; severity: string };
  'bug:resolved': { bug_id: string; resolution: string };
}

export class StateManager {
  private db: Database.Database;
  /** Event emitter for state mutation notifications. Consumers (e.g., SyncBus) subscribe via this property. */
  public readonly events = new EventEmitter();

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('busy_timeout = 5000');
  }

  initialize() {
    this.db.exec(SCHEMA);
    this._migrateExistingDb();
  }

  private _migrateExistingDb() {
    // Migrate dag_nodes: add node_type, command, expected_output if missing
    const cols = this.db.pragma('table_info(dag_nodes)') as Array<{ name: string }>;
    const colNames = cols.map((c) => c.name);
    if (!colNames.includes('node_type')) {
      this.db.exec("ALTER TABLE dag_nodes ADD COLUMN node_type TEXT NOT NULL DEFAULT 'implementation'");
    }
    if (!colNames.includes('command')) {
      this.db.exec('ALTER TABLE dag_nodes ADD COLUMN command TEXT');
    }
    if (!colNames.includes('expected_output')) {
      this.db.exec('ALTER TABLE dag_nodes ADD COLUMN expected_output TEXT');
    }
    if (!colNames.includes('abstract')) {
      this.db.exec('ALTER TABLE dag_nodes ADD COLUMN abstract TEXT');
    }

    // Migrate repomap: add connectivity_score if missing
    const repomapCols = this.db.pragma('table_info(repomap)') as Array<{ name: string }>;
    const repomapColNames = repomapCols.map((c) => c.name);
    if (repomapCols.length > 0 && !repomapColNames.includes('connectivity_score')) {
      this.db.exec('ALTER TABLE repomap ADD COLUMN connectivity_score INTEGER NOT NULL DEFAULT 0');
    }

    // Migrate mcp_usage: create table if it does not exist (for existing databases)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS mcp_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        node_id TEXT,
        server_name TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        latency_ms INTEGER,
        success INTEGER NOT NULL DEFAULT 1,
        error_message TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Migrate wave_summaries: create table if it does not exist (for existing databases)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS wave_summaries (
        id TEXT PRIMARY KEY,
        phase_id TEXT NOT NULL,
        wave_index INTEGER NOT NULL,
        summary_text TEXT NOT NULL,
        files_changed TEXT,
        decisions TEXT,
        errors TEXT,
        commands_run TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (phase_id) REFERENCES phases(id)
      )
    `);

    // Migrate task_assessments: create table if it does not exist (for existing databases)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS task_assessments (
        hash TEXT PRIMARY KEY,
        score REAL NOT NULL,
        complexity_score REAL,
        churn_count INTEGER,
        invest_details TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pass',
        override_reason TEXT,
        updated_at INTEGER NOT NULL
      )
    `);

    const taskAssessmentCols = this.db.pragma('table_info(task_assessments)') as Array<{ name: string }>;
    const taskAssessmentColNames = taskAssessmentCols.map((c) => c.name);
    if (taskAssessmentCols.length > 0 && !taskAssessmentColNames.includes('complexity_score')) {
      this.db.exec('ALTER TABLE task_assessments ADD COLUMN complexity_score REAL');
    }
    if (taskAssessmentCols.length > 0 && !taskAssessmentColNames.includes('churn_count')) {
      this.db.exec('ALTER TABLE task_assessments ADD COLUMN churn_count INTEGER');
    }
    if (taskAssessmentCols.length > 0 && !taskAssessmentColNames.includes('status')) {
      this.db.exec("ALTER TABLE task_assessments ADD COLUMN status TEXT NOT NULL DEFAULT 'pass'");
    }
    if (taskAssessmentCols.length > 0 && !taskAssessmentColNames.includes('override_reason')) {
      this.db.exec('ALTER TABLE task_assessments ADD COLUMN override_reason TEXT');
    }
    if (taskAssessmentCols.length > 0 && !taskAssessmentColNames.includes('updated_at')) {
      this.db.exec(`ALTER TABLE task_assessments ADD COLUMN updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)`);
    }

    // Migrate phases: add tightness_score, review_metadata if missing
    const phasesCols = this.db.pragma('table_info(phases)') as Array<{ name: string }>;
    const phasesColNames = phasesCols.map((c) => c.name);
    if (phasesCols.length > 0 && !phasesColNames.includes('tightness_score')) {
      this.db.exec('ALTER TABLE phases ADD COLUMN tightness_score REAL');
    }
    if (phasesCols.length > 0 && !phasesColNames.includes('review_metadata')) {
      this.db.exec('ALTER TABLE phases ADD COLUMN review_metadata TEXT');
    }

    // Migrate doc_hashes: create table if it does not exist (Phase 15 — documentation)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS doc_hashes (
        module_path TEXT PRIMARY KEY,
        content_hash TEXT NOT NULL,
        symbols_json TEXT NOT NULL,
        imports_json TEXT NOT NULL,
        composite_hash TEXT NOT NULL,
        last_generated INTEGER NOT NULL
      )
    `);

    // Migrate module_descriptions: create table if it does not exist (Phase 15 — documentation)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS module_descriptions (
        module_path TEXT PRIMARY KEY,
        content_hash TEXT NOT NULL,
        description_text TEXT NOT NULL,
        generated_at INTEGER NOT NULL
      )
    `);

    // Migrate priority_scores: create table if it does not exist (Phase 20 — priority scorer)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS priority_scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        feature_number INTEGER NOT NULL,
        item_type TEXT NOT NULL,
        composite_score REAL NOT NULL,
        impact_score REAL NOT NULL,
        effort_score REAL NOT NULL,
        readiness_score REAL NOT NULL,
        risk_score REAL NOT NULL,
        recommendation TEXT NOT NULL,
        scoring_inputs TEXT,
        scored_at INTEGER NOT NULL
      )
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_priority_scores_scored_at ON priority_scores(scored_at)
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_priority_scores_feature ON priority_scores(feature_number, scored_at)
    `);

    // Migrate phase_lessons: create table if it does not exist (Phase 19 — learning loop)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS phase_lessons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phase_number INTEGER NOT NULL,
        phase_slug TEXT NOT NULL,
        title TEXT NOT NULL,
        title_hash TEXT NOT NULL,
        category TEXT NOT NULL CHECK(category IN ('process', 'technical', 'estimation')),
        severity TEXT NOT NULL CHECK(severity IN ('critical', 'important', 'minor')),
        context TEXT NOT NULL,
        lesson TEXT NOT NULL,
        tags TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        UNIQUE(phase_number, title_hash)
      )
    `);

    // Migrate estimation_calibration: create table if it does not exist (Phase 19 — learning loop)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS estimation_calibration (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phase_number INTEGER NOT NULL,
        phase_slug TEXT NOT NULL,
        dimension TEXT NOT NULL CHECK(dimension IN ('plans', 'files', 'budget', 'duration')),
        predicted REAL NOT NULL,
        actual REAL NOT NULL,
        accuracy REAL NOT NULL,
        created_at INTEGER NOT NULL,
        UNIQUE(phase_number, dimension)
      )
    `);

    // Migrate health_snapshots: create table if it does not exist (Phase 21 — Pulse Dashboard)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS health_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phase_number INTEGER,
        milestone TEXT NOT NULL,
        composite_score REAL NOT NULL,
        rating_band TEXT NOT NULL,
        metrics_json TEXT NOT NULL,
        captured_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    // Migrate risk_assessments: create table if it does not exist (Phase 22 — Risk Gate)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS risk_assessments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phase_number INTEGER NOT NULL,
        phase_slug TEXT NOT NULL,
        composite_score REAL NOT NULL,
        composite_rating TEXT NOT NULL,
        dimensions_json TEXT NOT NULL,
        gate_status TEXT NOT NULL,
        mitigations_json TEXT NOT NULL,
        assessed_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_risk_assessments_phase ON risk_assessments(phase_number, assessed_at)
    `);

    // Migrate risk_gate_bypasses: create table if it does not exist (Phase 22 — Risk Gate)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS risk_gate_bypasses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phase_number INTEGER NOT NULL,
        composite_score REAL NOT NULL,
        reason TEXT NOT NULL,
        bypassed_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    // Migrate phase_lifecycle: create table if it does not exist (Phase 24 — Mode Enforcement)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS phase_lifecycle (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phase_number INTEGER NOT NULL,
        mode TEXT NOT NULL,
        triggered_by TEXT NOT NULL,
        metadata TEXT,
        transitioned_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    // Migrate skipped_modes: create table if it does not exist (Phase 24 — Mode Enforcement)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS skipped_modes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phase_number INTEGER NOT NULL,
        skipped_mode TEXT NOT NULL,
        command TEXT NOT NULL,
        reason TEXT NOT NULL,
        skipped_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    // Migrate process_workflows: create table if it does not exist (Phase 26 — Process Builder)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS process_workflows (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'pending',
        step_count INTEGER NOT NULL DEFAULT 0,
        completed_count INTEGER NOT NULL DEFAULT 0,
        manifest_path TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    // Migrate bugs: create table if it does not exist (Phase 34 — Bug Hunter)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS bugs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        severity TEXT NOT NULL CHECK(severity IN ('critical', 'major', 'minor', 'cosmetic')),
        priority TEXT NOT NULL CHECK(priority IN ('critical', 'high', 'medium', 'low')),
        category TEXT NOT NULL CHECK(category IN ('integration', 'test-gap', 'spec-ambiguity', 'regression', 'edge-case', 'estimation', 'tooling', 'performance')),
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'investigating', 'resolved', 'wont-fix')),
        source_phase INTEGER,
        source_criterion TEXT,
        source_file TEXT,
        affects TEXT DEFAULT '[]',
        milestone TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        root_cause TEXT,
        fix_approach TEXT,
        regression_guard TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        resolved_at INTEGER,
        resolved_by_phase INTEGER,
        resolved_by_commit TEXT
      )
    `);

    // Migrate bug_timeline: create table if it does not exist (Phase 34 — Bug Hunter)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS bug_timeline (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bug_id TEXT NOT NULL,
        event TEXT NOT NULL,
        actor TEXT NOT NULL DEFAULT 'system',
        created_at INTEGER NOT NULL,
        FOREIGN KEY (bug_id) REFERENCES bugs(id)
      )
    `);

    // Bug Hunter indexes
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_bugs_status ON bugs(status);
      CREATE INDEX IF NOT EXISTS idx_bugs_severity ON bugs(severity);
      CREATE INDEX IF NOT EXISTS idx_bugs_milestone ON bugs(milestone);
      CREATE INDEX IF NOT EXISTS idx_bugs_source ON bugs(source_phase, source_criterion);
      CREATE INDEX IF NOT EXISTS idx_bug_timeline_bug_id ON bug_timeline(bug_id);
    `);

    // Migrate yolo_telemetry: create table if it does not exist (Phase 32 — YOLO Cost & Telemetry)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS yolo_telemetry (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        phase_number INTEGER NOT NULL,
        phase_name TEXT NOT NULL,
        wave_index INTEGER NOT NULL,
        model TEXT NOT NULL,
        input_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd REAL NOT NULL DEFAULT 0,
        wall_time_ms INTEGER NOT NULL DEFAULT 0,
        completed_at INTEGER NOT NULL
      )
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_yolo_telemetry_run_id ON yolo_telemetry(run_id);
      CREATE INDEX IF NOT EXISTS idx_yolo_telemetry_phase ON yolo_telemetry(phase_number, completed_at);
    `);

    // Migrate phase_archive: create table if it does not exist (Phase 36 — Archive Indexer)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS phase_archive (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phase_number REAL NOT NULL,
        slug TEXT NOT NULL,
        milestone TEXT NOT NULL,
        shipped_date TEXT,
        test_count INTEGER NOT NULL DEFAULT 0,
        files_changed INTEGER NOT NULL DEFAULT 0,
        verification_status TEXT NOT NULL DEFAULT 'unknown',
        bom_compliance REAL NOT NULL DEFAULT 0,
        summary_json TEXT,
        indexed_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(phase_number, milestone)
      )
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_phase_archive_milestone ON phase_archive(milestone);
    `);

    // Migrate vector_metadata: create table if it does not exist (Phase 35 — Semantic Memory)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS vector_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    // Migrate content_chunks: create table if it does not exist (Phase 35 — Semantic Memory)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS content_chunks (
        id TEXT PRIMARY KEY,
        source_file TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        content_type TEXT NOT NULL,
        phase_number INTEGER NOT NULL DEFAULT 0,
        milestone TEXT NOT NULL DEFAULT '',
        chunk_count INTEGER NOT NULL DEFAULT 1,
        frozen INTEGER NOT NULL DEFAULT 0,
        indexed_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);

    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_content_chunks_source ON content_chunks(source_file);
      CREATE INDEX IF NOT EXISTS idx_content_chunks_hash ON content_chunks(content_hash);
    `);
  }

  createProject(name: string): string {
    const id = randomUUID();
    this.db.prepare('INSERT INTO projects (id, name) VALUES (?, ?)').run(id, name);
    return id;
  }

  getProject(): Project | undefined {
    return this.db.prepare('SELECT * FROM projects LIMIT 1').get() as Project | undefined;
  }

  getPhases(): Array<{ id: string; milestone_id: string; name: string; status: string; tightness_score: number | null; review_metadata: string | null }> {
    return this.db.prepare('SELECT * FROM phases ORDER BY id').all() as Array<{ id: string; milestone_id: string; name: string; status: string; tightness_score: number | null; review_metadata: string | null }>;
  }

  getMilestones(): Array<{ id: string; project_id: string; name: string; status: string }> {
    return this.db.prepare('SELECT * FROM milestones ORDER BY id').all() as Array<{ id: string; project_id: string; name: string; status: string }>;
  }

  /**
   * Ensures the FK chain (projects -> milestones -> phases) exists for the given phaseId.
   * Uses INSERT OR IGNORE to be idempotent — safe to call multiple times.
   * Must be called INSIDE a transaction when used with dag_nodes INSERT.
   */
  ensurePhaseExists(phaseId: string, phaseName?: string): void {
    const phaseRow = this.db.prepare('SELECT id FROM phases WHERE id = ?').get(phaseId);
    if (phaseRow) return; // Already exists

    const project = this.getProject();
    if (!project) {
      throw new Error('[StateManager] No project found. Run "sn project init" first.');
    }

    // Upsert milestone for this project (one default milestone per project)
    const milestoneId = `milestone-${project.id}`;
    this.db.prepare(
      'INSERT OR IGNORE INTO milestones (id, project_id, name) VALUES (?, ?, ?)'
    ).run(milestoneId, project.id, 'Default Milestone');

    // Upsert phase
    this.db.prepare(
      'INSERT OR IGNORE INTO phases (id, milestone_id, name) VALUES (?, ?, ?)'
    ).run(phaseId, milestoneId, phaseName ?? phaseId);
  }

  getDagNodes(): DagNode[] {
    return this.db.prepare('SELECT * FROM dag_nodes').all() as DagNode[];
  }

  /**
   * Returns a map of nodeId -> array of upstream dependency IDs for all nodes in a phase.
   * Used by the run command to reconstruct wave groupings from the locked DAG.
   */
  getNodeDependencies(phaseId: string): Map<string, string[]> {
    const nodes = this.getDagNodes().filter(n => n.phase_id === phaseId);
    const depMap = new Map<string, string[]>();

    if (nodes.length === 0) return depMap;

    const nodeIds = new Set(nodes.map(n => n.id));
    for (const node of nodes) {
      depMap.set(node.id, []);
    }

    const placeholders = nodes.map(() => '?').join(',');
    const rows = this.db.prepare(
      `SELECT upstream_id, downstream_id FROM node_dependencies
       WHERE downstream_id IN (${placeholders})`,
    ).all(...nodes.map(n => n.id)) as Array<{ upstream_id: string; downstream_id: string }>;

    for (const row of rows) {
      if (nodeIds.has(row.upstream_id) && nodeIds.has(row.downstream_id)) {
        depMap.get(row.downstream_id)!.push(row.upstream_id);
      }
    }

    return depMap;
  }

  setNodeStatus(id: string, status: DagNode['status']) {
    this.db.prepare('UPDATE dag_nodes SET status = ? WHERE id = ?').run(status, id);
    this.logAction('info', `Status for node ${id} set to ${status}`, id);
  }

  logAction(level: string, message: string, nodeId?: string, metadata?: any) {
    this.db.prepare('INSERT INTO action_ledger (node_id, level, message, metadata) VALUES (?, ?, ?, ?)')
      .run(nodeId || null, level, message, metadata ? JSON.stringify(metadata) : null);
  }

  getActionLogs(): ActionLog[] {
    return this.db.prepare('SELECT * FROM action_ledger ORDER BY timestamp DESC').all() as ActionLog[];
  }

  // --- ADR methods ---

  createADR(title: string, content: string): string {
    const id = randomUUID();
    this.db.prepare(
      'INSERT INTO adrs (id, title, content) VALUES (?, ?, ?)'
    ).run(id, title, content);
    return id;
  }

  getADR(id: string): ADR | undefined {
    return this.db.prepare('SELECT * FROM adrs WHERE id = ?').get(id) as ADR | undefined;
  }

  getActiveADRs(): ADR[] {
    return this.db.prepare("SELECT * FROM adrs WHERE status = 'active' ORDER BY created_at DESC").all() as ADR[];
  }

  searchADRs(query: string): ADR[] {
    return this.db.prepare(
      `SELECT adrs.* FROM adrs
       WHERE adrs.rowid IN (
         SELECT rowid FROM adrs_fts
         WHERE adrs_fts MATCH ?
         ORDER BY rank
       )`
    ).all(query) as ADR[];
  }

  supersedeADR(oldId: string, newId: string): void {
    this.db.prepare(
      "UPDATE adrs SET status = 'superseded', superseded_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
    ).run(newId, oldId);
  }

  updateADR(id: string, title: string, content: string): void {
    this.db.prepare(
      'UPDATE adrs SET title = ?, content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
    ).run(title, content, id);
  }

  // --- End ADR methods ---

  // --- Peer Review methods ---

  /**
   * Persists peer review results to the phases table.
   * Updates tightness_score and review_metadata for an existing phase.
   */
  updatePhaseReview(phaseId: string, tightnessScore: number, reviewMetadata: string): void {
    this.db.prepare(
      'UPDATE phases SET tightness_score = ?, review_metadata = ? WHERE id = ?'
    ).run(tightnessScore, reviewMetadata, phaseId);
  }

  /**
   * Returns the tightness_score for a phase, or null if not yet reviewed.
   */
  getPhaseReviewScore(phaseId: string): number | null {
    const row = this.db.prepare(
      'SELECT tightness_score FROM phases WHERE id = ?'
    ).get(phaseId) as { tightness_score: number | null } | undefined;
    return row?.tightness_score ?? null;
  }

  // --- End Peer Review methods ---

  // --- Wave Summary methods ---

  insertWaveSummary(entry: {
    id: string;
    phaseId: string;
    waveIndex: number;
    summaryText: string;
    filesChanged?: string[];
    decisions?: string[];
    errors?: string[];
    commandsRun?: string[];
  }): void {
    this.db.prepare(
      `INSERT OR REPLACE INTO wave_summaries (id, phase_id, wave_index, summary_text, files_changed, decisions, errors, commands_run)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      entry.id,
      entry.phaseId,
      entry.waveIndex,
      entry.summaryText,
      entry.filesChanged ? JSON.stringify(entry.filesChanged) : null,
      entry.decisions ? JSON.stringify(entry.decisions) : null,
      entry.errors ? JSON.stringify(entry.errors) : null,
      entry.commandsRun ? JSON.stringify(entry.commandsRun) : null,
    );
  }

  getWaveSummaries(phaseId?: string): Array<{
    id: string;
    phase_id: string;
    wave_index: number;
    summary_text: string;
    files_changed: string | null;
    decisions: string | null;
    errors: string | null;
    commands_run: string | null;
    created_at: string;
  }> {
    if (phaseId) {
      return this.db.prepare(
        'SELECT * FROM wave_summaries WHERE phase_id = ? ORDER BY created_at DESC'
      ).all(phaseId) as any[];
    }
    return this.db.prepare(
      'SELECT * FROM wave_summaries ORDER BY created_at DESC'
    ).all() as any[];
  }

  getWaveSummaryCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) as count FROM wave_summaries').get() as { count: number };
    return row.count;
  }

  // --- End Wave Summary methods ---

  // --- Mapper methods ---

  upsertRepomapEntry(entry: {
    path: string;
    hash: string;
    tokens: number;
    symbols: string | null;
    depthLevel: string;
    imports: string | null;
    connectivityScore: number;
    updatedAt: number;
  }): void {
    this.db.prepare(
      `INSERT OR REPLACE INTO repomap (path, hash, tokens, symbols, depth_level, imports, connectivity_score, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(entry.path, entry.hash, entry.tokens, entry.symbols, entry.depthLevel, entry.imports, entry.connectivityScore, entry.updatedAt);
  }

  getRepomapEntries(): RepomapRow[] {
    return this.db.prepare(
      'SELECT * FROM repomap ORDER BY tokens DESC'
    ).all() as RepomapRow[];
  }

  getRepomapEntry(path: string): RepomapRow | undefined {
    return this.db.prepare(
      'SELECT * FROM repomap WHERE path = ?'
    ).get(path) as RepomapRow | undefined;
  }

  deleteRepomapEntry(path: string): void {
    this.db.prepare('DELETE FROM repomap WHERE path = ?').run(path);
  }

  deleteRepomapEntriesNotIn(paths: string[]): number {
    if (paths.length === 0) {
      const result = this.db.prepare('DELETE FROM repomap').run();
      return result.changes;
    }
    const deleteStmt = this.db.transaction(() => {
      this.db.prepare('CREATE TEMP TABLE IF NOT EXISTS _keep_paths (path TEXT PRIMARY KEY)').run();
      this.db.prepare('DELETE FROM _keep_paths').run();
      const insert = this.db.prepare('INSERT INTO _keep_paths (path) VALUES (?)');
      for (const p of paths) {
        insert.run(p);
      }
      const result = this.db.prepare(
        'DELETE FROM repomap WHERE path NOT IN (SELECT path FROM _keep_paths)'
      ).run();
      this.db.prepare('DROP TABLE IF EXISTS _keep_paths').run();
      return result.changes;
    });
    return deleteStmt();
  }

  getMapperState(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM mapper_state WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  saveTaskAssessment(assessment: TaskAssessmentRecord): void {
    this.db.prepare(
      `INSERT INTO task_assessments (
        hash, score, complexity_score, churn_count, invest_details, status, override_reason, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(hash) DO UPDATE SET
        score = excluded.score,
        complexity_score = excluded.complexity_score,
        churn_count = excluded.churn_count,
        invest_details = excluded.invest_details,
        status = excluded.status,
        override_reason = excluded.override_reason,
        updated_at = excluded.updated_at`
    ).run(
      assessment.hash,
      assessment.score,
      assessment.complexity_score,
      assessment.churn_count,
      JSON.stringify(assessment.invest_details),
      assessment.status,
      assessment.override_reason ?? null,
      assessment.updated_at,
    );
  }

  getTaskAssessment(hash: string): TaskAssessmentRecord | null {
    const row = this.db.prepare(
      `SELECT hash, score, complexity_score, churn_count, invest_details, status, override_reason, updated_at
       FROM task_assessments
       WHERE hash = ?`
    ).get(hash) as
      | {
          hash: string;
          score: number;
          complexity_score: number | null;
          churn_count: number | null;
          invest_details: string;
          status: TaskAssessmentStatus;
          override_reason: string | null;
          updated_at: number;
        }
      | undefined;

    if (!row) {
      return null;
    }

    let parsedInvestDetails: Record<string, unknown> = {};
    try {
      parsedInvestDetails = JSON.parse(row.invest_details) as Record<string, unknown>;
    } catch {
      parsedInvestDetails = {};
    }

    return {
      hash: row.hash,
      score: row.score,
      complexity_score: row.complexity_score,
      churn_count: row.churn_count,
      invest_details: parsedInvestDetails,
      status: row.status,
      override_reason: row.override_reason,
      updated_at: row.updated_at,
    };
  }

  isAssessmentFresh(hash: string, maxAgeMs: number = 7 * 24 * 60 * 60 * 1000): boolean {
    const row = this.db.prepare('SELECT updated_at FROM task_assessments WHERE hash = ?').get(hash) as
      | { updated_at: number }
      | undefined;
    if (!row || typeof row.updated_at !== 'number') {
      return false;
    }
    return (Date.now() - row.updated_at) <= maxAgeMs;
  }

  updateAssessmentStatus(hash: string, status: TaskAssessmentStatus, reason?: string): void {
    const overrideReason = status === 'overridden' ? (reason ?? null) : null;
    this.db.prepare(
      `UPDATE task_assessments
       SET status = ?, override_reason = ?, updated_at = ?
       WHERE hash = ?`
    ).run(status, overrideReason, Date.now(), hash);
  }

  setMapperState(key: string, value: string): void {
    this.db.prepare('INSERT OR REPLACE INTO mapper_state (key, value) VALUES (?, ?)').run(key, value);
  }

  getDb(): Database.Database {
    return this.db;
  }

  // --- End mapper methods ---

  // --- Vector metadata methods (Phase 35) ---

  getVectorMetadata(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM vector_metadata WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  setVectorMetadata(key: string, value: string): void {
    this.db.prepare(
      `INSERT INTO vector_metadata (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(key, value);
  }

  getContentChunkHash(sourceFile: string): string | null {
    const row = this.db.prepare('SELECT content_hash FROM content_chunks WHERE source_file = ?').get(sourceFile) as { content_hash: string } | undefined;
    return row ? row.content_hash : null;
  }

  upsertContentChunk(chunk: { id: string; source_file: string; content_hash: string; content_type: string; phase_number: number; milestone: string; chunk_count: number; frozen: boolean }): void {
    this.db.prepare(
      `INSERT INTO content_chunks (id, source_file, content_hash, content_type, phase_number, milestone, chunk_count, frozen, indexed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         content_hash = excluded.content_hash,
         chunk_count = excluded.chunk_count,
         frozen = excluded.frozen,
         indexed_at = excluded.indexed_at`
    ).run(chunk.id, chunk.source_file, chunk.content_hash, chunk.content_type, chunk.phase_number, chunk.milestone, chunk.chunk_count, chunk.frozen ? 1 : 0);
  }

  deleteContentChunksForFile(sourceFile: string): void {
    this.db.prepare('DELETE FROM content_chunks WHERE source_file = ?').run(sourceFile);
  }

  getAllContentChunks(): Array<{ id: string; source_file: string; content_hash: string; content_type: string; frozen: number }> {
    return this.db.prepare('SELECT id, source_file, content_hash, content_type, frozen FROM content_chunks').all() as any[];
  }

  getLessonById(id: number): PhaseLesson | null {
    const row = this.db.prepare('SELECT * FROM phase_lessons WHERE id = ?').get(id) as any | undefined;
    if (!row) return null;
    return { ...row, tags: JSON.parse(row.tags || '[]') };
  }

  // --- End vector metadata methods ---

  // --- Phase Lessons methods (Phase 19) ---

  insertLesson(lesson: Omit<PhaseLesson, 'id'>): void {
    this.db.prepare(
      `INSERT INTO phase_lessons (
        phase_number, phase_slug, title, title_hash, category, severity, context, lesson, tags, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(phase_number, title_hash) DO UPDATE SET
        phase_slug = excluded.phase_slug,
        category = excluded.category,
        severity = excluded.severity,
        context = excluded.context,
        lesson = excluded.lesson,
        tags = excluded.tags,
        created_at = excluded.created_at`
    ).run(
      lesson.phase_number,
      lesson.phase_slug,
      lesson.title,
      lesson.title_hash,
      lesson.category,
      lesson.severity,
      lesson.context,
      lesson.lesson,
      JSON.stringify(lesson.tags),
      lesson.created_at,
    );
    // Emit lesson:added event for SyncBus
    const lessonRow = this.db.prepare('SELECT id FROM phase_lessons WHERE phase_number = ? AND title_hash = ?').get(lesson.phase_number, lesson.title_hash) as { id: number } | undefined;
    if (lessonRow) {
      this._safeEmit('lesson:added', { lesson_id: lessonRow.id, phase_number: lesson.phase_number, phase_slug: lesson.phase_slug, title: lesson.title });
    }
  }

  getLessons(): PhaseLesson[] {
    const rows = this.db.prepare(
      'SELECT * FROM phase_lessons ORDER BY phase_number DESC, created_at DESC'
    ).all() as Array<any>;
    return rows.map(row => ({
      ...row,
      tags: JSON.parse(row.tags || '[]'),
    }));
  }

  getLessonsByPhase(phaseNumber: number): PhaseLesson[] {
    const rows = this.db.prepare(
      'SELECT * FROM phase_lessons WHERE phase_number = ? ORDER BY created_at DESC'
    ).all(phaseNumber) as Array<any>;
    return rows.map(row => ({
      ...row,
      tags: JSON.parse(row.tags || '[]'),
    }));
  }

  getLessonsByCategory(category: string): PhaseLesson[] {
    const rows = this.db.prepare(
      'SELECT * FROM phase_lessons WHERE category = ? ORDER BY phase_number DESC, created_at DESC'
    ).all(category) as Array<any>;
    return rows.map(row => ({
      ...row,
      tags: JSON.parse(row.tags || '[]'),
    }));
  }

  getLessonsBySeverity(severity: string): PhaseLesson[] {
    const rows = this.db.prepare(
      'SELECT * FROM phase_lessons WHERE severity = ? ORDER BY phase_number DESC, created_at DESC'
    ).all(severity) as Array<any>;
    return rows.map(row => ({
      ...row,
      tags: JSON.parse(row.tags || '[]'),
    }));
  }

  searchLessonsByTags(searchTags: string[]): PhaseLesson[] {
    if (searchTags.length === 0) return this.getLessons();
    const conditions = searchTags.map(() => `tags LIKE ?`).join(' OR ');
    const params = searchTags.map(tag => `%"${tag}"%`);
    const rows = this.db.prepare(
      `SELECT * FROM phase_lessons WHERE ${conditions} ORDER BY phase_number DESC, created_at DESC`
    ).all(...params) as Array<any>;
    return rows.map(row => ({
      ...row,
      tags: JSON.parse(row.tags || '[]'),
    }));
  }

  getLessonsFiltered(filters: { phase?: number; category?: string; severity?: string }): PhaseLesson[] {
    const conditions: string[] = [];
    const params: any[] = [];
    if (filters.phase !== undefined) {
      conditions.push('phase_number = ?');
      params.push(filters.phase);
    }
    if (filters.category) {
      conditions.push('category = ?');
      params.push(filters.category);
    }
    if (filters.severity) {
      conditions.push('severity = ?');
      params.push(filters.severity);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db.prepare(
      `SELECT * FROM phase_lessons ${whereClause} ORDER BY phase_number DESC, created_at DESC`
    ).all(...params) as Array<any>;
    return rows.map(row => ({
      ...row,
      tags: JSON.parse(row.tags || '[]'),
    }));
  }

  // --- End Phase Lessons methods ---

  // --- Estimation Calibration methods (Phase 19) ---

  insertCalibration(calibration: Omit<EstimationCalibration, 'id'>): void {
    this.db.prepare(
      `INSERT INTO estimation_calibration (
        phase_number, phase_slug, dimension, predicted, actual, accuracy, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(phase_number, dimension) DO UPDATE SET
        phase_slug = excluded.phase_slug,
        predicted = excluded.predicted,
        actual = excluded.actual,
        accuracy = excluded.accuracy,
        created_at = excluded.created_at`
    ).run(
      calibration.phase_number,
      calibration.phase_slug,
      calibration.dimension,
      calibration.predicted,
      calibration.actual,
      calibration.accuracy,
      calibration.created_at,
    );
  }

  getCalibration(): EstimationCalibration[] {
    return this.db.prepare(
      'SELECT * FROM estimation_calibration ORDER BY phase_number DESC, dimension ASC'
    ).all() as EstimationCalibration[];
  }

  getCalibrationByPhase(phaseNumber: number): EstimationCalibration[] {
    return this.db.prepare(
      'SELECT * FROM estimation_calibration WHERE phase_number = ? ORDER BY dimension ASC'
    ).all(phaseNumber) as EstimationCalibration[];
  }

  // --- End Estimation Calibration methods ---

  // --- Health Snapshot methods (Phase 21) ---

  insertHealthSnapshot(snapshot: {
    phase_number: number | null;
    milestone: string;
    composite_score: number;
    rating_band: string;
    metrics_json: string;
    captured_at: string;
  }): number {
    const result = this.db.prepare(
      `INSERT INTO health_snapshots (phase_number, milestone, composite_score, rating_band, metrics_json, captured_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      snapshot.phase_number,
      snapshot.milestone,
      snapshot.composite_score,
      snapshot.rating_band,
      snapshot.metrics_json,
      snapshot.captured_at,
    );
    return Number(result.lastInsertRowid);
  }

  getHealthSnapshots(limit?: number): HealthSnapshotRow[] {
    const sql = limit
      ? 'SELECT * FROM health_snapshots ORDER BY captured_at DESC LIMIT ?'
      : 'SELECT * FROM health_snapshots ORDER BY captured_at DESC';
    return (limit
      ? this.db.prepare(sql).all(limit)
      : this.db.prepare(sql).all()
    ) as HealthSnapshotRow[];
  }

  getHealthSnapshotsByPhase(phaseNumber: number): HealthSnapshotRow[] {
    return this.db.prepare(
      'SELECT * FROM health_snapshots WHERE phase_number = ? ORDER BY captured_at DESC'
    ).all(phaseNumber) as HealthSnapshotRow[];
  }

  // --- End Health Snapshot methods ---

  // --- Pulse Metrics query methods (Phase 21) ---
  // These methods encapsulate direct SQL queries that MetricsCollector needs,
  // preserving StateManager as the single data access layer (PROJECT.md constraint).

  /**
   * Get average estimation accuracy from estimation_calibration table.
   * Returns null if the table doesn't exist (Phase 19 not shipped) or has < 3 rows.
   */
  getEstimationAccuracy(): number | null {
    try {
      const countRow = this.db.prepare('SELECT COUNT(*) as cnt FROM estimation_calibration').get() as { cnt: number } | undefined;
      if (!countRow || countRow.cnt < 3) return null;
      const row = this.db.prepare('SELECT AVG(accuracy) as avg_accuracy FROM estimation_calibration').get() as { avg_accuracy: number } | undefined;
      return row?.avg_accuracy ?? null;
    } catch {
      return null; // Table doesn't exist yet (Phase 19)
    }
  }

  /**
   * Get total estimated cost in USD from token_usage table.
   * Returns 0 if no token usage recorded, null on error.
   */
  getTotalTokenCost(): number | null {
    try {
      const row = this.db.prepare('SELECT SUM(estimated_cost_usd) as total_cost FROM token_usage').get() as { total_cost: number | null } | undefined;
      return row?.total_cost ?? 0;
    } catch {
      return null;
    }
  }

  /**
   * Get DAG node retry statistics: total nodes and nodes with retry_count > 0.
   * Returns null if no nodes exist.
   */
  getDagRetryStats(): { total: number; retried: number } | null {
    try {
      const row = this.db.prepare(
        'SELECT COUNT(*) as total, SUM(CASE WHEN retry_count > 0 THEN 1 ELSE 0 END) as retried FROM dag_nodes'
      ).get() as { total: number; retried: number } | undefined;
      if (!row || row.total === 0) return null;
      return { total: row.total, retried: row.retried ?? 0 };
    } catch {
      return null;
    }
  }

  // --- End Pulse Metrics query methods ---

  // --- Doc hash methods (Phase 15) ---

  saveDocHash(modulePath: string, contentHash: string, symbolsJson: string, importsJson: string, compositeHash: string): void {
    this.db.prepare(`
      INSERT INTO doc_hashes (module_path, content_hash, symbols_json, imports_json, composite_hash, last_generated)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(module_path) DO UPDATE SET
        content_hash = excluded.content_hash,
        symbols_json = excluded.symbols_json,
        imports_json = excluded.imports_json,
        composite_hash = excluded.composite_hash,
        last_generated = excluded.last_generated
    `).run(modulePath, contentHash, symbolsJson, importsJson, compositeHash, Date.now());
  }

  getDocHash(modulePath: string): { module_path: string; content_hash: string; symbols_json: string; imports_json: string; composite_hash: string; last_generated: number } | undefined {
    return this.db.prepare(
      'SELECT module_path, content_hash, symbols_json, imports_json, composite_hash, last_generated FROM doc_hashes WHERE module_path = ?'
    ).get(modulePath) as { module_path: string; content_hash: string; symbols_json: string; imports_json: string; composite_hash: string; last_generated: number } | undefined;
  }

  getAllDocHashes(): Array<{ module_path: string; composite_hash: string; last_generated: number }> {
    return this.db.prepare(
      'SELECT module_path, composite_hash, last_generated FROM doc_hashes'
    ).all() as Array<{ module_path: string; composite_hash: string; last_generated: number }>;
  }

  deleteDocHash(modulePath: string): void {
    this.db.prepare('DELETE FROM doc_hashes WHERE module_path = ?').run(modulePath);
  }

  saveModuleDescription(modulePath: string, contentHash: string, descriptionText: string): void {
    this.db.prepare(`
      INSERT INTO module_descriptions (module_path, content_hash, description_text, generated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(module_path) DO UPDATE SET
        content_hash = excluded.content_hash,
        description_text = excluded.description_text,
        generated_at = excluded.generated_at
    `).run(modulePath, contentHash, descriptionText, Date.now());
  }

  getModuleDescription(modulePath: string): { module_path: string; content_hash: string; description_text: string; generated_at: number } | undefined {
    return this.db.prepare(
      'SELECT module_path, content_hash, description_text, generated_at FROM module_descriptions WHERE module_path = ?'
    ).get(modulePath) as { module_path: string; content_hash: string; description_text: string; generated_at: number } | undefined;
  }

  // --- Priority score methods (Phase 20) ---

  /**
   * Batch-insert priority scores from a single scoring run.
   * Uses a transaction for atomicity.
   */
  savePriorityScores(scores: Array<{
    featureNumber: number;
    itemType: 'todo' | 'phase';
    compositeScore: number;
    impactScore: number;
    effortScore: number;
    readinessScore: number;
    riskScore: number;
    recommendation: string;
    scoringInputs: string;
    scoredAt: number;
  }>): void {
    const insert = this.db.prepare(
      `INSERT INTO priority_scores (
        feature_number, item_type, composite_score,
        impact_score, effort_score, readiness_score, risk_score,
        recommendation, scoring_inputs, scored_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const insertMany = this.db.transaction((items: typeof scores) => {
      for (const item of items) {
        insert.run(
          item.featureNumber,
          item.itemType,
          item.compositeScore,
          item.impactScore,
          item.effortScore,
          item.readinessScore,
          item.riskScore,
          item.recommendation,
          item.scoringInputs,
          item.scoredAt
        );
      }
    });

    insertMany(scores);
  }

  /**
   * Get the most recent score for each feature.
   * Returns one row per feature, ordered by composite_score descending.
   */
  getLatestPriorityScores(): Array<{
    featureNumber: number;
    itemType: string;
    compositeScore: number;
    impactScore: number;
    effortScore: number;
    readinessScore: number;
    riskScore: number;
    recommendation: string;
    scoringInputs: string;
    scoredAt: number;
  }> {
    const rows = this.db.prepare(`
      SELECT p.feature_number, p.item_type, p.composite_score,
             p.impact_score, p.effort_score, p.readiness_score, p.risk_score,
             p.recommendation, p.scoring_inputs, p.scored_at
      FROM priority_scores p
      INNER JOIN (
        SELECT feature_number, MAX(scored_at) as max_scored_at
        FROM priority_scores
        GROUP BY feature_number
      ) latest ON p.feature_number = latest.feature_number AND p.scored_at = latest.max_scored_at
      ORDER BY p.composite_score DESC
    `).all() as Array<{
      feature_number: number; item_type: string; composite_score: number;
      impact_score: number; effort_score: number; readiness_score: number;
      risk_score: number; recommendation: string; scoring_inputs: string;
      scored_at: number;
    }>;

    return rows.map(r => ({
      featureNumber: r.feature_number,
      itemType: r.item_type,
      compositeScore: r.composite_score,
      impactScore: r.impact_score,
      effortScore: r.effort_score,
      readinessScore: r.readiness_score,
      riskScore: r.risk_score,
      recommendation: r.recommendation,
      scoringInputs: r.scoring_inputs,
      scoredAt: r.scored_at,
    }));
  }

  /**
   * Get historical scores for a specific feature, ordered by recency.
   */
  getScoreHistory(featureNumber: number, limit: number = 10): Array<{
    compositeScore: number;
    impactScore: number;
    effortScore: number;
    readinessScore: number;
    riskScore: number;
    recommendation: string;
    scoredAt: number;
  }> {
    const rows = this.db.prepare(`
      SELECT composite_score, impact_score, effort_score, readiness_score, risk_score,
             recommendation, scored_at
      FROM priority_scores
      WHERE feature_number = ?
      ORDER BY scored_at DESC
      LIMIT ?
    `).all(featureNumber, limit) as Array<{
      composite_score: number; impact_score: number; effort_score: number;
      readiness_score: number; risk_score: number; recommendation: string;
      scored_at: number;
    }>;

    return rows.map(r => ({
      compositeScore: r.composite_score,
      impactScore: r.impact_score,
      effortScore: r.effort_score,
      readinessScore: r.readiness_score,
      riskScore: r.risk_score,
      recommendation: r.recommendation,
      scoredAt: r.scored_at,
    }));
  }

  // --- End priority score methods ---

  // --- Phase Lifecycle methods (Phase 24) ---

  insertLifecycleTransition(transition: {
    phase_number: number;
    mode: string;
    triggered_by: string;
    metadata?: string | null;
  }): number {
    const result = this.db.prepare(
      `INSERT INTO phase_lifecycle (phase_number, mode, triggered_by, metadata)
       VALUES (?, ?, ?, ?)`
    ).run(
      transition.phase_number,
      transition.mode,
      transition.triggered_by,
      transition.metadata ?? null,
    );
    return Number(result.lastInsertRowid);
  }

  getCurrentLifecycleMode(phaseNumber: number): { mode: string; transitioned_at: string } | null {
    return this.db.prepare(
      `SELECT mode, transitioned_at FROM phase_lifecycle
       WHERE phase_number = ?
       ORDER BY transitioned_at DESC, id DESC
       LIMIT 1`
    ).get(phaseNumber) as { mode: string; transitioned_at: string } | null;
  }

  getLifecycleHistory(phaseNumber: number): Array<{
    id: number; phase_number: number; mode: string;
    triggered_by: string; metadata: string | null; transitioned_at: string;
  }> {
    return this.db.prepare(
      `SELECT * FROM phase_lifecycle WHERE phase_number = ? ORDER BY transitioned_at ASC, id ASC`
    ).all(phaseNumber) as Array<{
      id: number; phase_number: number; mode: string;
      triggered_by: string; metadata: string | null; transitioned_at: string;
    }>;
  }

  getAllCurrentModes(): Array<{ phase_number: number; mode: string; transitioned_at: string }> {
    return this.db.prepare(
      `SELECT pl.phase_number, pl.mode, pl.transitioned_at
       FROM phase_lifecycle pl
       INNER JOIN (
         SELECT phase_number, MAX(id) as max_id
         FROM phase_lifecycle
         GROUP BY phase_number
       ) latest ON pl.id = latest.max_id
       ORDER BY pl.phase_number ASC`
    ).all() as Array<{ phase_number: number; mode: string; transitioned_at: string }>;
  }

  getSubagentRuns(limit = 50): Array<{
    id: string; name: string; model: string; provider: string; strategy: string;
    status: string; input_tokens: number | null; output_tokens: number | null;
    duration_ms: number | null; error: string | null; created_at: string;
  }> {
    try {
      return this.db.prepare(
        `SELECT id, name, model, provider, strategy, status, input_tokens, output_tokens, duration_ms, error, created_at
         FROM subagent_runs ORDER BY created_at DESC LIMIT ?`
      ).all(limit) as Array<{
        id: string; name: string; model: string; provider: string; strategy: string;
        status: string; input_tokens: number | null; output_tokens: number | null;
        duration_ms: number | null; error: string | null; created_at: string;
      }>;
    } catch {
      return [];
    }
  }

  getMoaRuns(limit = 50): Array<{
    id: string; status: string; layer_count: number; total_proposals: number;
    input_tokens: number; output_tokens: number; duration_ms: number | null; created_at: string;
  }> {
    try {
      return this.db.prepare(
        `SELECT id, status, layer_count, total_proposals, input_tokens, output_tokens, duration_ms, created_at
         FROM moa_runs ORDER BY created_at DESC LIMIT ?`
      ).all(limit) as Array<{
        id: string; status: string; layer_count: number; total_proposals: number;
        input_tokens: number; output_tokens: number; duration_ms: number | null; created_at: string;
      }>;
    } catch {
      return [];
    }
  }

  insertSkippedMode(skip: {
    phase_number: number;
    skipped_mode: string;
    command: string;
    reason: string;
  }): number {
    const result = this.db.prepare(
      `INSERT INTO skipped_modes (phase_number, skipped_mode, command, reason)
       VALUES (?, ?, ?, ?)`
    ).run(skip.phase_number, skip.skipped_mode, skip.command, skip.reason);
    return Number(result.lastInsertRowid);
  }

  getSkippedModes(phaseNumber?: number): Array<{
    id: number; phase_number: number; skipped_mode: string;
    command: string; reason: string; skipped_at: string;
  }> {
    if (phaseNumber !== undefined) {
      return this.db.prepare(
        `SELECT * FROM skipped_modes WHERE phase_number = ? ORDER BY skipped_at DESC`
      ).all(phaseNumber) as Array<{
        id: number; phase_number: number; skipped_mode: string;
        command: string; reason: string; skipped_at: string;
      }>;
    }
    return this.db.prepare(
      `SELECT * FROM skipped_modes ORDER BY skipped_at DESC`
    ).all() as Array<{
      id: number; phase_number: number; skipped_mode: string;
      command: string; reason: string; skipped_at: string;
    }>;
  }

  upsertLifecycleTransition(transition: {
    phase_number: number;
    mode: string;
    triggered_by: string;
    metadata?: string | null;
  }): number {
    // For backfill: INSERT OR REPLACE based on phase_number + mode uniqueness
    const existing = this.db.prepare(
      `SELECT id FROM phase_lifecycle WHERE phase_number = ? AND mode = ?`
    ).get(transition.phase_number, transition.mode) as { id: number } | undefined;

    if (existing) {
      return existing.id;
    }
    return this.insertLifecycleTransition(transition);
  }

  // --- End Phase Lifecycle methods ---

  // --- Risk assessment methods (Phase 22 — Risk Gate) ---

  saveRiskAssessment(row: { phase_number: number; phase_slug: string; composite_score: number; composite_rating: string; dimensions_json: string; gate_status: string; mitigations_json: string; assessed_at: string }): number {
    const stmt = this.db.prepare(`
      INSERT INTO risk_assessments (phase_number, phase_slug, composite_score, composite_rating, dimensions_json, gate_status, mitigations_json, assessed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(row.phase_number, row.phase_slug, row.composite_score, row.composite_rating, row.dimensions_json, row.gate_status, row.mitigations_json, row.assessed_at);
    return result.lastInsertRowid as number;
  }

  getRiskAssessment(phaseNumber: number) {
    const stmt = this.db.prepare('SELECT * FROM risk_assessments WHERE phase_number = ? ORDER BY assessed_at DESC LIMIT 1');
    return (stmt.get(phaseNumber) as any) ?? null;
  }

  saveRiskBypass(bypass: { phase_number: number; composite_score: number; reason: string; bypassed_at: string }): void {
    const stmt = this.db.prepare(`
      INSERT INTO risk_gate_bypasses (phase_number, composite_score, reason, bypassed_at)
      VALUES (?, ?, ?, ?)
    `);
    stmt.run(bypass.phase_number, bypass.composite_score, bypass.reason, bypass.bypassed_at);
  }

  getRiskBypasses(phaseNumber: number) {
    const stmt = this.db.prepare('SELECT * FROM risk_gate_bypasses WHERE phase_number = ? ORDER BY bypassed_at DESC');
    return stmt.all(phaseNumber) as any[];
  }

  // --- End risk assessment methods ---

  // --- Process workflow methods (Phase 26 — Process Builder) ---

  insertProcessWorkflow(workflow: {
    id: string;
    name: string;
    status: string;
    step_count: number;
    completed_count: number;
    manifest_path: string;
  }): void {
    this.db.prepare(
      `INSERT INTO process_workflows (id, name, status, step_count, completed_count, manifest_path)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(workflow.id, workflow.name, workflow.status, workflow.step_count, workflow.completed_count, workflow.manifest_path);
  }

  updateProcessWorkflowStatus(name: string, status: string, completedCount: number): void {
    this.db.prepare(
      `UPDATE process_workflows SET status = ?, completed_count = ?, updated_at = datetime('now') WHERE name = ?`
    ).run(status, completedCount, name);
  }

  // --- End process workflow methods ---

  // --- Bug Hunter methods (Phase 34) ---

  insertBug(bug: Omit<Bug, 'resolved_at' | 'resolved_by_phase' | 'resolved_by_commit'>): void {
    this.db.prepare(
      `INSERT INTO bugs (id, title, severity, priority, category, status, source_phase, source_criterion, source_file, affects, milestone, description, root_cause, fix_approach, regression_guard, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         severity = excluded.severity,
         priority = excluded.priority,
         category = excluded.category,
         status = excluded.status,
         source_phase = excluded.source_phase,
         source_criterion = excluded.source_criterion,
         source_file = excluded.source_file,
         affects = excluded.affects,
         milestone = excluded.milestone,
         description = excluded.description,
         root_cause = excluded.root_cause,
         fix_approach = excluded.fix_approach,
         regression_guard = excluded.regression_guard,
         updated_at = excluded.updated_at`
    ).run(
      bug.id,
      bug.title,
      bug.severity,
      bug.priority,
      bug.category,
      bug.status,
      bug.source_phase,
      bug.source_criterion,
      bug.source_file,
      JSON.stringify(bug.affects),
      bug.milestone,
      bug.description,
      bug.root_cause,
      bug.fix_approach,
      bug.regression_guard,
      bug.created_at,
      bug.updated_at,
    );
    // Emit bug:created event for SyncBus
    this._safeEmit('bug:created', { bug_id: bug.id, title: bug.title, severity: bug.severity });
  }

  updateBug(id: string, updates: Partial<Pick<Bug, 'status' | 'severity' | 'priority' | 'category' | 'description' | 'root_cause' | 'fix_approach' | 'regression_guard' | 'updated_at' | 'resolved_at' | 'resolved_by_phase' | 'resolved_by_commit'>>): void {
    if (Object.keys(updates).length === 0) return;

    const ALLOWED_FIELDS = ['status', 'severity', 'priority', 'category', 'description', 'root_cause', 'fix_approach', 'regression_guard', 'resolved_at', 'resolved_by_phase', 'resolved_by_commit'] as const;
    const setClauses: string[] = [];
    const params: any[] = [];

    for (const field of ALLOWED_FIELDS) {
      if (field in updates) {
        setClauses.push(`${field} = ?`);
        params.push((updates as any)[field]);
      }
    }

    setClauses.push('updated_at = ?');
    params.push(Date.now());
    params.push(id);

    this.db.prepare(
      `UPDATE bugs SET ${setClauses.join(', ')} WHERE id = ?`
    ).run(...params);
    // Emit bug:resolved event for SyncBus
    if (updates.status === 'resolved') {
      this._safeEmit('bug:resolved', { bug_id: id, resolution: (updates as any).fix_approach ?? 'resolved' });
    }
  }

  getBug(id: string): Bug | null {
    const row = this.db.prepare('SELECT * FROM bugs WHERE id = ?').get(id) as BugRow | undefined;
    if (!row) return null;
    return { ...row, affects: JSON.parse(row.affects || '[]') } as Bug;
  }

  listBugs(filters?: BugFilters): Bug[] {
    const conditions: string[] = [];
    const params: any[] = [];

    if (filters?.status) {
      conditions.push('status = ?');
      params.push(filters.status);
    }
    if (filters?.severity) {
      conditions.push('severity = ?');
      params.push(filters.severity);
    }
    if (filters?.category) {
      conditions.push('category = ?');
      params.push(filters.category);
    }
    if (filters?.milestone) {
      conditions.push('milestone = ?');
      params.push(filters.milestone);
    }
    if (filters?.phase) {
      conditions.push('source_phase = ?');
      params.push(filters.phase);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db.prepare(
      `SELECT * FROM bugs ${where} ORDER BY
        CASE severity WHEN 'critical' THEN 0 WHEN 'major' THEN 1 WHEN 'minor' THEN 2 WHEN 'cosmetic' THEN 3 END,
        CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 END,
        created_at DESC`
    ).all(...params) as BugRow[];

    return rows.map(row => ({
      ...row,
      affects: JSON.parse(row.affects || '[]'),
    })) as Bug[];
  }

  insertBugTimelineEvent(bugId: string, event: string, actor: string = 'system'): void {
    this.db.prepare(
      `INSERT INTO bug_timeline (bug_id, event, actor, created_at) VALUES (?, ?, ?, ?)`
    ).run(bugId, event, actor, Date.now());
  }

  getBugTimeline(bugId: string): BugTimelineEvent[] {
    return this.db.prepare(
      'SELECT * FROM bug_timeline WHERE bug_id = ? ORDER BY created_at ASC'
    ).all(bugId) as BugTimelineEvent[];
  }

  getBugStats(milestone?: string): BugStats {
    const stats: BugStats = {
      total: 0,
      open: 0,
      resolved: 0,
      wont_fix: 0,
      by_severity: { critical: 0, major: 0, minor: 0, cosmetic: 0 },
      by_category: { integration: 0, 'test-gap': 0, 'spec-ambiguity': 0, regression: 0, 'edge-case': 0, estimation: 0, tooling: 0, performance: 0 },
      by_milestone: {},
    };

    const milestoneFilter = milestone ? 'WHERE milestone = ?' : '';
    const milestoneParams = milestone ? [milestone] : [];

    // Total counts by status
    const statusRows = this.db.prepare(
      `SELECT status, COUNT(*) as count FROM bugs ${milestoneFilter} GROUP BY status`
    ).all(...milestoneParams) as Array<{ status: string; count: number }>;

    for (const row of statusRows) {
      if (row.status === 'open' || row.status === 'investigating') stats.open += row.count;
      else if (row.status === 'resolved') stats.resolved += row.count;
      else if (row.status === 'wont-fix') stats.wont_fix += row.count;
      stats.total += row.count;
    }

    // By severity
    const sevRows = this.db.prepare(
      `SELECT severity, COUNT(*) as count FROM bugs ${milestoneFilter} GROUP BY severity`
    ).all(...milestoneParams) as Array<{ severity: string; count: number }>;

    for (const row of sevRows) {
      if (row.severity in stats.by_severity) {
        stats.by_severity[row.severity as BugSeverity] = row.count;
      }
    }

    // By category
    const catRows = this.db.prepare(
      `SELECT category, COUNT(*) as count FROM bugs ${milestoneFilter} GROUP BY category`
    ).all(...milestoneParams) as Array<{ category: string; count: number }>;

    for (const row of catRows) {
      if (row.category in stats.by_category) {
        stats.by_category[row.category as BugCategory] = row.count;
      }
    }

    // By milestone
    const msRows = this.db.prepare(
      `SELECT milestone, status, COUNT(*) as count FROM bugs GROUP BY milestone, status`
    ).all() as Array<{ milestone: string; status: string; count: number }>;

    for (const row of msRows) {
      if (!stats.by_milestone[row.milestone]) {
        stats.by_milestone[row.milestone] = { open: 0, resolved: 0, wont_fix: 0 };
      }
      if (row.status === 'open' || row.status === 'investigating') {
        stats.by_milestone[row.milestone].open += row.count;
      } else if (row.status === 'resolved') {
        stats.by_milestone[row.milestone].resolved += row.count;
      } else if (row.status === 'wont-fix') {
        stats.by_milestone[row.milestone].wont_fix += row.count;
      }
    }

    return stats;
  }

  getNextBugId(): string {
    const row = this.db.prepare(
      `SELECT id FROM bugs ORDER BY CAST(SUBSTR(id, 4) AS INTEGER) DESC LIMIT 1`
    ).get() as { id: string } | undefined;

    if (!row) return `${BUG_ID_PREFIX}001`;

    const num = parseInt(row.id.substring(BUG_ID_PREFIX.length), 10);
    const next = num + 1;
    return `${BUG_ID_PREFIX}${String(next).padStart(BUG_ID_PAD_WIDTH, '0')}`;
  }

  bugExists(sourcePhase: number, sourceCriterion: string): boolean {
    const row = this.db.prepare(
      'SELECT COUNT(*) as count FROM bugs WHERE source_phase = ? AND source_criterion = ?'
    ).get(sourcePhase, sourceCriterion) as { count: number };
    return row.count > 0;
  }

  getBugsByPhase(phase: number): Bug[] {
    const rows = this.db.prepare(
      'SELECT * FROM bugs WHERE source_phase = ? ORDER BY created_at DESC'
    ).all(phase) as BugRow[];
    return rows.map(row => ({
      ...row,
      affects: JSON.parse(row.affects || '[]'),
    })) as Bug[];
  }

  // --- End Bug Hunter methods ---

  // --- YOLO Telemetry methods (Phase 32) ---

  saveYoloTelemetry(records: Array<{
    run_id: string;
    phase_number: number;
    phase_name: string;
    wave_index: number;
    model: string;
    input_tokens: number;
    output_tokens: number;
    estimated_cost_usd: number;
    wall_time_ms: number;
    completed_at: number;
  }>): void {
    const insert = this.db.prepare(`
      INSERT INTO yolo_telemetry (run_id, phase_number, phase_name, wave_index, model, input_tokens, output_tokens, estimated_cost_usd, wall_time_ms, completed_at)
      VALUES (@run_id, @phase_number, @phase_name, @wave_index, @model, @input_tokens, @output_tokens, @estimated_cost_usd, @wall_time_ms, @completed_at)
    `);
    const insertMany = this.db.transaction((rows: typeof records) => {
      for (const row of rows) insert.run(row);
    });
    insertMany(records);
  }

  getYoloTelemetryByRun(runId: string): Array<{
    phase_number: number;
    phase_name: string;
    wave_index: number;
    model: string;
    input_tokens: number;
    output_tokens: number;
    estimated_cost_usd: number;
    wall_time_ms: number;
    completed_at: number;
  }> {
    return this.db.prepare(
      'SELECT phase_number, phase_name, wave_index, model, input_tokens, output_tokens, estimated_cost_usd, wall_time_ms, completed_at FROM yolo_telemetry WHERE run_id = ? ORDER BY completed_at ASC'
    ).all(runId) as any[];
  }

  getYoloCostByModel(runId: string): Array<{
    model: string;
    total_input_tokens: number;
    total_output_tokens: number;
    total_cost_usd: number;
    phase_count: number;
  }> {
    return this.db.prepare(
      `SELECT model, SUM(input_tokens) as total_input_tokens, SUM(output_tokens) as total_output_tokens, SUM(estimated_cost_usd) as total_cost_usd, COUNT(*) as phase_count
       FROM yolo_telemetry WHERE run_id = ? GROUP BY model ORDER BY total_cost_usd DESC`
    ).all(runId) as any[];
  }

  getYoloTotalCost(runId: string): number {
    const row = this.db.prepare(
      'SELECT SUM(estimated_cost_usd) as total FROM yolo_telemetry WHERE run_id = ?'
    ).get(runId) as { total: number | null } | undefined;
    return row?.total ?? 0;
  }

  // --- End YOLO Telemetry methods ---

  // --- Phase Archive methods (Phase 36 — Archive Indexer) ---

  upsertPhaseArchive(entry: {
    phase_number: number;
    slug: string;
    milestone: string;
    shipped_date?: string | null;
    test_count: number;
    files_changed: number;
    verification_status: string;
    bom_compliance: number;
    summary_json?: string | null;
  }): void {
    this.db.prepare(
      `INSERT INTO phase_archive (phase_number, slug, milestone, shipped_date, test_count, files_changed, verification_status, bom_compliance, summary_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(phase_number, milestone) DO UPDATE SET
         slug = excluded.slug,
         shipped_date = excluded.shipped_date,
         test_count = excluded.test_count,
         files_changed = excluded.files_changed,
         verification_status = excluded.verification_status,
         bom_compliance = excluded.bom_compliance,
         summary_json = excluded.summary_json,
         indexed_at = datetime('now')`
    ).run(
      entry.phase_number,
      entry.slug,
      entry.milestone,
      entry.shipped_date ?? null,
      entry.test_count,
      entry.files_changed,
      entry.verification_status,
      entry.bom_compliance,
      entry.summary_json ?? null,
    );
  }

  getPhaseArchive(milestone?: string): Array<{
    phase_number: number; slug: string; milestone: string;
    shipped_date: string | null; test_count: number; files_changed: number;
    verification_status: string; bom_compliance: number; indexed_at: string;
  }> {
    if (milestone) {
      return this.db.prepare(
        'SELECT * FROM phase_archive WHERE milestone = ? ORDER BY phase_number ASC'
      ).all(milestone) as any[];
    }
    return this.db.prepare(
      'SELECT * FROM phase_archive ORDER BY milestone ASC, phase_number ASC'
    ).all() as any[];
  }

  getPhaseArchiveEntry(phaseNumber: number): {
    phase_number: number; slug: string; milestone: string;
    shipped_date: string | null; test_count: number; files_changed: number;
    verification_status: string; bom_compliance: number; indexed_at: string;
  } | null {
    return (this.db.prepare(
      'SELECT * FROM phase_archive WHERE phase_number = ? ORDER BY indexed_at DESC LIMIT 1'
    ).get(phaseNumber) as any) ?? null;
  }

  // --- End Phase Archive methods ---

  private _safeEmit(event: string, data: any): void {
    try {
      this.events.emit(event, data);
    } catch (err) {
      process.stderr.write(`Warning: SyncBus listener error on ${event}: ${(err as Error).message}\n`);
    }
  }

  /** Emit a phase transition event. Call this after updating phase status. */
  emitPhaseTransition(phase_number: number, new_status: string, slug: string): void {
    this._safeEmit('phase:transition', { phase_number, new_status, slug });
  }

  close() {
    this.db.close();
  }

  // Helper method for testing/verification
  getPragma(name: string): any {
    return this.db.pragma(name, { simple: true });
  }

  // Method to check if a table exists
  tableExists(tableName: string): boolean {
    const row = this.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(tableName);
    return !!row;
  }

  // Method to check if a column exists on a table
  columnExists(tableName: string, columnName: string): boolean {
    const cols = this.db.pragma(`table_info(${tableName})`) as Array<{ name: string }>;
    return cols.some((c) => c.name === columnName);
  }
}
