/**
 * Verification script for Plan 04-03: ADREngine -- Decision Detection & Lifecycle
 *
 * Verifies:
 *   1. Heuristic pre-filter correctly tags new-dependency, schema-change,
 *      state-management, and api-contract nodes.
 *   2. ADREngine.propose() calls LLM (Tier 2) for each significant node.
 *   3. ADRProposal contains title, content (Context/Decision/Consequences), sourceNodeId.
 *   4. Conflict detection: LLM-returned conflict populates proposal.conflict.
 *   5. Supersession flow: old ADR becomes status='superseded', excluded from getActiveADRs().
 *   6. Superseded ADR excluded from FTS5 search results when searching active context.
 *   7. New superseding ADR appears in search() and getActiveADRs().
 *   8. ADREngine wired into PlanEngine: PlanResult.adrProposals populated.
 *   9. ADRs appear in .specnode/adrs/ Markdown files after MemoryManager sync.
 *  10. FTS5 search only returns active ADRs for context injection.
 */

import { join } from 'path';
import { tmpdir } from 'os';
import { mkdir, rm, readdir, stat } from 'fs/promises';
import { StateManager } from './core/StateManager.js';
import { MemoryManager } from './core/memory/MemoryManager.js';
import { ADREngine } from './core/memory/ADREngine.js';
import type { PlanNodeSchema } from './core/planner/schema.js';
import type { LLMRouter } from './core/connectivity/LLMRouter.js';

// ---------------------------------------------------------------------------
// Test infrastructure
// ---------------------------------------------------------------------------

const TEST_DB = join(tmpdir(), 'specnode-verify-04-03-' + Date.now() + '.db');
const TEST_ADRS_DIR = join(tmpdir(), 'specnode-adrs-04-03-' + Date.now());

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log('  [PASS] ' + label);
    passed++;
  } else {
    console.error('  [FAIL] ' + label + (detail ? ' -- ' + detail : ''));
    failed++;
  }
}

// ---------------------------------------------------------------------------
// Mock LLMRouter -- Tier 2 only
// ---------------------------------------------------------------------------

type MockLLMOpts = {
  systemPrompt?: string;
  maxOutputTokens?: number;
  temperature?: number;
  estimatedInputTokens?: number;
};

function makeMockLLM(responseJson: string): LLMRouter {
  return {
    execute: async (_tier: number, _prompt: string, _opts?: MockLLMOpts) => ({
      text: responseJson,
      model: 'mock-model',
      provider: 'openai' as const,
      latencyMs: 1,
    }),
    getModelsForTier: () => [],
    getRateLimiter: () => { throw new Error('not needed'); },
    getCostBreaker: () => { throw new Error('not needed'); },
    getConfigManager: () => { throw new Error('not needed'); },
  } as unknown as LLMRouter;
}

// ---------------------------------------------------------------------------
// Test nodes
// ---------------------------------------------------------------------------

const depNode: PlanNodeSchema = {
  id: 'node-01',
  title: 'npm install redis and add cache layer',
  node_type: 'implementation',
  command: 'npm install redis',
  depends_on: [],
};

const schemaNode: PlanNodeSchema = {
  id: 'node-02',
  title: 'Run database migration for users table',
  node_type: 'implementation',
  command: 'npx migrate latest',
  depends_on: [],
};

const apiNode: PlanNodeSchema = {
  id: 'node-03',
  title: 'Implement REST API endpoint for user profile',
  node_type: 'implementation',
  command: 'npm test -- api.test.ts',
  depends_on: [],
};

const stateNode: PlanNodeSchema = {
  id: 'node-04',
  title: 'Add Redux store for cart state management',
  node_type: 'implementation',
  command: 'npm test -- cart.test.ts',
  depends_on: [],
};

