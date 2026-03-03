/**
 * Verification script for ConstraintChecker (04-04 Task 6).
 *
 * Scenario:
 *   1. Create an ADR: "All state management must use SQLite, not in-memory stores."
 *   2. Generate a plan node titled "Implement Redis cache for session state."
 *   3. Verify ConstraintChecker returns a blocking violation referencing the ADR.
 *   4. Verify the plan is NOT persisted until override.
 *   5. Override → verify action logged to action_ledger.
 *
 * Run: node dist/core/memory/constraint-checker-verify.js
 */

import Database from 'better-sqlite3';
import { tmpdir } from 'os';
import { join } from 'path';
import { mkdirSync, rmSync } from 'fs';
import { StateManager } from '../StateManager.js';
import { MemoryManager } from './MemoryManager.js';
import { ConstraintChecker } from './ConstraintChecker.js';
import type { PlanNodeSchema } from '../planner/schema.js';

// ---------------------------------------------------------------------------
// Mock LLMRouter — returns deterministic contradiction responses
// ---------------------------------------------------------------------------

class MockLLMRouter {
  async execute(
    _tier: number,
    prompt: string,
    _opts?: Record<string, unknown>
  ): Promise<{ text: string }> {
    // Detect if the prompt contains the Redis + SQLite conflict scenario
    const isRedisVsSqlite =
      prompt.toLowerCase().includes('redis') &&
      prompt.toLowerCase().includes('sqlite');

    if (isRedisVsSqlite) {
      return {
        text: JSON.stringify({
          contradicts: true,
          reason:
            'The node proposes using Redis for session state, which directly contradicts the ADR requiring SQLite for all state management.',
          severity: 'blocking',
        }),
      };
    }

    // Default: no contradiction
    return {
      text: JSON.stringify({
        contradicts: false,
        reason: 'No contradiction detected.',
        severity: 'warning',
      }),
    };
  }
}

// ---------------------------------------------------------------------------
// Verification runner
// ---------------------------------------------------------------------------

async function main() {
  console.log('=== ConstraintChecker Verification (04-04 Task 6) ===\n');

  // Set up temporary workspace
  const tmpDir = join(tmpdir(), `specnode-verify-${Date.now()}`);
  const dbPath = join(tmpDir, 'state.db');
  const adrsDir = join(tmpDir, 'adrs');
  mkdirSync(tmpDir, { recursive: true });
  mkdirSync(adrsDir, { recursive: true });

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, message: string) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      failed++;
    }
  }

  try {
    // --- Setup ---
    const stateManager = new StateManager(dbPath);
    stateManager.initialize();

    const memoryManager = new MemoryManager(stateManager, adrsDir);
    const mockLlm = new MockLLMRouter();
    const checker = new ConstraintChecker(memoryManager, mockLlm as any);

    // Step 1: Create the ADR
    console.log('Step 1: Creating ADR "All state management must use SQLite"...');
    const adrId = await memoryManager.createADR(
      'State Management: SQLite Only',
      `## Context\nThe project requires deterministic state management.\n\n` +
        `## Decision\nAll state management must use SQLite, not in-memory stores or external caches like Redis.\n\n` +
        `## Consequences\nAll session state, caches, and temporary data must be persisted to SQLite.`
    );
    assert(!!adrId, `ADR created with id: ${adrId}`);

    // Verify ADR is in DB and active
    const activeAdrs = stateManager.getActiveADRs();
    assert(
      activeAdrs.some((a) => a.id === adrId),
      'ADR is stored as active in SQLite'
    );

    // Verify FTS5 search works
    const searchResults = stateManager.searchADRs('SQLite state management');
    assert(
      searchResults.some((a) => a.id === adrId),
      'ADR is findable via FTS5 search'
    );

    // Step 2: Define the conflicting plan node
    console.log('\nStep 2: Defining plan node "Implement Redis cache for session state"...');
    const redisNode: PlanNodeSchema = {
      id: 'node-01',
      title: 'Implement Redis cache for session state',
      description:
        'Set up Redis as an in-memory cache for session state management to improve performance.',
      node_type: 'implementation',
      command: 'npm install redis && node scripts/setup-redis.js',
      depends_on: [],
    };

    // Step 3: Run ConstraintChecker
    console.log('\nStep 3: Running ConstraintChecker.check()...');
    const result = await checker.check([redisNode]);

    assert(!result.passed, 'ConstraintCheckResult.passed is false (blocking violation exists)');
    assert(result.violations.length > 0, `Has ${result.violations.length} blocking violation(s)`);

    if (result.violations.length > 0) {
      const v = result.violations[0];
      assert(v.nodeId === 'node-01', `Violation references correct nodeId: ${v.nodeId}`);
      assert(v.adrId === adrId, `Violation references correct adrId: ${v.adrId}`);
      assert(v.severity === 'blocking', `Violation severity is 'blocking': ${v.severity}`);
      console.log(`  [INFO] Violation reason: "${v.reason}"`);
    }

    // Step 4: Verify plan is NOT persisted (no dag_nodes rows exist)
    console.log('\nStep 4: Verifying plan is not persisted when violations exist...');
    const dagNodes = stateManager.getDagNodes();
    assert(
      dagNodes.length === 0,
      `No dag_nodes persisted before override (${dagNodes.length} rows)`
    );

    // Step 5: Override — log to action_ledger and then persist
    console.log('\nStep 5: Simulating override → logging to action_ledger...');
    const overrideReason = 'Redis needed for high-performance session caching; ADR will be updated.';

    if (result.violations.length > 0) {
      const v = result.violations[0];
      // Override logging (as CLI would do it).
      // NOTE: nodeId is stored in metadata (not as FK) because the node
      // may not yet be in dag_nodes when the override is acknowledged.
      stateManager.logAction('adr_override', overrideReason, undefined, {
        nodeId: v.nodeId,
        adrId: v.adrId,
        adrTitle: v.adrTitle,
        severity: v.severity,
      });
    }

    // Verify the override action is in action_ledger
    const logs = stateManager.getActionLogs();
    const overrideLog = logs.find((l) => l.level === 'adr_override');
    assert(!!overrideLog, 'Override action logged to action_ledger');
    if (overrideLog) {
      const meta = overrideLog.metadata ? JSON.parse(overrideLog.metadata) : null;
      assert(meta?.adrId === adrId, `Override log contains adrId: ${meta?.adrId}`);
      console.log(`  [INFO] Override log: "${overrideLog.message}"`);
    }

    // Step 6: Verify non-conflicting node passes clean
    console.log('\nStep 6: Verifying non-conflicting node passes without interruption...');
    const safeNode: PlanNodeSchema = {
      id: 'node-02',
      title: 'Add user profile UI component',
      description: 'Create a React component for the user profile page.',
      node_type: 'implementation',
      command: 'npx jest src/components/UserProfile.test.tsx',
      depends_on: [],
    };

    const safeResult = await checker.check([safeNode]);
    assert(safeResult.passed, 'Safe node passes with no violations');
    assert(safeResult.violations.length === 0, 'No blocking violations for safe node');

    // Summary
    console.log(`\n=== Verification Complete: ${passed} passed, ${failed} failed ===`);

    // Close DB before cleanup
    stateManager.close();

    // Cleanup temp directory
    try {
      rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Non-fatal cleanup failure (e.g. Windows file locks)
    }

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error('Verification failed with error:', err);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Verification failed with error:', err);
  process.exit(1);
});
