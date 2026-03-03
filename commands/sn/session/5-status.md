---
name: sn:session-status
cli: sn session status
version: 1.0.0
description: Show current session state without resuming
scope: PROJECT
allowed-tools:
  - Read
  - Bash
  - Glob
---

## <intent>
  Peek at the current session and project state without committing to a resume.
  Shows whether a pause file exists, what phase is active, and what the
  suggested next action would be — all read-only, no side effects.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: CHEAPEST
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: []
  <!-- Fully frozen. Read-only, no side effects. -->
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
  ### Frozen Steps

  1. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  2. Read `.planning/STATE.md` for current milestone, phase status, key decisions.

  3. Check for pause file:
     ```bash
     test -f .continue-here.md && echo "paused" || echo "active"
     ```

  4. Read `.planning/ROADMAP.md` for phase overview.

  5. Scan phase directories for current state:
     ```bash
     for dir in .planning/phases/*/; do
       phase=$(basename "$dir" | grep -oP '^\d+(\.\d+)?')
       has_plan=$(ls "$dir"*-PLAN.md 2>/dev/null | head -1)
       has_summary=$(ls "$dir"*-SUMMARY.md 2>/dev/null | head -1)
       has_verification=$(ls "$dir"*-VERIFICATION.md 2>/dev/null | head -1)
       echo "$phase: plan=$has_plan summary=$has_summary verify=$has_verification"
     done
     ```

  6. Display session status:
     ```
     ## Session Status

     Project: {project name from STATE.md}
     Milestone: {current milestone}
     Paused: {yes — show pause timestamp | no}

     ### Phase Progress
     | # | Phase | Status |
     |---|-------|--------|
     | {N} | {name} | {NOT STARTED | PLANNED | EXECUTED | VERIFIED} |
     ...

     Completed: {X}/{total} ({percent}%)
     ```

  7. If pause file exists, show preview:
     ```
     ### Pause Context
     Paused at: {timestamp}
     Phase: {N} — {name}
     In progress: {brief summary from .continue-here.md}

     → Run `/sn:session-resume` to pick up where you left off.
     ```

  8. If no pause file, show next action:
     ```
     ### Suggested Next Action
     {Based on first incomplete phase:}
     - No plan → `/sn:phase-plan {N}`
     - Has plan, no summary → `/sn:phase-execute {N}`
     - Has summary, no verification → `/sn:phase-verify {N}`
     - All complete → `/sn:milestone-audit`
     ```

  **NOTE:** This command is read-only. It does NOT consume .continue-here.md,
  does NOT modify any files, and does NOT commit anything. Use `sn:session:resume`
  to actually restore context and continue work.
</logic>

## <contract_out>
  PRODUCED_STATE: "User has read-only view of session and project state"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "User decides whether to resume, start new work, or check progress"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "STATE.md was read successfully",
    "Phase statuses reflect actual directory contents",
    "No files were modified (read-only)",
    "Suggested next action is displayed"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
