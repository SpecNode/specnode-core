export const SCHEMA = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS milestones (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  FOREIGN KEY (project_id) REFERENCES projects(id)
);

CREATE TABLE IF NOT EXISTS phases (
  id TEXT PRIMARY KEY,
  milestone_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  FOREIGN KEY (milestone_id) REFERENCES milestones(id)
);

CREATE TABLE IF NOT EXISTS dag_nodes (
  id TEXT PRIMARY KEY,
  phase_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  validation_cmd TEXT,
  retry_count INTEGER DEFAULT 0,
  node_type TEXT NOT NULL DEFAULT 'implementation',
  command TEXT,
  expected_output TEXT,
  abstract TEXT,
  FOREIGN KEY (phase_id) REFERENCES phases(id)
);

CREATE TABLE IF NOT EXISTS node_dependencies (
  upstream_id TEXT NOT NULL,
  downstream_id TEXT NOT NULL,
  PRIMARY KEY (upstream_id, downstream_id),
  FOREIGN KEY (upstream_id) REFERENCES dag_nodes(id),
  FOREIGN KEY (downstream_id) REFERENCES dag_nodes(id)
);

CREATE TABLE IF NOT EXISTS action_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
  node_id TEXT,
  level TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata TEXT,
  FOREIGN KEY (node_id) REFERENCES dag_nodes(id)
);

CREATE TABLE IF NOT EXISTS repomap (
  path                TEXT PRIMARY KEY,
  hash                TEXT NOT NULL,
  tokens              INTEGER NOT NULL DEFAULT 0,
  symbols             TEXT,
  depth_level         TEXT NOT NULL DEFAULT 'structural',
  imports             TEXT,
  connectivity_score  INTEGER NOT NULL DEFAULT 0,
  updated_at          INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS mapper_state (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS adrs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT DEFAULT 'active',
  superseded_by TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (superseded_by) REFERENCES adrs(id)
);

CREATE VIRTUAL TABLE IF NOT EXISTS adrs_fts USING fts5(
  title,
  content,
  content=adrs,
  content_rowid=rowid
);

CREATE TRIGGER IF NOT EXISTS adrs_ai AFTER INSERT ON adrs BEGIN
  INSERT INTO adrs_fts(rowid, title, content) VALUES (new.rowid, new.title, new.content);
END;

CREATE TRIGGER IF NOT EXISTS adrs_au AFTER UPDATE ON adrs BEGIN
  INSERT INTO adrs_fts(adrs_fts, rowid, title, content) VALUES ('delete', old.rowid, old.title, old.content);
  INSERT INTO adrs_fts(rowid, title, content) VALUES (new.rowid, new.title, new.content);
END;

CREATE TRIGGER IF NOT EXISTS adrs_ad AFTER DELETE ON adrs BEGIN
  INSERT INTO adrs_fts(adrs_fts, rowid, title, content) VALUES ('delete', old.rowid, old.title, old.content);
END;

CREATE TABLE IF NOT EXISTS token_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  node_id TEXT,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  estimated_cost_usd REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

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
);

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
);

