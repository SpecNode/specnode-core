---
name: freeze-plan
version: 1.0.1
description: "Orchestrates spec freezing with iterative checker validation — transforms hardened plans into zero-ambiguity deterministic specifications"
triggered-by: sn:phase-freeze-plan
pulse: true
budget-sensitivity: standard
agents:
  - sn-spec-freezer
  - sn-freeze-checker
---

## <purpose>
  Transform a hardened plan into a fully deterministic frozen specification through a two-agent pipeline with iterative validation. The spec freezer produces PLAN-FROZEN.md with exact file paths, literal code, and executable validation commands. The freeze checker validates the spec for zero ambiguity. If issues are found, the freezer revises and the checker re-validates (max 2 iterations). Without this workflow, plan freezing is a single-pass process with no quality gate.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/PROJECT.md",
      "@.planning/ROADMAP.md",
      "@.planning/phases/{N}-{slug}/{N}-HARDENED-PLAN.md (preferred)",
      "@.planning/phases/{N}-{slug}/{N}-PLAN-HARDENED.md (legacy)",
      "@.planning/phases/{N}-{slug}/{N}-*-PLAN.md (mini plans fallback)",
      "@.planning/phases/{N}-{slug}/{N}-PLAN.md (single plan fallback)"
    ],
    inheritance: "Project constraints from calling command's <inheritance>"
  }

  RETURNS: {
    success: "FREEZE_COMPLETE",
    failure: "FAILED(freeze, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "BLOCKED(reason)"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md",
    ".planning/phases/{N}-{slug}/validate-{N}.sh"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-HARDENED-PLAN.md (preferred, fallback cascade in process)"]
  REFERENCES: ["@specnode/references/agent-handoff-protocol.md"]
  AGENTS:     ["@agents/sn-spec-freezer.md", "@agents/sn-freeze-checker.md"]
</context_load>

## <preflight>
  REQUIRED_ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-HARDENED-PLAN.md OR {N}-PLAN-HARDENED.md OR {N}-*-PLAN.md OR {N}-PLAN.md — at least one plan source must exist"
  ]
  REQUIRED_CONTEXT: [
    ".planning/PROJECT.md — project description and constraints for freezer context"
  ]
  PHASE_STATUS_CHECK: {
    expected: "planned or assessed",
    halt_on_mismatch: false
  }
  HANDOFF_VALIDATION: [
    ".planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md — verify freezer output before checker dispatch (Phase C only)"
  ]
