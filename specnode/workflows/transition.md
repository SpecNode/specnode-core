---
name: transition
version: 1.1.1
description: "Manages phase completion handoff — finalizes current phase and advances project state to next phase"
triggered-by: sn-phase-verify (after successful verification)
pulse: true
budget-sensitivity: low
agents: []
---

## <purpose>
  Cleanly transition from a completed phase to the next one. Updates STATE.md, records metrics, generates continue-here context, and prepares the next phase directory. Without this, phase transitions are manual state updates prone to inconsistency — stale current_phase values, missing timestamps, and no continue-here guidance for the next session.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (completed phase number, validated by command)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/ROADMAP.md",
      "@.planning/phases/{N}-{slug}/{N}-SUMMARY.md",
      "@.planning/phases/{N}-{slug}/{N}-VERIFICATION.md"
    ],
    inheritance: "constraint chain from calling command's <inheritance>"
  }

  RETURNS: {
    success: "TRANSITIONED(from_phase, to_phase)",
    failure: "FAILED(reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "MILESTONE_COMPLETE(milestone) | NO_NEXT_PHASE"
  }

  PRODUCES: [
    "Updated .planning/STATE.md (phase marked SHIPPED, current_phase advanced, continue-here block)"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/ROADMAP.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-SUMMARY.md", "@.planning/phases/{N}-{slug}/{N}-VERIFICATION.md"]
  REFERENCES: []
  AGENTS:     []
</context_load>

## <process>
  ### Phase A — Finalize Current Phase
  <!-- Condition: always -->

  1. READ: STATE.md and ROADMAP.md for current project state and phase listing.

  2. VALIDATE: Phase is actually complete.
     - {N}-SUMMARY.md EXISTS
     - {N}-VERIFICATION.md EXISTS with verdict PASSED or PASSED_WITH_WARNINGS
     - IF either missing or verification verdict is FAILED:
       RETURN FAILED("Phase {N} is not complete — missing {artifact} or verification failed")

  3. UPDATE: STATE.md with completion data:
     - Mark phase {N} status as SHIPPED
     - Record completion timestamp
     - Update cumulative metrics (total phases shipped, total tasks completed)

  4. COMMIT: STATE.md update
     MESSAGE: "docs(state): mark phase {N} complete"

  ### Phase B — Check Milestone Boundary
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "ROADMAP.md phase listing, current milestone boundaries, updated STATE.md"
    DISCARD: "SUMMARY.md and VERIFICATION.md content (no longer needed)"
  </context_filter>

  5. READ: ROADMAP.md for milestone boundaries — which phases belong to which milestone.

  6. BRANCH:
     - IF phase {N} is the last phase in its milestone:
       UPDATE: STATE.md to note milestone completion
       RETURN MILESTONE_COMPLETE(milestone_name)
     - IF no more phases exist in ROADMAP.md after phase {N}:
       UPDATE: STATE.md to note project completion or freeze point
       RETURN NO_NEXT_PHASE
     - ELSE: continue to Phase C

  ### Phase C — Advance to Next Phase
  <!-- Condition: next phase exists in ROADMAP.md -->

  7. READ: ROADMAP.md for next phase number and slug.

  8. BRANCH:
     - IF next phase directory does not exist:
       CREATE: `.planning/phases/{N+1}-{slug}/` directory
     - IF directory already exists: continue (may have been pre-created)

  9. WRITE: Continue-here block to STATE.md:
     ```
     ## Continue Here
     - **Current State:** Phase {N} complete (SHIPPED), ready for Phase {N+1}
     - **Next Action:** Run `sn phase discuss {N+1}` to begin
     - **Phase {N+1}:** {title from ROADMAP.md}
     - **Active Context:**
       - `.planning/ROADMAP.md`
       - `.planning/phases/{N}-{slug}/{N}-SUMMARY.md` (previous phase reference)
       - `.planning/phases/{N+1}-{slug}/` (next phase directory)
     ```

  10. UPDATE: STATE.md current_phase field to {N+1}.

  11. COMMIT: STATE.md advance
      MESSAGE: "docs(state): advance to phase {N+1}"

  12. RETURN TRANSITIONED(N, N+1)
</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', drift_score)"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant. v3.0: Orchestrator intercepts. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->
  <!-- No agent dispatch in this workflow. Orchestrator hooks limited to checkpoint. -->

  CHECKPOINT: {
    timing: "after phase status update, after ROADMAP.md update",
    payload: "{ workflow: 'transition', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Phase not actually complete — SUMMARY.md or VERIFICATION.md missing or verification failed",
    action: "RETURN FAILED('Phase {N} is not complete — {specific missing artifact or failed verification}')",
    rollback: "None — no state changes made yet"
  }

  PHASE_A_COMMIT_FAILURE: {
    trigger: "Git commit fails during STATE.md update",
    action: "Retry once. If still fails: RETURN FAILED('Cannot commit state update')",
    rollback: "Revert STATE.md to pre-transition content"
  }

  PHASE_B_FAILURE: {
    trigger: "ROADMAP.md unreadable or milestone boundaries unclear",
    action: "ASK_USER: 'Cannot determine milestone boundary. Is phase {N} the last in its milestone?'
             Proceed based on user answer.",
    rollback: "STATE.md already committed with phase completion — preserve that"
  }

  PHASE_C_FAILURE: {
    trigger: "Cannot create next phase directory or update STATE.md",
    action: "RETURN FAILED('Phase {N} marked complete but could not advance to {N+1}')",
    rollback: "Phase {N} completion is preserved. User can manually advance."
  }

  GLOBAL_TIMEOUT: {
    trigger: "Transition exceeds time limit (unlikely — low complexity workflow)",
    action: "RETURN FAILED('Transition timed out')",
    rollback: "Preserve whatever STATE.md updates were committed"
  }
</error_protocol>

## <success_criteria>
  - [ ] Phase {N} marked as SHIPPED in STATE.md with timestamp
  - [ ] Milestone boundary correctly identified
  - [ ] Next phase directory exists (created if needed)
  - [ ] Continue-here block written to STATE.md with correct next action
  - [ ] STATE.md current_phase updated to {N+1}
  - [ ] Two clean commits: completion + advancement
  - [ ] Return value matches one of the declared RETURNS
  - [ ] No orphaned state (partial updates without corresponding commits)
</success_criteria>
