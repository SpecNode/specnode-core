/**
 * verify-04-02.ts — PlanEngine + toposort + schema end-to-end verification.
 * Run after build: node dist/verify-04-02.js
 *
 * Checks:
 *   1. parsePlanOutput() handles valid JSON array
 *   2. parsePlanOutput() handles markdown fences
 *   3. parsePlanOutput() handles { nodes: [...] } wrapper
 *   4. parsePlanOutput() rejects malformed input
 *   5. toposort() returns correct order
 *   6. detectCycle() detects cycles, returns null for acyclic
 *   7. getWaves() groups independent nodes into parallel waves
 *   8. manual_confirmation node blocks downstream waves
 *   9. PlanEngine.generate() calls LLMRouter at Tier 3
 *  10. PlanEngine injects repomap + ADR context into prompt
 *  11. Nyquist Rule: stub test nodes auto-generated for missing test deps
 *  12. persist() atomically writes nodes + deps to dag_nodes + node_dependencies
 *  13. Every implementation node has a test dependency after enforcement
 */
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { mkdir, rm } from 'fs/promises';

import { parsePlanOutput } from './core/planner/schema.js';
import { toposort, detectCycle, getWaves } from './core/planner/toposort.js';
import { PlanEngine } from './core/planner/PlanEngine.js';
import { StateManager } from './core/StateManager.js';
import { MemoryManager } from './core/memory/MemoryManager.js';
import { MapperEngine } from './core/mapper/MapperEngine.js';
import type { PlanNodeSchema } from './core/planner/schema.js';
import type { LLMRouter } from './core/connectivity/LLMRouter.js';
import type { LLMResponse, CognitiveTier } from './core/connectivity/types.js';

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, detail?: string): void {
  if (condition) {
    console.log('  PASS: ' + label);
    passed++;
  } else {
    console.error('  FAIL: ' + label + (detail ? ' — ' + detail : ''));
    failed++;
  }
}

// ---------------------------------------------------------------------------
// Mock LLMRouter
// ---------------------------------------------------------------------------

function createMockRouter(responseText: string): {
  router: LLMRouter;
  lastTier: { value: CognitiveTier | null };
  lastPrompt: { value: string };
} {
  const lastTier: { value: CognitiveTier | null } = { value: null };
  const lastPrompt: { value: string } = { value: '' };
  const router = {
    async execute(tier: CognitiveTier, prompt: string): Promise<LLMResponse> {
      lastTier.value = tier;
      lastPrompt.value = prompt;
      return {
        text: responseText,
        model: 'mock-model',
        provider: 'anthropic',
        latencyMs: 0,
        usage: { promptTokens: 50, completionTokens: 100, totalTokens: 150 },
      };
    },
    getModelsForTier: () => [],
    getRateLimiter: () => null as never,
    getCostBreaker: () => null as never,
    getConfigManager: () => null as never,
  } as unknown as LLMRouter;
  return { router, lastTier, lastPrompt };
}

// ---------------------------------------------------------------------------
// Sample plan JSON fixtures
// ---------------------------------------------------------------------------

const PLAN_WITH_TESTS = JSON.stringify([
  { id: 'node-01', title: 'Write login tests', node_type: 'test', command: 'npm test -- --grep login', depends_on: [] },
  { id: 'node-02', title: 'Implement login form', node_type: 'implementation', command: 'tsc --noEmit', depends_on: ['node-01'] },
  { id: 'node-03', title: 'Manual UX review', node_type: 'manual_confirmation', command: 'echo review', depends_on: ['node-02'] },
]);

