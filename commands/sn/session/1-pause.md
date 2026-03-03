---
name: sn:session-pause
cli: sn session pause
version: 1.0.0
description: Create context handoff file when pausing work mid-session
scope: PHASE
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - AskUserQuestion
---

## <intent>
  Preserve complete working state so the next session can resume without
  losing context, decisions, or momentum. The user should be able to close
  this session and pick up exactly where they left off.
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
  <!-- No constraints — pause-work is a utility command with no project-level restrictions. -->
</inheritance>

## <execution_context>
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: []
  <!-- Fully self-contained. No workflow delegation needed. -->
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

  1. Read `.planning/STATE.md` to determine current milestone and active phase.

  2. Detect active phase directory:
     ```bash
     ls -td .planning/phases/*/ 2>/dev/null | head -1
     ```
     Extract phase number and name from the most recently modified directory.

  3. If no active phase found, ask user:
     - "What were you working on?" (free text)
     - Use response as the handoff context.

  4. Gather state by reading available files in the active phase directory:
     - `{N}-PLAN.md` — what was planned
     - `{N}-SUMMARY.md` — what's already done (if exists)
     - `{N}-CONTEXT.md` — decisions made (if exists)
     - `{N}-VERIFICATION.md` — test results (if exists)

  5. Ask user two questions via AskUserQuestion:
     - "What did you just finish or were in the middle of?"
     - "Any blockers or decisions that need to carry forward?"

  6. Write `.continue-here.md` in project root with this structure:
     ```markdown
     # Continue Here
     > Paused: {ISO timestamp}
     > Phase: {N} — {phase name}
     > Milestone: {current milestone}

     ## Position
     {What phase/task was active}

     ## Completed This Session
     {What got done}

     ## In Progress
     {What was mid-flight when paused}

     ## Remaining
     {What's left in current phase}

     ## Blockers / Decisions
     {Anything blocking or needing a decision}

     ## Resume With
     `/sn:session-resume`
     ```

  7. Stage and commit:
     ```
     git add .continue-here.md
     git commit -m "wip: pause work on phase {N}"
     ```

  8. Confirm to user:
     ```
     Session paused. Handoff saved to .continue-here.md
     Next session: run /sn:session-resume to pick up where you left off.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Session context preserved in handoff file"
  ARTIFACTS: [
    ".continue-here.md"
  ]
  NEXT_PHASE_EXPECTATION: "sn:session:resume can load .continue-here.md and restore full context"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    ".continue-here.md exists and is non-empty",
    "File contains Position, Completed, In Progress, and Remaining sections",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.02"
  COST_MODEL: "CHEAPEST"
</budget>
