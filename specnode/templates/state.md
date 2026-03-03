---
name: state
version: 1.0.0
description: "Current project position, performance metrics, accumulated context, and session continuity"
type: project
output-path: ".planning/STATE.md"
produced-by:
  - agent: "sn:project:new"
    when: "During project initialization — creates initial state"
  - agent: "multiple commands"
    when: "Updated after phase completion, plan execution, session pause/resume"
consumed-by:
  - agent: "sn:project:progress"
    reads: "Current position, phase status — to render progress and route next action"
  - agent: "sn:session:resume"
    reads: "Session continuity section — to restore context after break"
  - agent: "sn:session:pause"
    reads: "Current position — to write handoff context"
  - agent: "sn-planner"
    reads: "Accumulated context, key decisions — to avoid repeating past mistakes"
  - agent: "user"
    reads: "Full document — to understand where the project stands"
---

## <purpose>
  The living snapshot of where the project is right now. STATE.md is what makes
  session resume possible — without it, every new conversation starts from zero
  with no knowledge of what was built, what decisions were made, or what comes
  next. It's also the routing table for `sn:progress` — the command reads STATE.md
  to decide whether to suggest planning, executing, or verifying.
</purpose>

## <scaffold>
  # Project State: {project_name}

  > Last updated: {YYYY-MM-DD}
  > Produced by: auto-updated

  ## Project Reference
  <!-- One-line pointer to PROJECT.md with core value proposition.
       Format: "See: .planning/PROJECT.md (updated {date})"
       followed by "**Core value:** {one sentence from PROJECT.md}" -->

  ## Current Position
  <!-- Where execution stands right now.
       Format:
       Phase: {N} of {total} ({milestone_name})
       Plan: {X} of {Y} in current phase
       Status: {Researching|Planning|Executing|Verifying|Complete} Phase {N}
       Last activity: {YYYY-MM-DD} — {what happened}

       Progress: [####░░░░░░] {percent}%

       Rules:
       - Progress bar uses # for complete, ░ for remaining
       - Status matches the phase lifecycle stage
       - Last activity is the most recent meaningful action -->

  ## Performance Metrics
  <!-- Velocity and execution stats.
       Format:
       **Velocity:**
       - Total plans completed: {N}
       - Average duration: ~{N} min

       **By Phase:**
       Table: | Phase | Plans | Status |
       One row per phase, grouped by milestone. -->

  ## Accumulated Context
  <!-- Key decisions and learnings that affect future work.

       ### Key Decisions (recent)
       Format: - [{source}] {decision statement} — {rationale}
       Source examples: v1.0 ADR, 07-01, v2.0 scope
       Only include decisions that constrain future phases.

       ### Pending Todos
       Format: - [ ] [{scope}] {description}
       Scope: v2, v3, backlog

       ### Blockers
       Format: "None." or numbered list with severity. -->

  ## Session Continuity
  <!-- Information needed to resume after a break.
       Format:
       Last session: {YYYY-MM-DD}
       Stopped at: {specific description of stopping point}
       Resume file: {path to .continue-here.md} | None
       Next step: {concrete next action}

       This is what sn:session:resume reads to restore context. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/STATE.md`
  - [ ] All 4 section headers are present (Project Reference, Current Position, Performance Metrics, Accumulated Context, Session Continuity)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Current Position includes phase number, plan number, status, and last activity date
  - [ ] Progress bar is present and percentage matches actual completion
  - [ ] Performance Metrics table has one row per completed phase
  - [ ] Session Continuity includes a concrete "Next step" action
</completeness>

## <quality_signals>
  ### Current Position
  GOOD: "Phase: 14 of 16 (Milestone v3.0 start)
        Plan: 0 of TBD in current phase
        Status: Researching Phase 14
        Last activity: 2026-02-26 — Milestone v2.0 closed, roadmap updated for v3.0
        Progress: [######################░░░░░░░░] 73%"
  BAD: "We're somewhere in the middle of the project."
  WHY: "The progress command parses this section to render its output. Imprecise
        position data breaks routing — the command can't suggest 'execute' if it
        doesn't know execution hasn't started yet."

  ### Accumulated Context (Key Decisions)
  GOOD: "- [07-01] AutoPurger uses git status --porcelain for untracked discovery —
          no JS recursive gitignore scan needed
        - [09-02] ToolAdapter sanitizes $schema, $defs, definitions keywords;
          collapses union type arrays to first non-null type"
  BAD: "- We made some decisions about file handling
        - The tool adapter was updated"
  WHY: "Accumulated decisions are the planner's institutional memory. Specific
        decisions with source tags prevent the same mistake from being re-made
        in a future phase. Vague notes are impossible to cross-reference."
</quality_signals>
