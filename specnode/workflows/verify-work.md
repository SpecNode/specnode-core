---
name: verify-work
version: 1.0.0
description: "Orchestrates automated verification, conversational UAT, and gap analysis for a completed phase"
triggered-by: sn:phase:verify
pulse: true
budget-sensitivity: standard
agents:
  - sn-verifier
---

## <purpose>
  Verify that a completed phase delivered what its PLAN.md promised. Combines automated acceptance criteria checking with conversational user acceptance testing and gap analysis. Without this workflow, verification would be ad-hoc and undocumented.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/phases/{N}-{slug}/{N}-PLAN.md",
      "@.planning/phases/{N}-{slug}/{N}-SUMMARY.md",
      "@.planning/REQUIREMENTS.md"
    ],
    inheritance: "Project constraints"
  }

  RETURNS: {
    success: "VERIFIED(pass_count, warn_count, fail_count)",
    failure: "FAILED(verification, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "NEEDS_FIXES(issue_list)"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-VERIFICATION.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/REQUIREMENTS.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-PLAN.md", "@.planning/phases/{N}-{slug}/{N}-SUMMARY.md"]
  REFERENCES: ["@specnode/references/verification-patterns.md"]
  AGENTS:     ["@agents/sn-verifier.md"]
</context_load>

## <process>
  ### Phase A — Automated Checks
  <!-- Condition: always -->

  1. SPAWN: @agents/sn-verifier.md
     MODEL: quality
     INPUT: {
       objective: "Verify phase {N} implementation against acceptance criteria",
       files_to_read: ["{N}-PLAN.md", "{N}-SUMMARY.md", ".planning/REQUIREMENTS.md"],
       constraints: "from inheritance"
     }
     AWAIT: VERIFICATION_COMPLETE

  2. READ: Verifier results — extract PASS, WARN, FAIL lists.

  ### Phase B — Conversational UAT
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Structured PASS/WARN/FAIL findings with evidence"
    DISCARD: "Raw verifier investigation logs"
  </context_filter>

  3. ASK_USER: Present findings grouped by status.
     For each WARN item:
       "This criterion is partially met: {description}. Evidence: {citation}. Accept or flag for fix?"
     For each FAIL item:
       "This criterion failed: {description}. Evidence: {citation}. Fix required or defer?"
     DECISION_JOURNAL: Record user decisions for each WARN/FAIL item.
     OPTIONS: [
       "Accept all" → mark all WARN as accepted,
       "Review individually" → per-item decisions,
       "Cancel" → RETURN NEEDS_FIXES(fail_list)
     ]

  ### Phase C — Gap Analysis
  <!-- Condition: always -->

  4. VALIDATE: Compare REQUIREMENTS.md coverage against phase deliverables.
     - Which requirements does this phase address?
     - Are there requirement gaps not covered by any phase?
     - Flag cross-phase gaps for milestone audit.

  5. WRITE: {N}-VERIFICATION.md with:
     - Criteria results table (per-criterion PASS/WARN/FAIL with evidence)
     - BOM compliance report
     - User decisions from conversational UAT
     - Gap analysis findings
     - Overall verdict

  6. RETURN VERIFIED(pass_count, warn_count, fail_count)
</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', drift_score)"
</telemetry_hooks>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Verifier agent fails to complete",
    action: "RETURN FAILED(verification, reason)",
    rollback: "None — verification is read-only"
  }

  PHASE_B_FAILURE: {
    trigger: "User cancels during UAT",
    action: "RETURN NEEDS_FIXES(outstanding_items)",
    rollback: "Preserve partial VERIFICATION.md"
  }
</error_protocol>

## <success_criteria>
  - [ ] {N}-VERIFICATION.md exists with per-criterion evidence
  - [ ] BOM/Manifest diff completed
  - [ ] User consulted on all WARN and FAIL items
  - [ ] Overall verdict reflects findings accurately
  - [ ] Return value matches declared RETURNS
  - [ ] Decision Journal populated for UAT decisions
</success_criteria>
