---
name: sn:todo-assess
cli: sn todo assess
version: 1.0.0
description: Evaluate and prioritize todos against project goals
scope: PROJECT
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Turn a pile of unstructured todos into a prioritized, assessed backlog.
  Each todo gets scored against project goals, estimated for effort, and
  classified — so the user knows which todos matter and which are noise.
</intent>

## <capability>
  ROLE: STRATEGIC_PLANNER
  SUITABILITY: BEST_REASONING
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
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: []
  <!-- Assessment logic is frozen. No workflow needed. -->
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
  ### Frozen Steps — Gather Context

  1. Verify TODOS.md exists:
     ```bash
     test -f .planning/TODOS.md && echo "exists" || echo "missing"
     ```
     If missing: "No todos found. Use `/sn:todo-add` to capture ideas first." — exit.

  2. Read `.planning/TODOS.md` and extract all pending todos.

  3. If no pending todos: "All todos are done. Nothing to assess." — exit.

  4. Read project context for assessment:
     - `.planning/PROJECT.md` — project goals, target user, constraints
     - `.planning/REQUIREMENTS.md` — current milestone requirements
     - `.planning/ROADMAP.md` — existing phase plan

  ### Frozen Steps — Assess Each Todo

  5. For each pending todo, produce an assessment with these dimensions:

     **5a. Goal Alignment (0-10):**
     How directly does this todo advance the project's stated goals?
     - 8-10: Directly advances a must-have requirement
     - 5-7: Supports a nice-to-have or improves quality
     - 1-4: Tangential or tech debt
     - 0: Not related to current project goals

     **5b. Effort Estimate:**
     - XS: < 30 minutes, single file change
     - S: 1-2 hours, few files
     - M: half day, multiple files or new feature
     - L: full day+, architectural change
     - XL: multi-day, needs its own phase

     **5c. Classification:**
     - FEATURE: new user-facing functionality
     - BUGFIX: fix broken behavior
     - TECH_DEBT: code quality, refactoring
     - INFRASTRUCTURE: build, deploy, CI/CD
     - DOCS: documentation
     - RESEARCH: needs investigation before actionable

     **5d. Recommendation:**
     - PROMOTE_TO_PHASE: too big for a todo, should be a roadmap phase
     - QUICK_TASK: handle with `/sn:session-quick`
     - DEFER: not relevant to current milestone
     - DROP: not worth the effort
     - KEEP: valid todo, work on it when ready

     **5e. Dependencies:**
     Does this todo depend on any existing phase being complete?

  6. Display assessment report:
     ```
     ## Todo Assessment

     | # | Todo | Alignment | Effort | Type | Recommendation |
     |---|------|-----------|--------|------|----------------|
     | {N} | {description} | {score}/10 | {XS-XL} | {type} | {recommendation} |
     ...

     ### Recommended Actions
     **Promote to phase:**
     {list of todos that should become roadmap phases}

     **Quick tasks (handle now):**
     {list of todos that can be /sn:session-quick'd}

     **Defer:**
     {list of todos to defer}

     **Drop:**
     {list of todos not worth pursuing}
     ```

  7. Ask user: "Apply these recommendations?"
     a. "Apply all" — execute all recommendations
     b. "Review one by one" — go through each, let user override
     c. "Just save report" — write report without acting

  8. Apply approved recommendations:
     - PROMOTE_TO_PHASE: call the logic of sn:roadmap:add for each
     - DROP: move to Completed table with note "Dropped — not aligned with goals"
     - DEFER: update priority to "deferred" in TODOS.md
     - QUICK_TASK and KEEP: leave as-is in Pending

  9. Write assessment report:
     Save to `.planning/TODO-ASSESSMENT.md`.

  10. Commit:
      ```
      git add .planning/TODOS.md .planning/TODO-ASSESSMENT.md .planning/ROADMAP.md
      git commit -m "assess: evaluate {count} todos — {promote_count} promoted, {drop_count} dropped"
      ```

  11. Display summary:
      ```
      ## Assessment Complete

      Assessed: {total} todos
      Promoted to phases: {count}
      Quick tasks: {count}
      Deferred: {count}
      Dropped: {count}
      Kept: {count}

      → Run `/sn:todo-check` to work on remaining items.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "All pending todos assessed, classified, and actioned"
  ARTIFACTS: [
    ".planning/TODO-ASSESSMENT.md",
    ".planning/TODOS.md (modified)",
    ".planning/ROADMAP.md (modified if promotions)"
  ]
  NEXT_PHASE_EXPECTATION: "Promoted todos appear as phases in ROADMAP.md. Remaining todos are prioritized."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "Every pending todo was assessed with all 5 dimensions",
    "TODO-ASSESSMENT.md exists with full report",
    "Approved recommendations were applied",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.20"
  COST_MODEL: "BEST_REASONING"
</budget>