const PLAN_MISSING_TEST = JSON.stringify([
  { id: 'node-01', title: 'Implement payment gateway', node_type: 'implementation', command: 'tsc --noEmit', depends_on: [] },
]);

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('\n=== SpecNode 04-02 PlanEngine Verification ===\n');

  // -------------------------------------------------------------------------
  // 1. parsePlanOutput - valid JSON
  // -------------------------------------------------------------------------
  console.log('[1] parsePlanOutput - valid JSON array');
  const validJson = JSON.stringify([
    { id: 'node-01', title: 'Write test', node_type: 'test', command: 'npm test', depends_on: [] },
    { id: 'node-02', title: 'Implement feature', node_type: 'implementation', command: 'tsc --noEmit', depends_on: ['node-01'] },
  ]);
  const parsed1 = parsePlanOutput(validJson);
  check('Returns 2 nodes', parsed1.length === 2);
  check('First node is test type', parsed1[0].node_type === 'test');
  check('Second node depends on first', parsed1[1].depends_on.includes('node-01'));

  // -------------------------------------------------------------------------
  // 2. parsePlanOutput - markdown fences
  // -------------------------------------------------------------------------
  console.log('\n[2] parsePlanOutput - markdown fences');
  const fencedJson = '```json\n' + validJson + '\n```';
  const parsed2 = parsePlanOutput(fencedJson);
  check('Handles markdown fences', parsed2.length === 2);

  // -------------------------------------------------------------------------
  // 3. parsePlanOutput - { nodes: [...] } wrapper
  // -------------------------------------------------------------------------
  console.log('\n[3] parsePlanOutput - { nodes: [...] } wrapper');
  const wrapped = JSON.stringify({ nodes: JSON.parse(validJson) });
  const parsed3 = parsePlanOutput(wrapped);
  check('Handles nodes wrapper', parsed3.length === 2);

  // -------------------------------------------------------------------------
  // 4. parsePlanOutput - malformed input
  // -------------------------------------------------------------------------
  console.log('\n[4] parsePlanOutput - malformed input');
  let threw = false;
  try { parsePlanOutput('not valid json at all'); } catch { threw = true; }
  check('Throws on invalid input', threw);

  // -------------------------------------------------------------------------
  // 5. toposort - correct execution order
  // -------------------------------------------------------------------------
  console.log('\n[5] toposort - correct execution order');
  const linearNodes: PlanNodeSchema[] = [
    { id: 'node-01', title: 'A', node_type: 'test', command: '', depends_on: [] },
    { id: 'node-02', title: 'B', node_type: 'implementation', command: '', depends_on: ['node-01'] },
    { id: 'node-03', title: 'C', node_type: 'implementation', command: '', depends_on: ['node-02'] },
  ];
  const order = toposort(linearNodes);
  check('All 3 nodes ordered', order.length === 3);
  check('node-01 before node-02', order.indexOf('node-01') < order.indexOf('node-02'));
  check('node-02 before node-03', order.indexOf('node-02') < order.indexOf('node-03'));

  // -------------------------------------------------------------------------
  // 6. detectCycle - cycle detection
  // -------------------------------------------------------------------------
  console.log('\n[6] detectCycle - cycle detection');
  const cyclicNodes: PlanNodeSchema[] = [
    { id: 'node-01', title: 'A', node_type: 'test', command: '', depends_on: ['node-03'] },
    { id: 'node-02', title: 'B', node_type: 'implementation', command: '', depends_on: ['node-01'] },
    { id: 'node-03', title: 'C', node_type: 'implementation', command: '', depends_on: ['node-02'] },
  ];
  const cycle = detectCycle(cyclicNodes);
  check('Cycle detected', cycle !== null, `path: ${cycle?.join(' → ')}`);
  check('No cycle for acyclic graph', detectCycle(linearNodes) === null);
  let toposortThrew = false;
  try { toposort(cyclicNodes); } catch { toposortThrew = true; }
  check('toposort throws on cyclic graph', toposortThrew);

  // -------------------------------------------------------------------------
  // 7. getWaves - parallel wave grouping
  // -------------------------------------------------------------------------
  console.log('\n[7] getWaves - parallel wave grouping');
  const waveNodes: PlanNodeSchema[] = [
    { id: 'node-01', title: 'A', node_type: 'test', command: '', depends_on: [] },
    { id: 'node-02', title: 'B', node_type: 'test', command: '', depends_on: [] },
    { id: 'node-03', title: 'C', node_type: 'implementation', command: '', depends_on: ['node-01', 'node-02'] },
  ];
  const waves = getWaves(waveNodes);
  check('2 waves produced', waves.length === 2);
  check('Wave 1 has 2 parallel nodes', waves[0].length === 2);
  check('Wave 2 has node-03', waves[1].includes('node-03'));

  // -------------------------------------------------------------------------
  // 8. getWaves - manual_confirmation blocks downstream
  // -------------------------------------------------------------------------
  console.log('\n[8] getWaves - manual_confirmation barrier');
  const confirmNodes: PlanNodeSchema[] = [
    { id: 'n1', title: 'Test', node_type: 'test', command: '', depends_on: [] },
    { id: 'n2', title: 'Impl', node_type: 'implementation', command: '', depends_on: ['n1'] },
    { id: 'n3', title: 'Confirm', node_type: 'manual_confirmation', command: '', depends_on: ['n2'] },
    { id: 'n4', title: 'Post-impl', node_type: 'implementation', command: '', depends_on: ['n3'] },
  ];
  const confirmWaves = getWaves(confirmNodes);
  const confirmWaveIdx = confirmWaves.findIndex(w => w.includes('n3'));
  const postWaveIdx = confirmWaves.findIndex(w => w.includes('n4'));
  check('manual_confirmation node precedes its downstream', confirmWaveIdx >= 0);
  check('downstream of manual_confirmation is in a later wave', postWaveIdx > confirmWaveIdx);

  // -------------------------------------------------------------------------
  // Database-dependent tests
  // -------------------------------------------------------------------------
  const TEST_DB = join(tmpdir(), `specnode-04-02-${Date.now()}.db`);
  const TEST_ADRS_DIR = join(tmpdir(), `specnode-adrs-04-02-${Date.now()}`);
  const TEST_ROOT = join(tmpdir(), `specnode-root-04-02-${Date.now()}`);
  await mkdir(TEST_ADRS_DIR, { recursive: true });
  await mkdir(TEST_ROOT, { recursive: true });

  const sm = new StateManager(TEST_DB);
  sm.initialize();

  const db = sm.getDb();
  const projectId = sm.createProject('verify-project');
  // Disable FK enforcement temporarily so we can insert a test phase without a real milestone
  db.pragma('foreign_keys = OFF');
  const phaseId = randomUUID();
  db.prepare(
    "INSERT INTO phases (id, milestone_id, name) VALUES (?, 'no-milestone', ?)"
  ).run(phaseId, 'verify-phase');
  db.pragma('foreign_keys = ON');
  void projectId;

  // Seed an ADR to verify context injection
  sm.createADR(
    'Use better-sqlite3 for state management',
    'All persistent state must use better-sqlite3. No ORMs.'
  );

  const mm = new MemoryManager(sm, TEST_ADRS_DIR);
  const mapperEngine = new MapperEngine(sm, TEST_ROOT);

  // -------------------------------------------------------------------------
  // 9. PlanEngine.generate() — Tier 3 call + context injection
  // -------------------------------------------------------------------------
  console.log('\n[9] PlanEngine.generate() - Tier 3 + context injection');
  const { router: r1, lastTier: lt1, lastPrompt: lp1 } = createMockRouter(PLAN_WITH_TESTS);
  const engine1 = new PlanEngine(r1, mapperEngine, sm, mm);

  const result1 = await engine1.generate('Add a user login form', phaseId);

  check('Calls LLMRouter at Tier 3', lt1.value === 3);
  check('Prompt contains requirement text', lp1.value.includes('Add a user login form'));
  check('Prompt contains ADR context (better-sqlite3)', lp1.value.includes('better-sqlite3'));
  check('Returns 3 plan nodes', result1.nodes.length === 3);
  check('Returns waves array', Array.isArray(result1.waves) && result1.waves.length > 0);
  check('Returns warnings array', Array.isArray(result1.warnings));

  // -------------------------------------------------------------------------
  // 10. Nyquist Rule enforcement
  // -------------------------------------------------------------------------
  console.log('\n[10] Nyquist Rule - stub test node auto-generation');
  const { router: r2 } = createMockRouter(PLAN_MISSING_TEST);
  const engine2 = new PlanEngine(r2, mapperEngine, sm, mm);

  const result2 = await engine2.generate('Add payment gateway integration', phaseId);

  check(
    'Stub test node auto-generated (2 nodes total)',
    result2.nodes.length === 2,
    `got ${result2.nodes.length} nodes`
  );
  check(
    'Auto-generated node has node_type=test',
    result2.nodes.some((n) => n.node_type === 'test')
  );
  check(
    'Nyquist warning emitted',
    result2.warnings.some((w) => w.toLowerCase().includes('nyquist'))
  );
  // Every implementation node must have a test dep in the result
  const implNodes = result2.nodes.filter(n => n.node_type === 'implementation');
  const testIds = new Set(result2.nodes.filter(n => n.node_type === 'test').map(n => n.id));
  const allHaveTestDep = implNodes.every(n => n.depends_on.some(dep => testIds.has(dep)));
  check('Every implementation node has a test dependency after Nyquist', allHaveTestDep);

  // -------------------------------------------------------------------------
  // 11. persist() — atomic DB write
  // -------------------------------------------------------------------------
  console.log('\n[11] persist() - atomic dag_nodes + node_dependencies write');
  result1.persist();

  const dagNodes = sm.getDagNodes();
  const planIds = result1.nodes.map(n => n.id);
  const persisted = dagNodes.filter(n => planIds.includes(n.id));

  check(
    'All 3 nodes persisted in dag_nodes',
    persisted.length === 3,
    `found ${persisted.length}`
  );
  check(
    'Test node has node_type=test in DB',
    persisted.some(n => n.node_type === 'test')
  );
  check(
    'Implementation node has node_type=implementation in DB',
    persisted.some(n => n.node_type === 'implementation')
  );
  check(
    'Manual confirmation node has node_type=manual_confirmation in DB',
    persisted.some(n => n.node_type === 'manual_confirmation')
  );

  // Verify dependency edges
  const depRows = db.prepare('SELECT * FROM node_dependencies').all() as Array<{
    upstream_id: string;
    downstream_id: string;
  }>;

  const hasEdge01to02 = depRows.some(
    r => r.upstream_id === 'node-01' && r.downstream_id === 'node-02'
  );
  const hasEdge02to03 = depRows.some(
    r => r.upstream_id === 'node-02' && r.downstream_id === 'node-03'
  );

  check('node-01 → node-02 dependency edge persisted', hasEdge01to02);
  check('node-02 → node-03 dependency edge persisted', hasEdge02to03);

  // Cleanup
  sm.close();
  try {
    await rm(TEST_ADRS_DIR, { recursive: true, force: true });
    await rm(TEST_ROOT, { recursive: true, force: true });
  } catch {
    // ignore
  }

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------
  console.log('\n' + '='.repeat(50));
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed === 0) {
    console.log('All checks passed!');
    process.exit(0);
  } else {
    console.error('Some checks failed.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Verification error:', err);
  process.exit(1);
});