CREATE TABLE IF NOT EXISTS task_assessments (
  hash TEXT PRIMARY KEY,
  score REAL NOT NULL,
  complexity_score REAL,
  churn_count INTEGER,
  invest_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pass',
  override_reason TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS phase_lifecycle (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phase_number INTEGER NOT NULL,
  mode TEXT NOT NULL,
  triggered_by TEXT NOT NULL,
  metadata TEXT,
  transitioned_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS skipped_modes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phase_number INTEGER NOT NULL,
  skipped_mode TEXT NOT NULL,
  command TEXT NOT NULL,
  reason TEXT NOT NULL,
  skipped_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS process_workflows (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  step_count INTEGER NOT NULL DEFAULT 0,
  completed_count INTEGER NOT NULL DEFAULT 0,
  manifest_path TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- Session Persistence (#7)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  title TEXT,
  model TEXT,
  provider TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  token_count INTEGER NOT NULL DEFAULT 0,
  turn_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS session_turns (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  token_count INTEGER NOT NULL DEFAULT 0,
  model TEXT,
  provider TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES sessions(id)
);

CREATE INDEX IF NOT EXISTS idx_session_turns_session ON session_turns(session_id, created_at);

CREATE VIRTUAL TABLE IF NOT EXISTS session_turns_fts USING fts5(
  content,
  content=session_turns,
  content_rowid=rowid
);

CREATE TRIGGER IF NOT EXISTS session_turns_ai AFTER INSERT ON session_turns BEGIN
  INSERT INTO session_turns_fts(rowid, content) VALUES (new.rowid, new.content);
END;

CREATE TRIGGER IF NOT EXISTS session_turns_au AFTER UPDATE ON session_turns BEGIN
  INSERT INTO session_turns_fts(session_turns_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
  INSERT INTO session_turns_fts(rowid, content) VALUES (new.rowid, new.content);
END;

CREATE TRIGGER IF NOT EXISTS session_turns_ad AFTER DELETE ON session_turns BEGIN
  INSERT INTO session_turns_fts(session_turns_fts, rowid, content) VALUES ('delete', old.rowid, old.content);
END;

-- ---------------------------------------------------------------------------
-- Cron Scheduler (#6 — tables created in Phase A for forward compat)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  expression TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  tool_input TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  lock_holder TEXT,
  last_run_at TEXT,
  next_run_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS job_runs (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  output TEXT,
  error TEXT,
  FOREIGN KEY (job_id) REFERENCES scheduled_jobs(id)
);

CREATE INDEX IF NOT EXISTS idx_job_runs_job ON job_runs(job_id, started_at);

-- ---------------------------------------------------------------------------
-- User Auth (#27 — tables created in Phase A for forward compat)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_permissions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  permission TEXT NOT NULL,
  granted_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_user_permissions_user ON user_permissions(user_id);

-- ---------------------------------------------------------------------------
-- Sandbox Sessions (#14 — Phase E: Execution Environments)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS sandbox_sessions (
  id TEXT PRIMARY KEY,
  policy TEXT NOT NULL DEFAULT 'strict',
  cwd TEXT NOT NULL,
  command TEXT,
  exit_code INTEGER,
  timed_out INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER,
  status TEXT NOT NULL DEFAULT 'idle',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_sandbox_sessions_status ON sandbox_sessions(status);

-- ---------------------------------------------------------------------------
-- Code Executions (#30 — Phase E: Execution Environments)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS code_executions (
  id TEXT PRIMARY KEY,
  language TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  exit_code INTEGER,
  timed_out INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER,
  truncated INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_code_executions_language ON code_executions(language);

-- ---------------------------------------------------------------------------
-- Subagent Runs (#19 — Phase F: Multi-Model Intelligence)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS subagent_runs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  model TEXT NOT NULL,
  provider TEXT NOT NULL,
  strategy TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  output TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  duration_ms INTEGER,
  error TEXT,
  parent_run_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_subagent_runs_status ON subagent_runs(status);
CREATE INDEX IF NOT EXISTS idx_subagent_runs_parent ON subagent_runs(parent_run_id);

-- ---------------------------------------------------------------------------
-- Browser Sessions (#15 — Phase F: Multi-Model Intelligence)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS browser_sessions (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'idle',
  current_url TEXT,
  title TEXT,
  action_count INTEGER NOT NULL DEFAULT 0,
  config TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  closed_at TEXT
);

-- ---------------------------------------------------------------------------
-- Approval Requests (#17 — Phase F: Multi-Model Intelligence)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS approval_requests (
  id TEXT PRIMARY KEY,
  command TEXT NOT NULL,
  risk_level TEXT NOT NULL,
  matched_rules TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  requested_by TEXT NOT NULL,
  resolution TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_approval_requests_status ON approval_requests(status);

-- ---------------------------------------------------------------------------
-- Mixture-of-Agents Runs (#18 — Phase G: Synthesis)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS moa_runs (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending',
  layer_count INTEGER NOT NULL,
  total_proposals INTEGER NOT NULL DEFAULT 0,
  final_output TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER,
  error TEXT,
  config TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_moa_runs_status ON moa_runs(status);

CREATE TABLE IF NOT EXISTS moa_proposals (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  layer_index INTEGER NOT NULL,
  agent_index INTEGER NOT NULL,
  agent_name TEXT NOT NULL,
  model TEXT NOT NULL,
  provider TEXT NOT NULL,
  output TEXT,
  score REAL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  duration_ms INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (run_id) REFERENCES moa_runs(id)
);

CREATE INDEX IF NOT EXISTS idx_moa_proposals_run ON moa_proposals(run_id, layer_index);
`;

export const DAG_NODE_MIGRATIONS = `
ALTER TABLE dag_nodes ADD COLUMN node_type TEXT NOT NULL DEFAULT 'implementation';
ALTER TABLE dag_nodes ADD COLUMN command TEXT;
ALTER TABLE dag_nodes ADD COLUMN expected_output TEXT;
`;
