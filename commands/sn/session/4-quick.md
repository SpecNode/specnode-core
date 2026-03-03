---
name: sn:session-quick
cli: sn session quick
version: 1.0.0
description: Execute a quick task with atomic commits and state tracking
scope: PHASE
argument-hint: "[task description] [--full]"
argument-instructions: |
  Everything before flags is the task description.
  --full enables plan checking and post-execution verification.
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
  - Task
  - AskUserQuestion
---

## <intent>
  Execute small, ad-hoc tasks with the same guarantees as full phase execution
  (atomic commits, state tracking) but without the ceremony of planning, research,
  and verification. The user knows exactly what they want — just do it cleanly.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: BEST_EXECUTION
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: [
    "@.specnode/project/constraints.json"
  ]
  <!-- Quick tasks still respect project-level constraints. -->
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/quick.md"
  ]
  TEMPLATES: []
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--full", description: "Enable plan checking (max 2 iterations) and post-execution verification" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS:
     - Extract task description (everything before flags).
     - Detect `--full` flag.
     - If no task description provided, ask user: "What do you need done?"

  2. Read `.planning/STATE.md` for project context.

  3. Generate task slug from description (lowercase, hyphens, max 40 chars).

  4. Create quick task directory:
     ```bash
     mkdir -p .planning/quick
     ```

  5. Write quick task file `.planning/quick/{slug}.md`:
     ```markdown
     # Quick Task: {description}
     > Started: {ISO timestamp}
     > Mode: {standard | full}
     > Status: in_progress

     ## Task
     {full task description}

     ## Plan
     (populated by planner)

     ## Result
     (populated after execution)
     ```

  ### Workflow Delegation

  6. DELEGATE: @specnode/workflows/quick.md
     <!-- Workflow handles:
          - Spawn planner agent (quick mode — single plan, no research)
          - If --full: run plan checker (max 2 iterations)
          - Spawn executor agent with the plan
          - If --full: run verifier agent
          - Collect results
          Returns: COMPLETED | FAILED | NEEDS_INPUT -->

  ### Frozen Steps — Post-Execution

  7. Update quick task file with results:
     - Set status to `completed` or `failed`
     - Record what was done, files changed

  8. Update `.planning/STATE.md`:
     - Add entry to "Quick Tasks Completed" section (NOT ROADMAP.md)
     - Format: `| {date} | {slug} | {one-line summary} |`

  9. Stage changed files and commit:
     ```
     git add -A
     git commit -m "quick: {slug}"
     ```
     If commit fails, show error and let user handle manually.

  10. Report to user:
      ```
      ## Quick Task Complete
      Task: {description}
      Files changed: {count}
      Commit: {short hash}
      ```

  11. If task failed:
      ```
      ## Quick Task Failed
      Task: {description}
      Reason: {failure reason}

      Options:
      - Retry with more context
      - Convert to full phase: /sn:roadmap-add "{description}"
      - Debug: /sn:session-debug "{failure reason}"
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Quick task executed with atomic commit and state tracking"
  ARTIFACTS: [
    ".planning/quick/{slug}.md"
  ]
  NEXT_PHASE_EXPECTATION: "Task is done. No downstream phase depends on quick tasks."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "Quick task file exists with status updated",
    "STATE.md updated with task entry",
    "Git commit succeeded with atomic changes",
    "If --full: verification passed"
  ]
  ALTERNATIVES: [
    {
      path: "convert-to-phase",
      cost: "full planning cycle",
      rejected_reason: "task is small enough for quick execution"
    }
  ]
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.15"
  COST_MODEL: "BEST_EXECUTION"
</budget>
