---
name: verify-phase
version: 1.1.1
description: "Goal-backward structural verification — checks that implementation achieves the phase goal, not just criteria"
triggered-by: sn-phase-verify (as secondary verification after verify-work)
pulse: true
budget-sensitivity: standard
agents:
  - sn-verifier
  - sn-integration-checker
---

## <purpose>
  Verify that a completed phase actually achieves its stated goal through structural analysis. verify-work.md checks "did we complete the tasks?" — verify-phase.md checks "did completing the tasks actually achieve the goal?" Without this, a phase can pass all acceptance criteria but fail to deliver meaningful value because the criteria themselves were insufficient or misaligned with the goal.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/phases/{N}-{slug}/{N}-PLAN.md",
      "@.planning/phases/{N}-{slug}/{N}-SUMMARY.md",
      "@.planning/ROADMAP.md",
      "@.planning/REQUIREMENTS.md"
    ],
    inheritance: "constraint chain from calling command's <inheritance>"
  }

  RETURNS: {
    success: "STRUCTURALLY_SOUND",
    failure: "GOAL_NOT_ACHIEVED(reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "STRUCTURAL_GAPS(gap_list)"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-STRUCTURAL-VERIFICATION.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/REQUIREMENTS.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-PLAN.md", "@.planning/phases/{N}-{slug}/{N}-SUMMARY.md"]
  REFERENCES: ["@specnode/references/verification-patterns.md"]
  AGENTS:     ["@agents/sn-verifier.md", "@agents/sn-integration-checker.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Goal Derivation
  <!-- Condition: always -->

  1. READ: ROADMAP.md and {N}-PLAN.md for phase goal statement, feature description, and expected outcome.

  2. VALIDATE: Extract 3-5 must-haves from the phase goal. These are things that MUST be true for the goal to be considered achieved, independent of the acceptance criteria checklist.
     - IF goal is too vague to derive must-haves: ASK_USER "Phase goal '{goal}' is too abstract. What are the 3-5 things that must be true when this phase is done?"
     - IF must-haves derived: continue

  3. WRITE: Must-haves list to `.planning/phases/{N}-{slug}/{N}-must-haves.scratch.md` for reference in subsequent phases.

  ### Phase B — Structural Checks
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Must-haves list, phase goal statement, PLAN.md task summary"
    DISCARD: "Raw ROADMAP.md content beyond this phase's entry"
  </context_filter>

  4. SPAWN: @agents/sn-verifier.md
     MODEL: quality
     INPUT: {
       objective: "Re-verify phase {N} with structural focus",
       mode: "structural",
       checks: [
         "3-level artifact verification: EXISTS (file present) -> SUBSTANTIVE (non-stub, real implementation) -> WIRED (imported/used by consuming code)",
         "Anti-pattern scanning: dead exports, orphan files, circular dependencies introduced by this phase",
         "Stub detection: placeholder implementations, TODO/FIXME markers, empty function bodies"
       ],
       files_to_read: ["{N}-PLAN.md", "{N}-SUMMARY.md"],
       constraints: "from inheritance"
     }
     AWAIT: STRUCTURAL_CHECK_COMPLETE

  5. SPAWN: @agents/sn-integration-checker.md
     MODEL: quality
     INPUT: {
       objective: "Verify integration integrity for phase {N}",
       checks: [
         "Export/import mapping: every export from this phase has at least one consumer",
         "API coverage: all declared API surfaces are implemented and reachable",
         "E2E flow tracing: trace at least one complete flow through the new code"
       ],
       files_to_read: ["{N}-PLAN.md", "{N}-SUMMARY.md"],
       constraints: "from inheritance"
     }
     AWAIT: INTEGRATION_CHECK_COMPLETE

  ### Phase C — Goal Assessment
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Must-haves list, verifier findings (structured), integration checker findings (structured)"
    DISCARD: "Raw agent investigation logs, intermediate file reads"
  </context_filter>

  6. VALIDATE: For each must-have, identify supporting evidence from Phase B findings and determine status.
     - Verifier findings: does the artifact verification confirm this must-have?
     - Integration findings: does the wiring/flow analysis confirm this must-have?
     - For each must-have, classify:
       - ACHIEVED: clear evidence from Phase B supports it
       - PARTIAL: some evidence but gaps exist
       - NOT_ACHIEVED: no evidence or contradicting evidence

  7. BRANCH:
     - IF any must-have is ambiguous (evidence unclear):
       ASK_USER: "Must-have '{description}' has ambiguous evidence: {details}. Is this achieved?"
       DECISION_JOURNAL: Record user judgment and reasoning.
     - IF all must-haves are clear: continue without user prompt.

  8. WRITE: {N}-STRUCTURAL-VERIFICATION.md with:
     - Phase goal (from ROADMAP.md / PLAN.md)
     - Must-haves table (must-have, status, evidence)
     - Verifier findings summary (EXISTS/SUBSTANTIVE/WIRED results)
     - Integration checker findings summary (export mapping, API coverage, E2E flows)
     - Anti-pattern and stub detection results
     - Overall verdict: STRUCTURALLY_SOUND | STRUCTURAL_GAPS | GOAL_NOT_ACHIEVED

  9. BRANCH:
      - IF all must-haves ACHIEVED: RETURN STRUCTURALLY_SOUND
      - IF some must-haves PARTIAL: RETURN STRUCTURAL_GAPS(gap_list)
      - IF any must-have NOT_ACHIEVED: RETURN GOAL_NOT_ACHIEVED(reason)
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
    timing: "before SPAWN sn-verifier, before SPAWN sn-integration-checker",
    payload: "{ agent_id, model_tier, input_context_tokens, workflow: 'verify-phase', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each SPAWN AWAIT resolution",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after automated verification, after UAT, after gap analysis",
    payload: "{ workflow: 'verify-phase', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "ROADMAP.md or PLAN.md missing or unreadable",
    action: "RETURN GOAL_NOT_ACHIEVED('Cannot derive goal — missing ROADMAP.md or PLAN.md')",
    rollback: "None — read-only phase"
  }

  PHASE_B_FAILURE: {
    trigger: "One or both agents fail to complete",
    action: "If verifier fails: RETURN GOAL_NOT_ACHIEVED('Structural verification agent failed').
             If integration checker fails but verifier succeeded: proceed with verifier results only, note integration gap in output.
             If both fail: RETURN GOAL_NOT_ACHIEVED('Both verification agents failed')",
    rollback: "None — verification is read-only"
  }

  PHASE_C_FAILURE: {
    trigger: "User cancels during ambiguous must-have review",
    action: "RETURN STRUCTURAL_GAPS(unresolved_must_haves)",
    rollback: "Preserve partial STRUCTURAL-VERIFICATION.md"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Verification exceeds time limit",
    action: "Write partial findings to STRUCTURAL-VERIFICATION.md. RETURN STRUCTURAL_GAPS(incomplete_checks)",
    rollback: "Preserve whatever findings were collected"
  }
</error_protocol>

## <success_criteria>
  - [ ] {N}-STRUCTURAL-VERIFICATION.md exists with must-haves table and evidence
  - [ ] All 3-level artifact checks completed (EXISTS, SUBSTANTIVE, WIRED)
  - [ ] Integration checker results included (or noted as unavailable with reason)
  - [ ] Every must-have has a clear status (ACHIEVED, PARTIAL, or NOT_ACHIEVED)
  - [ ] User consulted on ambiguous must-haves (if any)
  - [ ] Overall verdict reflects findings accurately
  - [ ] Return value matches one of the declared RETURNS
  - [ ] Decision Journal populated for any ASK_USER steps
</success_criteria>
