---
name: map-codebase
version: 1.0.1
description: "Orchestrates parallel codebase analysis across concern domains via mapper coordinator"
triggered-by: sn:project:map
pulse: true
budget-sensitivity: standard
agents:
  - sn-codebase-mapper
---

## <purpose>
  Produce structured codebase analysis documents that planning agents can reference. The mapper coordinator handles dynamic segmentation and parallel worker dispatch — this workflow handles the orchestration shell: pre-flight checks, coordinator spawn, artifact verification, and commit.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (none expected)",
    flags: ["--focus: 'all' | 'tech' | 'arch' | 'quality' — narrows analysis scope"],
    state: "@.planning/STATE.md",
    context: ["@.planning/PROJECT.md"],
    inheritance: "Project constraints"
  }

  RETURNS: {
    success: "MAPPING_COMPLETE",
    failure: "FAILED(mapping, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "CHECKPOINT(details)"
  }

  PRODUCES: [
    ".planning/codebase/STACK.md",
    ".planning/codebase/ARCHITECTURE.md",
    ".planning/codebase/CONVENTIONS.md",
    ".planning/codebase/TESTING.md",
    ".planning/codebase/CONCERNS.md",
    ".planning/codebase/STRUCTURE.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      []
  REFERENCES: []
  AGENTS:     ["@agents/sn-codebase-mapper.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Mapping
  <!-- Condition: always -->

  1. SPAWN: @agents/sn-codebase-mapper.md
     MODEL: balanced
     INPUT: {
       objective: "Map codebase across specified focus areas",
       files_to_read: [],
       constraints: "from inheritance",
       focus: "{--focus value or 'all'}"
     }
     AWAIT: SWARM_SUCCESS | SWARM_PARTIAL | SWARM_FAILED

  2. BRANCH:
     - IF SWARM_FAILED: RETURN FAILED(mapping, "Codebase mapping failed — see coordinator errors")
     - IF SWARM_PARTIAL: continue (partial results are still valuable)
     - IF SWARM_SUCCESS: continue

  ### Phase B — Verification
  <!-- Condition: always -->

  3. VALIDATE: Check that expected output documents exist in .planning/codebase/.
     - IF missing critical documents: RETURN FAILED(mapping, "Missing output documents")
     - IF all present: continue

  4. RETURN MAPPING_COMPLETE
  <!-- Session Learning: Update — @specnode/references/session-learning.md -->
  <!-- After agent return, check findings against session-learnings.json patterns.
       If match: increment occurrences, update last_seen per SL-PATTERN-1.
       If new: add entry with occurrences=1.
       Write updated session-learnings.json. -->

</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', drift_score)"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before SPAWN sn-codebase-mapper coordinator",
    payload: "{ agent_id: 'sn-codebase-mapper', model_tier: 'BALANCED', input_context_tokens, workflow: 'map-codebase', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after coordinator AWAIT resolution",
    payload: "{ agent_id: 'sn-codebase-mapper', status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after mapping completion",
    payload: "{ workflow: 'map-codebase', completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Coordinator returns SWARM_FAILED",
    action: "RETURN FAILED(mapping, reason)",
    rollback: "Delete partial .planning/codebase/ contents"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Large codebase causes timeout",
    action: "Snapshot to .planning/debug/map-codebase-timeout.md. RETURN FAILED(timeout, reason)",
    rollback: "Preserve completed segment outputs"
  }
</error_protocol>

## <success_criteria>
  - [ ] All focus-requested documents exist in .planning/codebase/
  - [ ] Documents contain substantiated findings with file citations
  - [ ] Return value matches declared RETURNS
</success_criteria>
