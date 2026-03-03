---
name: sn:phase-transition
cli: sn phase transition
version: 1.0.0
description: Mark phase SHIPPED and advance project state to next phase
scope: PHASE
argument-hint: "<phase-number>"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - AskUserQuestion
---

## <intent>
  After verification passes, cleanly close the current phase and advance the
  project to the next one. Without this, phase transitions are manual STATE.md
  edits — prone to stale current_phase values, missing timestamps, and no
  continue-here guidance for the next session.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: FASTEST
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: [
    "@.specnode/project/constraints.json"
  ]
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/transition.md"
  ]
  TEMPLATES: [
    "@specnode/templates/continue-here.md"
  ]
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: []
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Validation

  1. Parse $ARGUMENTS to extract phase number.
     If no phase number provided: "Usage: `/sn:phase-transition <number>`" — exit.

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Locate phase artifacts:
     ```bash
     ls .planning/phases/{N}-*/{N}-SUMMARY.md 2>/dev/null
     ls .planning/phases/{N}-*/{N}-VERIFICATION.md 2>/dev/null
     ```
     If no SUMMARY.md: "Phase {N} not yet executed. Run `/sn:phase-execute {N}` first." — exit.
     If no VERIFICATION.md: "Phase {N} not yet verified. Run `/sn:phase-verify {N}` first." — exit.

  4. Read VERIFICATION.md and check verdict:
     - Extract the Result line (PASSED, PASSED_WITH_WARNINGS, or FAILED).
     - If FAILED: "Phase {N} verification failed. Fix issues before transitioning." — exit.
     - If PASSED or PASSED_WITH_WARNINGS: continue.

  ### Workflow Delegation

  5. DELEGATE: @specnode/workflows/transition.md
     <!-- Workflow handles:
          Phase A — Finalize Current Phase:
            - Mark phase {N} as SHIPPED in STATE.md with timestamp
            - Record cumulative metrics
            - Commit STATE.md update

          Phase B — Check Milestone Boundary:
            - Read ROADMAP.md for milestone boundaries
            - If last phase in milestone: note milestone completion
            - If no next phase: note project completion

          Phase C — Advance to Next Phase:
            - Determine next phase number and slug from ROADMAP.md
            - Create next phase directory if needed
            - Write continue-here block to STATE.md
            - Update current_phase to {N+1}
            - Commit STATE.md advance

          Returns: TRANSITIONED(from, to) | MILESTONE_COMPLETE(name) |
                   NO_NEXT_PHASE | FAILED(reason) -->

  ### Frozen Steps — Post-Transition

  5b. Push all commits to remote:
      ```
      git push
      ```

  6. If `FAILED`:
     - Display failure reason.
     - "Phase {N} completion was preserved. You can retry or manually advance."
     - Exit.

  7. If `MILESTONE_COMPLETE`:
     - Display:
       ```
       ## Phase {N} Shipped

       Phase {N} is the last phase in milestone {milestone}.
       Milestone complete!

       -> Run `/sn:milestone-audit` to audit before archiving.
       ```

  8. If `NO_NEXT_PHASE`:
     - Display:
       ```
       ## Phase {N} Shipped

       No more phases in the roadmap.

       -> Run `/sn:roadmap-add` to add new phases, or `/sn:milestone-complete` to archive.
       ```

  9. If `TRANSITIONED`:
     - Display:
       ```
       ## Phase {N} -> Phase {N+1}

       Phase {N} marked SHIPPED.
       Advanced to phase {N+1}: {title from ROADMAP.md}

       -> Run `/sn:phase-discuss {N+1}` to begin the next phase.
       ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} marked SHIPPED, project advanced to phase {N+1}"
  ARTIFACTS: [
    ".planning/STATE.md (modified — phase marked SHIPPED, current_phase advanced, continue-here block)"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:discuss can begin the next phase with full context"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "Phase {N} is marked SHIPPED in STATE.md with timestamp",
    "current_phase in STATE.md is updated to next phase (or milestone/project completion noted)",
    "Continue-here block is written to STATE.md",
    "Git commits and push succeeded for state updates"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.10"
  COST_MODEL: "FASTEST"
</budget>
</output>
