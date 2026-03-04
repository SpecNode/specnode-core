---
name: verify-work
version: 2.0.1
description: "Orchestrates automated verification, conversational UAT, and gap analysis for a completed phase. v2.0.0 supports sn-verifier v2.1.0 coordinator mode and NEEDS_REVISION return for revision loop integration."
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
    flags: ["--yolo: skip conversational UAT, auto-accept WARNs, return NEEDS_REVISION for AUTO_FIXABLE issues"],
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
    partial: "NEEDS_FIXES(issue_list)",
    revision: "NEEDS_REVISION(auto_fixable_list, manual_list)"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-VERIFICATION.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/REQUIREMENTS.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-PLAN.md", "@.planning/phases/{N}-{slug}/{N}-SUMMARY.md"]
  REFERENCES: ["@specnode/references/verification-patterns.md", "@specnode/references/conflict-resolution.md"]
  AGENTS:     ["@agents/sn-verifier.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Automated Checks
  <!-- Condition: always -->

  1. SPAWN: @agents/sn-verifier.md
     <!-- sn-verifier v2.1.0 operates as COORDINATOR — internally dispatches sn-criteria-checker,
          sn-bom-auditor, sn-quality-scanner in parallel via Task tool. The workflow interface is
          unchanged — it spawns one agent and receives one VERIFICATION_COMPLETE result. -->
     MODEL: quality
     INPUT: {
       objective: "Verify phase {N} implementation against acceptance criteria",
       files_to_read: ["{N}-PLAN.md", "{N}-SUMMARY.md", ".planning/REQUIREMENTS.md", ".planning/ROADMAP.md"],
       constraints: "from inheritance",
       re_verify: false
     }
     AWAIT: VERIFICATION_COMPLETE

  2. READ: Verifier results — extract PASS, WARN, FAIL lists.

  ### Phase B — Conversational UAT
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Structured PASS/WARN/FAIL findings with evidence"
    DISCARD: "Raw verifier investigation logs"
  </context_filter>

  3. BRANCH:
     - IF yolo_mode is true (--yolo flag passed):
       - Auto-accept all WARN items (no user confirmation needed)
       - Classify each FAIL/WARN item as AUTO_FIXABLE or MANUAL:
         AUTO_FIXABLE criteria (deterministic fix exists):
           - Missing file that should exist (create from plan spec)
           - Wrong export name (rename it)
           - Missing import statement (add it)
           - Empty function body (fill from plan specification)
           - Missing test assertion (add specific assertion)
         MANUAL criteria (requires human judgment):
           - Design flaw or wrong approach
           - Missing functionality (not just missing file)
           - Architecture issue requiring redesign
           - HUMAN_DECISION items from verification
           - Security concerns (always requires human review)
       - IF any AUTO_FIXABLE items exist:
         RETURN NEEDS_REVISION(auto_fixable_list, manual_list)
       - IF only MANUAL items:
         Record as known issues. Continue to step 5 (write VERIFICATION.md).
       - IF no FAIL/WARN items:
         Continue to step 5 (write VERIFICATION.md).

     - IF yolo_mode is false (interactive — default):
       ASK_USER: Present findings grouped by status.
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
    timing: "before SPAWN sn-verifier coordinator",
    payload: "{ agent_id: 'sn-verifier', model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'verify-work', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after verifier AWAIT resolution",
    payload: "{ agent_id: 'sn-verifier', status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to revision loop or completion, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after verification phase",
    payload: "{ workflow: 'verify-work', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }

  REVISION_TRIGGER: {
    timing: "BRANCH on NEEDS_REVISION return",
    payload: "{ workflow: 'verify-work', trigger_reason: 'NEEDS_REVISION', auto_fixable_count, manual_count }",
    v3_action: "Orchestrator routes revision decision — may override based on budget/quality policy"
  }
</orchestrator_hook>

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

  PHASE_B_YOLO_REVISION: {
    trigger: "YOLO mode detects AUTO_FIXABLE issues",
    action: "RETURN NEEDS_REVISION(auto_fixable_list, manual_list) — caller (execute-phase.md) handles revision loop",
    rollback: "None — verification is read-only. Caller manages fix execution."
  }
</error_protocol>

## <success_criteria>
  - [ ] {N}-VERIFICATION.md exists with per-criterion evidence
  - [ ] BOM/Manifest diff completed
  - [ ] User consulted on all WARN and FAIL items
  - [ ] Overall verdict reflects findings accurately
  - [ ] Return value matches declared RETURNS
  - [ ] Decision Journal populated for UAT decisions (interactive mode)
  - [ ] YOLO mode auto-accepts WARNs and classifies FAIL items correctly
  - [ ] NEEDS_REVISION return includes both auto_fixable and manual lists
</success_criteria>
