---
name: quick
version: 1.1.0
description: "Orchestrates rapid task execution with optional plan checking and verification"
triggered-by: sn:session:quick
pulse: true
budget-sensitivity: low
agents:
  - sn-planner
  - sn-executor
  - sn-plan-checker
  - sn-verifier
---

## <purpose>
  Execute a small, well-scoped task with SN guarantees (atomic commits, state tracking) but without the full discuss→research→plan→execute→verify pipeline. Quick mode skips research and discussion, produces a lightweight plan, and executes immediately. The --full flag enables plan checking and post-execution verification.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (task description)",
    flags: ["--full: enable plan checking (max 2 iterations) and verification"],
    state: "@.planning/STATE.md",
    context: ["@.planning/PROJECT.md"],
    inheritance: "Project constraints"
  }

  RETURNS: {
    success: "COMPLETED",
    failure: "FAILED(phase, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "NEEDS_INPUT(question)"
  }

  PRODUCES: [
    ".planning/quick/{slug}.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      []
  REFERENCES: []
  AGENTS:     ["@agents/sn-planner.md", "@agents/sn-executor.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Quick Plan
  <!-- Condition: always -->

  1. SPAWN: @agents/sn-planner.md
     MODEL: balanced
     INPUT: {
       objective: "Create quick plan for task: {task_description}",
       files_to_read: [".planning/PROJECT.md"],
       constraints: "from inheritance"
     }
     AWAIT: PLAN_COMPLETE | PLAN_FAILED

  2. BRANCH:
     - IF PLAN_FAILED: RETURN FAILED(planning, reason)
     - IF --full flag: continue to Phase B
     - ELSE: skip to Phase C

  ### Phase B — Plan Check (optional)
  <!-- Condition: if --full flag set -->
  <!-- Iteration: max 2 -->

  3. SPAWN: @agents/sn-plan-checker.md
     MODEL: balanced
     INPUT: {
       objective: "Validate quick plan",
       files_to_read: ["{quick_plan_path}"],
       constraints: "from inheritance"
     }
     AWAIT: PLAN_VALID | ISSUES_FOUND

  4. BRANCH:
     - IF ISSUES_FOUND AND iterations < 2: feed back to Phase A, ITERATE
     - IF PLAN_VALID: continue

  ### Phase C — Execute
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Quick plan tasks and file paths"
    DISCARD: "Planning logs, checker analysis"
  </context_filter>

  5. SPAWN: @agents/sn-executor.md
     MODEL: balanced
     INPUT: {
       objective: "Execute quick task: {task_description}",
       files_to_read: ["{quick_plan_path}", ".planning/PROJECT.md"],
       constraints: "from inheritance",
       tasks: "{task list from quick plan}"
     }
     AWAIT: WAVE_COMPLETE | TASK_FAILED

  6. BRANCH:
     - IF TASK_FAILED: RETURN FAILED(execution, reason)
     - IF --full flag: continue to Phase D
     - ELSE: RETURN COMPLETED

  ### Phase D — Verify (optional)
  <!-- Condition: if --full flag set -->

  7. SPAWN: @agents/sn-verifier.md
     MODEL: balanced
     INPUT: {
       objective: "Verify quick task execution",
       files_to_read: ["{quick_plan_path}"],
       constraints: "from inheritance"
     }
     AWAIT: VERIFICATION_COMPLETE

  8. RETURN COMPLETED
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
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', {task_count, plan_checked, verified})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before step 1 SPAWN sn-planner, step 3 SPAWN sn-plan-checker, step 5 SPAWN sn-executor, step 7 SPAWN sn-verifier",
    payload: "{ agent_id, model_tier: 'BALANCED', input_context_tokens, workflow: 'quick', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each SPAWN AWAIT resolution",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after Phase A plan, after Phase C execute",
    payload: "{ workflow: 'quick', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }

  REVISION_TRIGGER: {
    timing: "step 4 BRANCH on ISSUES_FOUND",
    payload: "{ workflow: 'quick', revision_cycle, max_cycles: 2, trigger_reason: 'ISSUES_FOUND' }",
    v3_action: "Orchestrator may override revision decision based on budget/quality policy"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Planner fails",
    action: "RETURN FAILED(planning, reason)",
    rollback: "Delete quick task file"
  }

  PHASE_C_FAILURE: {
    trigger: "Executor fails",
    action: "RETURN FAILED(execution, reason)",
    rollback: "Discard uncommitted changes"
  }
</error_protocol>

## <success_criteria>
  - [ ] Quick task file exists in .planning/quick/
  - [ ] All plan tasks executed
  - [ ] If --full: plan checked and verified
  - [ ] Atomic commit with results
  - [ ] Return value matches declared RETURNS
</success_criteria>
