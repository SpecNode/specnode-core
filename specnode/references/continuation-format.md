---
name: continuation-format
version: 1.0.0
description: "Standardized format for session handoff and next-action prompts"
domain: continuation
authority: "Continue-here blocks, next-action formatting, and session handoff conventions"
token-estimate: 1000
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Continue-here block format and required fields",
    "Next-action prompt formatting conventions",
    "Session handoff state written to STATE.md",
    "Resume context loading on session start"
  ]
  DOES_NOT_COVER: [
    "Checkpoint persistence and recovery logic (see checkpoints reference)",
    "Git stash or commit during pause (see git-integration reference)",
    "Session timing, duration tracking, or telemetry"
  ]
  CONSULT_WHEN: "A session is being paused, resumed, or needs to communicate next steps to a future session."
</scope>

## <rules>
  ### CONT-1: Every session pause MUST produce a continue-here block
  **Rationale:** Without a structured handoff, the next session starts cold. The continue-here block is the minimal context needed for seamless resumption. Skipping it means the next session wastes time reconstructing state.

  ### CONT-2: Continue-here blocks include exactly four fields: what_was_done, what_is_next, active_state, blockers
  **Rationale:** These four fields cover all resumption needs:
  - `what_was_done` — prevents re-doing completed work
  - `what_is_next` — provides the immediate action
  - `active_state` — links to current phase, wave, task context
  - `blockers` — surfaces anything that prevents progress (empty if none)

  ### CONT-3: Next-action prompts are single imperative sentences starting with a verb
  **Rationale:** Unambiguous instruction for the next session. "Execute wave 3 of phase 7" is actionable. "Phase 7 wave 3 needs work" is not. Imperative form eliminates interpretation.

  ### CONT-4: State references use file paths, not inline content
  **Rationale:** Content may change between sessions (another user edits STATE.md, a concurrent process updates progress). File paths ensure the next session reads current state, not stale snapshots.

  ### CONT-5: Continue-here blocks are written to STATE.md under the `session_continuity` section
  **Rationale:** Single location for session state. Scattering continuity data across multiple files makes resumption fragile. STATE.md is the canonical location for all runtime state, including session handoff.
</rules>

## <patterns>
  ### CONT-PATTERN-1: Session Pause
  **Trigger:** User runs `sn session pause` or a session ends without completing the current phase.
  **Steps:**
  1. Capture current progress: phase number, wave number, completed tasks, in-progress tasks
  2. Construct the continue-here block with all four fields (per CONT-2)
  3. Format the `what_is_next` field as an imperative sentence (per CONT-3)
  4. Replace any inline state with file path references (per CONT-4)
  5. Write the continue-here block to STATE.md `session_continuity` section (per CONT-5)
  6. Commit STATE.md with `wip` prefix (per git-integration GIT-5)
  **Outcome:** STATE.md contains a complete handoff block. Next session can resume without context loss.

  ### CONT-PATTERN-2: Session Resume
  **Trigger:** User runs `sn session resume` or starts a new session on an in-progress phase.
  **Steps:**
  1. Read STATE.md `session_continuity` section
  2. Load all files referenced in `active_state` paths (per CONT-4)
  3. Check `blockers` field — if non-empty, surface blockers to user before proceeding
  4. Execute the action described in `what_is_next` (per CONT-3)
  **Outcome:** Session picks up exactly where the previous session left off, with full context loaded.
</patterns>

## <examples>
  ### Example: Mid-Phase Pause
  **Context:** Phase 7 execution paused after wave 2 of 4. Tasks 7.1-7.6 complete, 7.7 in progress.
  **Action:** Per CONT-PATTERN-1, construct and write the continue-here block.
  **Result:** STATE.md `session_continuity` section contains:
  ```
  what_was_done: "Completed waves 1-2 of phase 7 (6 of 12 tasks)"
  what_is_next: "Resume execution at wave 3, starting with task 7.7"
  active_state: ".planning/phases/07-auth-system/PLAN.md"
  blockers: []
  ```

  ### Example: Resume with Blocker
  **Context:** Previous session paused with a blocker: "API key for external service not configured."
  **Action:** Per CONT-PATTERN-2, read STATE.md and surface the blocker.
  **Result:** Session displays: "Blocker: API key for external service not configured. Resolve before continuing." User resolves, then the session executes the `what_is_next` action.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/session/1-pause.md",
      via: "<execution_context> REFERENCES",
      uses: "CONT-PATTERN-1 for constructing and writing the continue-here block"
    },
    {
      file: "commands/sn/session/2-resume.md",
      via: "<execution_context> REFERENCES",
      uses: "CONT-PATTERN-2 for reading and executing the continue-here block"
    }
  ]
</consumers>