</preflight>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Context & Plan Resolution
  <!-- Condition: always -->

  1. READ: Plan source using priority cascade:
     a. {N}-HARDENED-PLAN.md (preferred — contains assessment improvements)
     b. {N}-PLAN-HARDENED.md (legacy naming)
     c. {N}-*-PLAN.md (mini plans — parse each, merge task inventory)
     d. {N}-PLAN.md (single plan fallback)
     If (c) or (d): LOG "PREFLIGHT WARNING: No hardened plan found. Recommend sn:phase-assess-plan first."

  2. READ: .planning/PROJECT.md for project constraints and conventions.

  3. VALIDATE: Plan source is non-empty and contains task definitions.
     - IF empty: RETURN BLOCKED("Plan source is empty or malformed")

  ### Phase B — Freeze
  <!-- Condition: always -->
  <!-- Iteration: max 2 (re-enter on checker feedback) -->

  4. SPAWN: @agents/sn-spec-freezer.md
     MODEL: quality
     INPUT: {
       objective: "Freeze hardened plan for phase {N} into deterministic specification",
       files_to_read: ["{plan_source_path}", ".planning/PROJECT.md"],
       constraints: "from inheritance",
       phase_description: "{from ROADMAP.md}",
       feedback: "{checker_findings — null on first pass, structured findings on revision}"
     }
     AWAIT: FREEZE_COMPLETE | FREEZE_FAILED

  5. BRANCH:
     - IF FREEZE_COMPLETE: continue to Phase C
     - IF FREEZE_FAILED: RETURN FAILED(freeze, agent_reason)

  ### Phase C — Check
  <!-- Condition: always (after Phase B) -->
  <context_filter>
    CARRY_FORWARD: "Phase number, slug, PLAN-FROZEN.md path, iteration count"
    DISCARD: "Freezer's raw codebase reads, internal reasoning, plan source content"
  </context_filter>

  6. VALIDATE: PLAN-FROZEN.md exists (preflight HANDOFF_VALIDATION).
     - IF missing: RETURN FAILED(freeze, "Freezer did not produce PLAN-FROZEN.md")

  7. SPAWN: @agents/sn-freeze-checker.md
     MODEL: quality
     INPUT: {
       objective: "Validate frozen specification for phase {N}",
       files_to_read: [".planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md"],
       constraints: "from inheritance",
       iteration: "{iteration_count}"
     }
     AWAIT: FREEZE_VALID | FREEZE_ISSUES

  8. BRANCH:
     - IF FREEZE_VALID:
       RETURN FREEZE_COMPLETE
     - IF FREEZE_ISSUES AND iteration_count < 2:
       iteration_count++
       HANDOFF: from=@agents/sn-freeze-checker.md to=@agents/sn-spec-freezer.md
         CONTEXT_TYPE: revision_feedback
         ARTIFACTS: ["{N}-PLAN-FROZEN.md"]
         CONSTRAINTS: "Address all CRITICAL and MAJOR findings. MINOR findings are informational."
       GOTO: Step 4 (Phase B — Freeze with feedback)
     - IF FREEZE_ISSUES AND iteration_count >= 2:
       RETURN FAILED(freeze, "Unresolved issues after 2 iterations: {critical_count} CRITICAL, {major_count} MAJOR remaining")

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
  ON_ITERATION:      "emit(RUN_ID, 'freeze-iterate', iteration_count, findings_count)"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before Phase B SPAWN sn-spec-freezer, before Phase C SPAWN sn-freeze-checker",
    payload: "{ agent_id, model_tier, input_context_tokens, workflow: 'freeze-plan', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each SPAWN AWAIT resolution",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after Phase B freeze, after Phase C check",
    payload: "{ workflow: 'freeze-plan', phase_step, completed_steps, iteration_count }",
    v3_action: "Orchestrator persists state for crash recovery"
  }

  REVISION_TRIGGER: {
    timing: "Phase C BRANCH on ISSUES_FOUND",
    payload: "{ workflow: 'freeze-plan', revision_cycle: iteration_count, max_cycles: 2, trigger_reason: 'FREEZE_ISSUES_FOUND', auto_fixable_count, manual_count }",
    v3_action: "Orchestrator may override iteration decision based on budget/quality policy"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "No plan source found or plan is empty/malformed",
    action: "RETURN BLOCKED('No valid plan source found for phase {N}')",
    rollback: "None — no artifacts created"
  }

  PHASE_B_FAILURE: {
    trigger: "Freezer agent fails or returns FREEZE_FAILED",
    action: "RETURN FAILED(freeze, agent_reason). Include partial PLAN-FROZEN.md if it exists.",
    rollback: "Delete incomplete PLAN-FROZEN.md if partially written"
  }

  PHASE_C_ITERATION_EXHAUSTION: {
    trigger: "Checker returns FREEZE_ISSUES after 2 iterations",
    action: "RETURN FAILED(freeze, 'Unresolved issues after 2 iterations'). Include PLAN-FROZEN.md and final findings.",
    rollback: "Keep PLAN-FROZEN.md on disk (may be manually fixable)"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Total workflow duration exceeds reasonable limit",
    action: "Snapshot current state. RETURN FAILED(timeout, 'workflow exceeded time limit')",
    rollback: "Keep completed artifacts. Delete in-progress artifacts."
  }

  CONTEXT_OVERFLOW: {
    trigger: "Context approaching limit between phases",
    action: "Apply context_filter aggressively. Discard freezer internals.",
    rollback: "None — prevention strategy"
  }
</error_protocol>

## <success_criteria>
  - [ ] PLAN-FROZEN.md exists and is non-empty
  - [ ] validate-{N}.sh exists and is executable
  - [ ] Checker returned FREEZE_VALID (all checks passed)
  - [ ] Iteration count <= 2
  - [ ] Return value matches declared RETURNS
  - [ ] No partial/orphaned artifacts from failed iterations
  - [ ] Preflight checks executed before each agent dispatch
</success_criteria>
