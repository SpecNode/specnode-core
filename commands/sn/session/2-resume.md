---
name: sn:session-resume
cli: sn session resume
version: 1.0.0
description: Resume from previous session with full context restoration
scope: PHASE
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - AskUserQuestion
---

## <intent>
  Restore the user's full working context so they can continue seamlessly
  from where they left off. No re-explaining, no re-reading — just pick up
  and keep going.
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
  <!-- Fully self-contained. Reads existing state files, no workflow needed. -->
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

  2. Read `.planning/STATE.md` for current milestone, phase status, recent activity.

  3. Check for handoff file:
     ```bash
     test -f .continue-here.md && echo "found" || echo "none"
     ```

  4. **If `.continue-here.md` exists** (Route A — resume from pause):
     a. Read `.continue-here.md` fully.
     b. Display to user:
        ```
        ## Resuming Session
        Paused: {timestamp}
        Phase: {N} — {phase name}

        ### Where you left off
        {In Progress section}

        ### Blockers carried forward
        {Blockers section}

        ### What's next
        {Remaining section}
        ```
     c. Delete `.continue-here.md` (consumed).
     d. Commit: `chore: resume work on phase {N}`
     e. Route to next action based on phase state:
        - Phase has PLAN but no SUMMARY → suggest `/sn:phase-execute {N}`
        - Phase has SUMMARY but no VERIFICATION → suggest `/sn:phase-verify {N}`
        - Phase is complete → suggest `/sn:project-progress`

  5. **If no `.continue-here.md`** (Route B — cold resume):
     a. Read `.planning/ROADMAP.md` for phase list and status.
     b. Scan for incomplete phases:
        ```bash
        # Find phases with PLAN but no SUMMARY (started but not finished)
        for dir in .planning/phases/*/; do
          has_plan=$(ls "$dir"*-PLAN.md 2>/dev/null | head -1)
          has_summary=$(ls "$dir"*-SUMMARY.md 2>/dev/null | head -1)
          if [ -n "$has_plan" ] && [ -z "$has_summary" ]; then
            echo "INCOMPLETE: $dir"
          fi
        done
        ```
     c. Display project status:
        ```
        ## Project Status
        Milestone: {current milestone}
        Phases complete: {X} / {total}

        ### Incomplete Work
        {List any phases with PLAN but no SUMMARY}

        ### Next Up
        {Next unplanned phase from ROADMAP}
        ```
     d. Route based on findings:
        - Incomplete phase exists → suggest `/sn:phase-execute {N}`
        - All planned phases complete → suggest `/sn:phase-plan {next}`
        - No phases planned → suggest `/sn:project-progress`

  6. If STATE.md is missing or corrupted, reconstruct from available files:
     - Read ROADMAP.md for phase structure
     - Scan phase directories for PLAN/SUMMARY/VERIFICATION files
     - Rebuild STATE.md with current status
     - Notify user: "STATE.md was missing — reconstructed from project files."
</logic>

## <contract_out>
  PRODUCED_STATE: "User has full context of where they left off and a clear next action"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "User runs the suggested next command with full context loaded"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "STATE.md was read or reconstructed successfully",
    "User was shown current project status",
    "A specific next action was suggested",
    "If .continue-here.md existed, it was consumed and committed"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.03"
  COST_MODEL: "CHEAPEST"
</budget>
