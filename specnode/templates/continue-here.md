---
name: continue-here
version: 1.0.0
description: "Session continuity handoff — current state, completed work, next action, and active context"
type: session
output-path: ".planning/CONTINUE-HERE.md"
produced-by:
  - agent: "sn-session-pause command"
    when: "When the user pauses a session — captures state for seamless resume"
consumed-by:
  - agent: "sn-session-resume command"
    reads: "Current state, next action, active context — to restore session and suggest first action"
---

## <purpose>
  The handoff document between sessions. When a user pauses work, this artifact
  captures exactly where they stopped and what to do next so that the next session
  can resume without re-reading the entire project state. Without this artifact,
  session resume requires the user to manually explain what they were doing, or
  the agent must re-derive context from STATE.md and plan files — both slow and
  error-prone.
</purpose>

## <scaffold>
  # Continue Here

  > Last updated: {YYYY-MM-DD HH:MM}
  > Phase: {N} — {phase_name}
  > Session paused by: sn-session-pause

  ## Current State
  <!-- What was being done when the session paused.
       Format: 1-2 sentences describing the exact activity.
       Be specific: "Executing wave 2 of phase 14, task 14-04 complete, task 14-05 in progress"
       NOT: "Working on phase 14" -->

  ## Completed Work
  <!-- What was done since the last resume (or session start).
       Format: bulleted list.
       Each: "- {task or action completed} — {outcome or artifact produced}"
       Only include work from the current session — not historical.
       If nothing was completed, write "Session paused before any tasks completed." -->

  ## Next Action
  <!-- Single imperative sentence: what to do first when resuming.
       Format: "Run {command}" or "Continue executing {task_id}" or "Review {artifact}"
       Must be a concrete, executable action — not a vague direction.
       The resume command reads this field to suggest the first action. -->

  ## Active Context
  <!-- File paths the next session should load for context.
       Format: bulleted list of absolute or project-relative paths.
       Each: "- `{filepath}` — {what this file provides}"
       Include: current PLAN.md, CONTEXT.md, any in-progress source files.
       Maximum: 8 files — only include what's needed for the next action.
       These files are pre-loaded by sn-session-resume to minimize startup time. -->

  ## Blockers
  <!-- Anything preventing progress when the session was paused.
       Format: bulleted list with severity.
       Each: "- [{severity}] {blocker description} — {suggested resolution}"
       Severity: critical (cannot resume without fixing) | warning (can work around)
       If no blockers, write "None — session can resume immediately." -->

  ## Session Metadata
  <!-- Machine-readable metadata for the resume command.
       Format:
       - Paused: {ISO-8601 timestamp}
       - Phase: {N}
       - Wave: {N} (or "N/A" if not in execution)
       - Last task completed: {task_id} (or "None")
       - Next task: {task_id} (or "N/A")
       - Plan file: `{path to current PLAN.md}` -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/CONTINUE-HERE.md`
  - [ ] All 6 section headers are present (Current State through Session Metadata)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Current State describes the exact activity, not just the phase number
  - [ ] Next Action is a single imperative sentence with a concrete action
  - [ ] Active Context lists at least 1 file path
  - [ ] Session Metadata includes timestamp, phase number, and plan file path
</completeness>

## <quality_signals>
  ### Current State
  GOOD: "Executing wave 2 of phase 14 (todo-assessment). Tasks 14-01 through 14-04
        are complete. Task 14-05 (wire assessor into CLI) is in progress — the handler
        function is written but not yet registered in the command router."
  BAD: "Working on the project."
  WHY: "The resume command reads Current State to orient the agent. Vague state
        forces the agent to re-derive position from plan files, wasting the first
        5 minutes of the session. Specific state enables immediate resumption."

  ### Next Action
  GOOD: "Register the `assess` subcommand handler in `src/cli/commands/todo.ts` and
        run `npx vitest run src/cli/commands/todo.test.ts` to verify."
  BAD: "Continue working."
  WHY: "Next Action is the first thing the resume command executes or suggests.
        A concrete action eliminates the 'what was I doing?' cold-start problem.
        A vague direction requires the user to re-read the plan."

  ### Active Context
  GOOD: "- `.planning/phases/14-todo-assessment/14-PLAN.md` — current plan with task list
        - `.planning/phases/14-todo-assessment/14-CONTEXT.md` — locked decisions
        - `src/cli/commands/todo.ts` — in-progress file being modified
        - `src/core/assessment/TodoAssessor.ts` — completed in wave 1, needed for imports"
  BAD: "- Read the project files"
  WHY: "Active Context is pre-loaded by the resume command. Specific paths with
        explanations mean the agent starts with exactly the right files open.
        Generic instructions mean the agent loads everything or nothing."
</quality_signals>