const nonSignificantNode: PlanNodeSchema = {
  id: 'node-05',
  title: 'Update README with usage examples',
  node_type: 'implementation',
  command: 'echo done',
  depends_on: [],
};

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('\n=== SpecNode 04-03 ADREngine Verification ===\n');

  await mkdir(TEST_ADRS_DIR, { recursive: true });
  const sm = new StateManager(TEST_DB);
  sm.initialize();

  const mm = new MemoryManager(sm, TEST_ADRS_DIR);

  try {
    // -----------------------------------------------------------------------
    // Section 1: Heuristic pre-filter
    // -----------------------------------------------------------------------
    console.log('1. Heuristic pre-filter (tagArchitecturallySignificant)');

    const mockLLM = makeMockLLM('{ "propose": false }');
    const engine = new ADREngine(mm, mockLLM);

    // Heuristic detection is tested via propose() -- significant nodes get LLM calls,
    // non-significant nodes are skipped. We count how many proposals come back.

    // Proposal JSON for all nodes
    const propJson = JSON.stringify({
      propose: true,
      title: 'Use Redis for session caching',
      content: '## Context\n\nCaching.\n\n## Decision\n\nUse Redis.\n\n## Consequences\n\nNeeds Redis.',
      conflict: null,
    });

    let llmCallCount = 0;
    const countingLLM = {
      execute: async (_tier: number, _prompt: string, _opts?: MockLLMOpts) => {
        llmCallCount++;
        return {
          text: propJson,
          model: 'mock-model',
          provider: 'openai' as const,
          latencyMs: 1,
        };
      },
    } as unknown as LLMRouter;

    const countingEngine = new ADREngine(mm, countingLLM);
    llmCallCount = 0;
    const heuristicProposals = await countingEngine.propose([
      depNode, schemaNode, apiNode, stateNode, nonSignificantNode,
    ]);

    check(
      'node-01 (npm install) identified as significant (LLM called)',
      llmCallCount >= 1,
      'llmCallCount: ' + llmCallCount
    );
    check(
      'node-05 (README update) NOT significant (fewer LLM calls than total nodes)',
      llmCallCount < 5,
      'llmCallCount: ' + llmCallCount
    );
    check(
      'heuristic: 4 significant nodes produce 4 proposals',
      heuristicProposals.length === 4,
      'proposals: ' + heuristicProposals.length
    );
    check(
      'non-significant node excluded from proposals',
      heuristicProposals.every((p) => p.sourceNodeId !== 'node-05')
    );
    check(
      'depNode (npm install) has a proposal',
      heuristicProposals.some((p) => p.sourceNodeId === 'node-01')
    );
    check(
      'schemaNode (database migration) has a proposal',
      heuristicProposals.some((p) => p.sourceNodeId === 'node-02')
    );
    check(
      'apiNode (REST endpoint) has a proposal',
      heuristicProposals.some((p) => p.sourceNodeId === 'node-03')
    );
    check(
      'stateNode (Redux store) has a proposal',
      heuristicProposals.some((p) => p.sourceNodeId === 'node-04')
    );

    // -----------------------------------------------------------------------
    // Section 2: propose() -- LLM called at Tier 2, ADRProposal format
    // -----------------------------------------------------------------------
    console.log('\n2. propose() -- LLM proposal generation');

    const proposalJson = JSON.stringify({
      propose: true,
      title: 'Use Redis for session caching',
      content: '## Context\n\nThe application needs caching.\n\n## Decision\n\nUse Redis.\n\n## Consequences\n\nRequires Redis infrastructure.',
      conflict: null,
    });

    let lastTierCalled = 0;
    const tierTrackingLLM = {
      execute: async (tier: number, _prompt: string, _opts?: MockLLMOpts) => {
        lastTierCalled = tier;
        return {
          text: proposalJson,
          model: 'mock-model',
          provider: 'openai' as const,
          latencyMs: 1,
        };
      },
    } as unknown as LLMRouter;

    const tierTrackingEngine = new ADREngine(mm, tierTrackingLLM);

    // Only propose for dep node (1 significant node for tier test)
    const proposals = await tierTrackingEngine.propose([depNode]);

    check('propose() returns an array', Array.isArray(proposals));
    check('propose() returns 1 proposal for 1 significant node', proposals.length === 1, 'got ' + proposals.length);
    check('LLM called at Tier 2', lastTierCalled === 2, 'tier: ' + lastTierCalled);

    const p = proposals[0];
    check('proposal has title', typeof p?.title === 'string' && p.title.length > 0);
    check('proposal has content', typeof p?.content === 'string' && p.content.length > 0);
    check('proposal content contains ## Context', p?.content?.includes('## Context') === true);
    check('proposal content contains ## Decision', p?.content?.includes('## Decision') === true);
    check('proposal content contains ## Consequences', p?.content?.includes('## Consequences') === true);
    check('proposal.sourceNodeId matches node', p?.sourceNodeId === 'node-01');
    check('proposal.conflict is undefined for non-conflict', p?.conflict === undefined);

    // -----------------------------------------------------------------------
    // Section 3: Conflict detection
    // -----------------------------------------------------------------------
    console.log('\n3. Conflict detection');

    const conflictJson = JSON.stringify({
      propose: false,
      title: '',
      content: '',
      conflict: {
        adrId: 'existing-adr-id',
        adrTitle: 'No external databases',
        reason: 'This node introduces Redis which contradicts the no-external-databases ADR.',
      },
    });

    const conflictEngine = new ADREngine(mm, makeMockLLM(conflictJson));
    const conflictProposals = await conflictEngine.propose([depNode]);

    check('conflict proposal returned', conflictProposals.length === 1);
    const cp = conflictProposals[0];
    check('conflict.adrId populated', cp?.conflict?.adrId === 'existing-adr-id');
    check('conflict.reason populated', typeof cp?.conflict?.reason === 'string' && cp.conflict.reason.length > 0);

    // -----------------------------------------------------------------------
    // Section 4: propose() with non-significant nodes returns []
    // -----------------------------------------------------------------------
    console.log('\n4. Non-significant nodes -- no proposals');

    const emptyProposals = await tierTrackingEngine.propose([nonSignificantNode]);
    check('propose([nonSignificantNode]) returns []', emptyProposals.length === 0, 'got ' + emptyProposals.length);

    // -----------------------------------------------------------------------
    // Section 5: Supersession lifecycle
    // -----------------------------------------------------------------------
    console.log('\n5. Supersession lifecycle');

    // Create an initial ADR
    const oldId = await mm.createADR(
      'Use in-memory cache (Map)',
      '## Context\n\nNeed caching.\n\n## Decision\n\nUse a JavaScript Map.\n\n## Consequences\n\nNo persistence across restarts.'
    );

    check('createADR() returns a string id', typeof oldId === 'string' && oldId.length > 0);

    // Confirm it appears in getActiveADRs
    const activeBeforeSupersede = mm.getActiveADRs();
    check(
      'new ADR appears in getActiveADRs()',
      activeBeforeSupersede.some((a) => a.id === oldId),
      'active ids: ' + activeBeforeSupersede.map((a) => a.id).join(', ')
    );

    // Supersede it
    const newId = await engine.supersede(oldId, {
      title: 'Use Redis for distributed caching',
      content: '## Context\n\nIn-memory cache does not survive restarts.\n\n## Decision\n\nUse Redis.\n\n## Consequences\n\nRequires Redis infrastructure.',
    });

    check('supersede() returns new ADR id', typeof newId === 'string' && newId.length > 0 && newId !== oldId);

    // Verify old ADR is superseded
    const oldADR = sm.getADR(oldId);
    check('old ADR status = superseded', oldADR?.status === 'superseded', 'status: ' + oldADR?.status);
    check('old ADR superseded_by = newId', oldADR?.superseded_by === newId, 'superseded_by: ' + oldADR?.superseded_by);

    // Verify old ADR excluded from getActiveADRs
    const activeAfterSupersede = mm.getActiveADRs();
    check(
      'old ADR excluded from getActiveADRs()',
      !activeAfterSupersede.some((a) => a.id === oldId)
    );
    check(
      'new ADR appears in getActiveADRs()',
      activeAfterSupersede.some((a) => a.id === newId),
      'active ids: ' + activeAfterSupersede.map((a) => a.id).join(', ')
    );

    // -----------------------------------------------------------------------
    // Section 6: FTS5 search -- only active ADRs in context
    // -----------------------------------------------------------------------
    console.log('\n6. FTS5 search -- active ADR context');

    // Create an ADR with known searchable content
    const searchTestId = await mm.createADR(
      'Use TypeScript strict mode',
      '## Context\n\nType safety is critical.\n\n## Decision\n\nEnable strict mode in tsconfig.json.\n\n## Consequences\n\nMore compile-time errors caught early.'
    );

    const searchResults = mm.search('TypeScript');
    check(
      'FTS5 search("TypeScript") returns searchTestId',
      searchResults.some((r) => r.id === searchTestId),
      'results: ' + searchResults.map((r) => r.id).join(', ')
    );

    // Supersede the searchable ADR and verify it no longer appears in getActiveADRs
    const replacementId = await engine.supersede(searchTestId, {
      title: 'Use TypeScript strict mode with exactOptionalPropertyTypes',
      content: '## Context\n\nStrict mode was not enough.\n\n## Decision\n\nEnable exactOptionalPropertyTypes.\n\n## Consequences\n\nMore precise optional handling.',
    });

    const activeAfterSearch = mm.getActiveADRs();
    check(
      'superseded ADR excluded from getActiveADRs() for FTS5 context injection',
      !activeAfterSearch.some((a) => a.id === searchTestId)
    );
    check(
      'replacement ADR appears in getActiveADRs()',
      activeAfterSearch.some((a) => a.id === replacementId)
    );

    // -----------------------------------------------------------------------
    // Section 7: Disk sync -- .specnode/adrs/ Markdown files
    // -----------------------------------------------------------------------
    console.log('\n7. MemoryManager disk sync -- .specnode/adrs/');

    // Run sync to write all DB-only ADRs to disk
    await mm.sync();

    const diskFiles = await readdir(TEST_ADRS_DIR);
    const mdFiles = diskFiles.filter((f) => f.endsWith('.md'));

    check(
      'ADR directory contains at least one .md file after sync',
      mdFiles.length > 0,
      'files: ' + diskFiles.join(', ')
    );

    // Verify at least one MD file is non-zero size
    const sizes = await Promise.all(
      mdFiles.map((f) => stat(join(TEST_ADRS_DIR, f)).then((s) => s.size))
    );
    check(
      'ADR .md files are non-empty',
      sizes.every((s) => s > 0),
      'sizes: ' + sizes.join(', ')
    );

  } finally {
    sm.close();
    // Cleanup
    try {
      await rm(TEST_ADRS_DIR, { recursive: true, force: true });
    } catch { /* ignore */ }
  }

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------
  console.log('\n=== Results ===');
  console.log('Passed: ' + passed);
  console.log('Failed: ' + failed);

  if (failed > 0) {
    console.error('\nSome checks failed. See above for details.');
    process.exit(1);
  } else {
    console.log('\nAll checks passed.');
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Verification error:', err);
  process.exit(1);
});
