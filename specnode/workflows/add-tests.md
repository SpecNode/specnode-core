---
name: add-tests
version: 1.1.0
description: "Orchestrates criteria-driven test generation with framework detection and execution"
triggered-by: sn:util:tests
pulse: true
budget-sensitivity: standard
agents:
  - sn-executor
---

## <purpose>
  Generate runnable test files from a phase's acceptance criteria, detect the project's test framework, and verify tests pass. Without this workflow, tests would be reverse-engineered from code (testing what it does, not what it should do) or hand-written without criteria traceability.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/phases/{N}-{slug}/{N}-PLAN.md",
      "@.planning/phases/{N}-{slug}/{N}-SUMMARY.md"
    ],
    inheritance: "Project constraints"
  }

  RETURNS: {
    success: "TESTS_WRITTEN(count, pass, fail)",
    failure: "FAILED(testing, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "TESTS_WRITTEN_WITH_FAILURES(count, pass, fail)"
  }

  PRODUCES: [
    "Test files per project conventions (locations vary by framework)"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-PLAN.md", "@.planning/phases/{N}-{slug}/{N}-SUMMARY.md"]
  REFERENCES: ["@specnode/references/tdd.md"]
  AGENTS:     ["@agents/sn-executor.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Framework Detection
  <!-- Condition: always -->

  1. VALIDATE: Detect test framework per TEST-PATTERN-1.
     - Check config files: jest.config*, vitest.config*, .mocharc*, pytest.ini*, pyproject.toml
     - Check existing test files for import patterns
     - IF no framework detected: ASK_USER "No test framework detected. Which should we use?"

  ### Phase B — Criteria Extraction
  <!-- Condition: always -->

  2. READ: {N}-PLAN.md for acceptance criteria from each task.

  3. Map criteria to test cases per TEST-PATTERN-2:
     - Each criterion → at least one test (per TEST-2)
     - Group by source file or feature area (per TEST-5)
     - Name tests with criterion reference: "[CRITERION-{N}] {description}"

  ### Phase C — Test Generation
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Criteria-to-test mapping, framework details, file paths"
    DISCARD: "Raw PLAN.md content, framework detection search results"
  </context_filter>

  4. SPAWN: @agents/sn-executor.md
     MODEL: balanced
     INPUT: {
       objective: "Generate test files for phase {N} acceptance criteria",
       files_to_read: ["{N}-PLAN.md", ".planning/PROJECT.md"],
       constraints: "Use {detected_framework}. Tests must be runnable (per TEST-4).",
       tasks: "{criteria-to-test mapping with file paths}"
     }
     AWAIT: WAVE_COMPLETE | TASK_FAILED

  5. BRANCH:
     - IF TASK_FAILED: RETURN FAILED(testing, "Could not generate test files — {reason}")
     - IF WAVE_COMPLETE: continue

  ### Phase D — Execution
  <!-- Condition: always (per TEST-6) -->

  6. VALIDATE: Run generated tests via framework CLI.
     - Record pass/fail counts
     - IF all pass: RETURN TESTS_WRITTEN(count, pass, 0)
     - IF some fail: RETURN TESTS_WRITTEN_WITH_FAILURES(count, pass, fail)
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
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', {test_count, pass_count, fail_count})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before step 4 SPAWN sn-executor",
    payload: "{ agent_id: 'sn-executor', model_tier: 'BALANCED', input_context_tokens, workflow: 'add-tests', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after step 4 AWAIT resolution",
    payload: "{ agent_id: 'sn-executor', status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after Phase C completion",
    payload: "{ workflow: 'add-tests', phase_step: 'test-generation', completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "No framework detected and user doesn't specify one",
    action: "RETURN FAILED(testing, 'No test framework available')",
    rollback: "None"
  }

  PHASE_C_FAILURE: {
    trigger: "Test generation agent fails",
    action: "RETURN FAILED(testing, reason)",
    rollback: "Delete partially generated test files"
  }
</error_protocol>

## <success_criteria>
  - [ ] Test framework detected or user-specified (per TEST-3)
  - [ ] Every acceptance criterion has at least one test (per TEST-2)
  - [ ] Tests are runnable without manual setup (per TEST-4)
  - [ ] Tests were executed after generation (per TEST-6)
  - [ ] Return value matches declared RETURNS
</success_criteria>
