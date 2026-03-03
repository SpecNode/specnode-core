/**
 * Verification script for Plan 04-01: Schema Evolution & MemoryManager
 *
 * Confirms:
 *   1. dag_nodes has node_type, command, expected_output columns
 *   2. node_dependencies junction table is the sole dependency mechanism
 *   3. adrs table exists
 *   4. adrs_fts virtual table exists
 *   5. FTS5 insert/search with BM25 ranking works
 *   6. dag_node with node_type='test' and command round-trips
 */

import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { StateManager } from './core/StateManager.js';
import { MemoryManager } from './core/memory/MemoryManager.js';
import { mkdir, rm } from 'fs/promises';

const TEST_DB = join(tmpdir(), `specnode-verify-04-01-${Date.now()}.db`);
const TEST_ADRS_DIR = join(tmpdir(), `specnode-adrs-${Date.now()}`);

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  [PASS] ${label}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
    failed++;
  }
}

async function main() {
  console.log('\n=== SpecNode 04-01 Schema Verification ===\n');

  const sm = new StateManager(TEST_DB);
  sm.initialize();

  try {
    // --- 1. dag_nodes columns ---
    console.log('1. dag_nodes column verification');
    check('node_type column exists', sm.columnExists('dag_nodes', 'node_type'));
    check('command column exists', sm.columnExists('dag_nodes', 'command'));
    check('expected_output column exists', sm.columnExists('dag_nodes', 'expected_output'));

    // --- 2. node_dependencies junction table ---
    console.log('\n2. node_dependencies junction table');
    check('node_dependencies table exists', sm.tableExists('node_dependencies'));

    // --- 3. adrs table ---
    console.log('\n3. adrs table');
    check('adrs table exists', sm.tableExists('adrs'));
    check('adrs columns: id', sm.columnExists('adrs', 'id'));
    check('adrs columns: title', sm.columnExists('adrs', 'title'));
    check('adrs columns: content', sm.columnExists('adrs', 'content'));
    check('adrs columns: status', sm.columnExists('adrs', 'status'));
    check('adrs columns: superseded_by', sm.columnExists('adrs', 'superseded_by'));
    check('adrs columns: created_at', sm.columnExists('adrs', 'created_at'));
    check('adrs columns: updated_at', sm.columnExists('adrs', 'updated_at'));

    // --- 4. adrs_fts virtual table ---
    console.log('\n4. adrs_fts FTS5 virtual table');
    const db = sm.getDb();
    const ftsRow = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='adrs_fts'"
    ).get();
    check('adrs_fts virtual table exists', !!ftsRow);

    // --- 5. FTS5 insert and BM25 search ---
    console.log('\n5. FTS5 search with BM25 ranking');

    const id1 = sm.createADR(
      'Use better-sqlite3 for deterministic state tracking',
      'We chose better-sqlite3 because it is synchronous and avoids async complexity. WAL mode provides safe concurrent reads.'
    );
    const id2 = sm.createADR(
      'Nyquist Rule: every plan node must have a validation command',
      'No plan node can be marked complete without an automated validation test. This enforces correctness by construction.'
    );
    const id3 = sm.createADR(
      'Commander.js for modular CLI command loading',
      'Commander.js supports dynamic-import patterns enabling lazy loading of command modules.'
    );

    check('createADR returns string id', typeof id1 === 'string' && id1.length > 0);

    // Search for relevant ADRs
    // Note: FTS5 default tokenizer splits on hyphens, so "better-sqlite3" tokenizes to
    // ["better", "sqlite3"]. Search with individual tokens or use prefix search.
    const sqliteResults = sm.searchADRs('WAL');
    check(
      'FTS5 search "WAL" returns results',
      sqliteResults.length > 0,
      `got ${sqliteResults.length}`
    );
    check(
      'FTS5 search "WAL" returns the sqlite ADR',
      sqliteResults.some((r) => r.id === id1),
      `ids: ${sqliteResults.map((r) => r.id).join(', ')}`
    );

    const validationResults = sm.searchADRs('validation command');
    check(
      'FTS5 search "validation command" returns Nyquist ADR',
      validationResults.some((r) => r.id === id2)
    );

    // --- 5b. getADR and getActiveADRs ---
    const fetched = sm.getADR(id1);
    check('getADR returns correct record', fetched?.id === id1);
    check('getADR title matches', !!(fetched?.title.includes('better-sqlite3')));

    const active = sm.getActiveADRs();
    check('getActiveADRs returns all 3 active ADRs', active.length === 3);

    // --- 5c. supersedeADR ---
    const newId = sm.createADR(
      'Use better-sqlite3 with FTS5 extension',
      'Supersedes the original better-sqlite3 ADR to document FTS5 usage for ADR search.'
    );
    sm.supersedeADR(id1, newId);
    const superseded = sm.getADR(id1);
    check('supersedeADR sets status=superseded', superseded?.status === 'superseded');
    check('supersedeADR sets superseded_by', superseded?.superseded_by === newId);

    const activeAfter = sm.getActiveADRs();
    check(
      'getActiveADRs excludes superseded ADR',
      !activeAfter.some((r) => r.id === id1),
      `active ids: ${activeAfter.map((r) => r.id).join(', ')}`
    );

    // --- 6. dag_node with node_type='test' and command ---
    console.log('\n6. dag_node with node_type and command round-trip');

    // Need a project, milestone, and phase first (FK chain)
    const projectId = sm.createProject('verify-project');
    const milestoneId = randomUUID();
    db.prepare('INSERT INTO milestones (id, project_id, name) VALUES (?, ?, ?)').run(
      milestoneId,
      projectId,
      'verify-milestone'
    );
    const phaseId = randomUUID();
    db.prepare('INSERT INTO phases (id, milestone_id, name) VALUES (?, ?, ?)').run(
      phaseId,
      milestoneId,
      'verify-phase'
    );

    const nodeId = randomUUID();
    db.prepare(
      `INSERT INTO dag_nodes (id, phase_id, name, node_type, command, expected_output)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      nodeId,
      phaseId,
      'run-tests',
      'test',
      'npm test',
      'All tests passed'
    );

    const nodes = sm.getDagNodes();
    const testNode = nodes.find((n) => n.id === nodeId);
    check('dag_node with node_type=test inserted', !!testNode);
    check('node_type round-trips correctly', testNode?.node_type === 'test');
    check('command round-trips correctly', testNode?.command === 'npm test');
    check('expected_output round-trips correctly', testNode?.expected_output === 'All tests passed');

    // --- 7. MemoryManager sync ---
    console.log('\n7. MemoryManager disk <-> DB sync');
    await mkdir(TEST_ADRS_DIR, { recursive: true });
    const mm = new MemoryManager(sm, TEST_ADRS_DIR);

    // Write an ADR markdown file to disk
    const { writeFile } = await import('fs/promises');
    const adrContent = `# TypeScript strict mode required

All source files must be compiled with strict: true.
This prevents null pointer issues and improves type safety.`;
    await writeFile(join(TEST_ADRS_DIR, 'adr-ts-strict.md'), adrContent, 'utf-8');

    await mm.sync();

    // Confirm disk ADR was synced to DB
    const diskSynced = sm.getADR('adr-ts-strict');
    check('sync() imports disk ADR into DB', !!diskSynced, diskSynced?.id);
    check('sync() disk ADR title parsed from heading', diskSynced?.title === 'TypeScript strict mode required');
    check('sync() disk ADR content trimmed', !!(diskSynced?.content?.includes('strict: true')));

    // Confirm DB-only ADR (id2 = Nyquist) gets written to disk
    const { readdir: rd } = await import('fs/promises');
    const diskFiles = await rd(TEST_ADRS_DIR);
    check(
      'sync() writes DB-only ADR to disk',
      diskFiles.some((f) => f.endsWith('.md') && !f.includes('adr-ts-strict')),
      `files: ${diskFiles.join(', ')}`
    );

    // Confirm search works via MemoryManager
    const mmResults = mm.search('TypeScript strict');
    check('MemoryManager.search() delegates to FTS5', mmResults.length > 0);

    // getRelevantContext
    const ctxResults = mm.getRelevantContext(['TypeScript', 'validation']);
    check('getRelevantContext returns relevant ADRs', ctxResults.length > 0);

  } finally {
    sm.close();

    // Cleanup temp files
    try {
      await rm(TEST_ADRS_DIR, { recursive: true, force: true });
    } catch {
      // ignore
    }

    // Note: DB file left for inspection — remove manually if needed
  }

  // --- Summary ---
  console.log('\n=== Results ===');
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);

  if (failed > 0) {
    console.error('\nSome checks failed. See above for details.');
    process.exit(1);
  } else {
    console.log('\nAll checks passed.');
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Verification script error:', err);
  process.exit(1);
});
