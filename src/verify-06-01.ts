/**
 * Integration verification for Phase 06, Plan 01.
 *
 * Verifies:
 *   1. StateManager initialises and `abstract` column is present on dag_nodes.
 *   2. A node with an abstract can be inserted and retrieved (round-trip).
 */

import { StateManager } from './core/StateManager.js';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

function pass(msg: string) {
  console.log(`  PASS  ${msg}`);
}

function fail(msg: string): never {
  console.error(`  FAIL  ${msg}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Setup: create a temporary DB in a temp directory
// ---------------------------------------------------------------------------

const tmpDir = mkdtempSync(join(tmpdir(), 'specnode-verify-06-01-'));
const dbPath = join(tmpDir, 'state.db');

let sm: StateManager;

try {
  sm = new StateManager(dbPath);
  sm.initialize();
} catch (err) {
  fail(`StateManager initialisation threw: ${err}`);
}

// ---------------------------------------------------------------------------
// Test 1: abstract column exists after initialise()
// ---------------------------------------------------------------------------

const hasAbstract = sm.columnExists('dag_nodes', 'abstract');
if (!hasAbstract) {
  fail('column abstract does NOT exist on dag_nodes after StateManager.initialize()');
}
pass('abstract column exists on dag_nodes');

// ---------------------------------------------------------------------------
// Test 2: round-trip — insert a node with abstract, retrieve it
// ---------------------------------------------------------------------------

// We need a minimal project + milestone + phase row first (FK constraints).
const projectId = 'proj-verify-01';
const milestoneId = 'mile-verify-01';
const phaseId = 'phase-verify-01';
const nodeId = 'node-verify-01';
const abstractText = 'Verify that the abstract column survives a full insert/select round-trip.';

const db = sm.getDb();

db.prepare('INSERT INTO projects (id, name) VALUES (?, ?)').run(projectId, 'Verify Project');
db.prepare('INSERT INTO milestones (id, project_id, name) VALUES (?, ?, ?)').run(milestoneId, projectId, 'M1');
db.prepare('INSERT INTO phases (id, milestone_id, name) VALUES (?, ?, ?)').run(phaseId, milestoneId, 'P1');

db.prepare(
  `INSERT INTO dag_nodes
   (id, phase_id, name, status, node_type, command, expected_output, abstract, retry_count)
   VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, 0)`
).run(nodeId, phaseId, 'Verify Node', 'implementation', 'echo ok', null, abstractText);

const row = db.prepare('SELECT * FROM dag_nodes WHERE id = ?').get(nodeId) as Record<string, unknown> | undefined;

if (!row) {
  fail(`node ${nodeId} not found after insert`);
}

if (row['abstract'] !== abstractText) {
  fail(`abstract mismatch: expected "${abstractText}", got "${String(row['abstract'])}"`);
}
pass(`abstract field round-trip: "${String(row['abstract'])}"`);

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

sm.close();
rmSync(tmpDir, { recursive: true, force: true });

console.log('\nAll checks passed — Phase 06 Plan 01 integration verified.');
