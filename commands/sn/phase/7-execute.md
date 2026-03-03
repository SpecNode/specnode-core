---
name: sn:phase-execute
cli: sn phase execute
version: 1.1.0
description: Execute phase plans with wave-based parallelization
scope: PHASE
argument-hint: "<phase-number> [--dry-run]"
argument-instructions: |
  First argument is the phase number (integer or decimal like 5.1).
  --dry-run shows what would be executed without making changes.
allowed-tools:
  - Read
  - Write
  - Edit
  - Bash
  - Glob
  - Grep
  - Task
  - AskUserQuestion
---

## <intent>
  Build exactly what the plan says, wave by wave, with atomic commits per wave.
  The executor should not need to make architectural decisions — those were made
  during planning. Deviations from the plan are flagged, not silently absorbed.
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
    "@.specnode/project/constraints.json",
    "@.specnode/milestone/interface_contract.json"
  ]
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/execute-phase.md"
  ]
  TEMPLATES: [
    "@specnode/templates/summary.md"
  ]
  REFERENCES: [
    "@specnode/references/git-integration.md",
    "@specnode/references/checkpoints.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--dry-run", description: "Show execution plan without making changes" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Validation

  1. Parse $ARGUMENTS to extract phase number and flags.
     If no phase number provided: "Usage: `/sn:phase-execute <number>`" — exit.

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Locate phase plans in priority order:
     ```bash
     ls .planning/phases/{N}-*/{N}-PLAN-FROZEN.md 2>/dev/null   # (a) frozen spec — zero interpretation
     ls .planning/phases/{N}-*/{N}-HARDENED-PLAN.md 2>/dev/null  # (b) hardened (may contain multi-plan sections)
     ls .planning/phases/{N}-*/{N}-PLAN-HARDENED.md 2>/dev/null  # (c) legacy hardened single plan
     ls .planning/phases/{N}-*/{N}-*-PLAN.md 2>/dev/null         # (d) mini plans (15-01-PLAN.md, etc.)
     ls .planning/phases/{N}-*/{N}-PLAN.md 2>/dev/null           # (e) single plan fallback
     ```
     Use the first match found (a > b > c > d > e).
     If (b) found: parse by `# Hardened Plan {N}-0X` headings to extract mini plans.
     If (d) found: read all mini plans and group by their `wave:` frontmatter value.
     If none found: "No plan for phase {N}. Run `/sn:phase-plan {N}` first." — exit.

  4. Read source plan(s) fully. Extract:
     - Total task count (across all mini plans if multi-plan)
     - Wave grouping: for multi-plan sources, mini plans with the same `wave:` value
       form a wave group and their tasks execute in parallel. Different wave values
       execute sequentially (wave 1 before wave 2 before wave 3).
     - For frozen specs: waves are already defined by `## Wave N:` headings,
       and mini plans within a wave by `### Plan 0X` sub-headings.
     - File paths to create/modify per task
     - Acceptance criteria per task

  5. Check for existing progress (partial execution):
     ```bash
     ls .planning/phases/{N}-*/{N}-SUMMARY.md 2>/dev/null
     ```
     If SUMMARY.md exists:
     - Read it to determine which waves are already complete.
     - Ask user: "Phase {N} was partially executed (waves 1-{X} done). Resume from wave {X+1}?"
       a. "Resume" — continue from last completed wave
       b. "Restart" — delete SUMMARY.md and start from wave 1
       c. "Cancel" — exit

  6. Verify git working tree is clean:
     ```bash
     git status --porcelain 2>/dev/null | head -10
     ```
     If uncommitted changes exist:
     - Warn user: "Uncommitted changes detected. Recommend committing or stashing first."
     - Ask: "Continue anyway?" (Yes / Stash first / Cancel)
     - If "Stash first": `git stash push -m "pre-execute-phase-{N}"`

  7. If `--dry-run`:
     - Display wave breakdown: tasks per wave, files affected, estimated effort.
     - "Dry run complete. Run without `--dry-run` to execute." — exit.

  ### Workflow Delegation

  8. DELEGATE: @specnode/workflows/execute-phase.md
     <!-- Workflow handles wave-by-wave execution with maximum parallelism:

          For each wave W (sequential — wave 1 completes before wave 2 starts):

            PARALLEL AGENT SPAWNING:
            - Identify all mini plans (or task groups) assigned to wave W.
            - Spawn ONE Task agent per mini plan using subagent_type="sn-executor",
              running ALL agents concurrently in a single message with multiple
              Task tool calls. Each agent gets:
                - Its mini plan's full task list (or the frozen spec section)
                - File paths to create/modify
                - Acceptance criteria
                - Project context (constraints, conventions)
              Example: Wave 1 has Plan 01 + Plan 02 → spawn 2 agents simultaneously.
              Example: Wave 2 has Plan 03 only → spawn 1 agent.
            - For frozen specs: each `### Plan 0X` section within a `## Wave N:`
              heading is one independent agent workload.
            - For non-frozen sources: each mini plan with matching wave value
              is one independent agent workload.
            - CRITICAL: Use `isolation: "worktree"` for parallel agents in the
              same wave to prevent file conflicts. Merge worktree changes after
              all agents complete.

            - Wait for ALL agents in the wave to complete.
            - Collect results: files changed, issues encountered.

            - Wave checkpoint:
              * Verify all wave tasks completed
              * If any task failed: STOP, report failure, ask user
              * If deviation from plan detected: flag to user, get approval
              * Atomic commit for the wave:
                git add {changed files}
                git commit -m "feat(phase-{N}): wave {W} — {wave description}"

          After all waves complete:
            - Run integration check across all wave outputs
            - Generate SUMMARY.md from execution results

          Returns: COMPLETED | FAILED(wave, task, reason) | DEVIATION(details) -->

  ### Frozen Steps — Post-Execution

  9. If `FAILED`:
     - Display which wave and task failed, with error details.
     - Offer options:
       a. "Retry wave" — re-delegate from failed wave
       b. "Debug" — suggest `/sn:session-debug "{failure reason}"`
       c. "Manual fix" — pause for user intervention, then retry
       d. "Abort" — mark phase as failed in STATE.md

  10. If `DEVIATION`:
      - Display what deviated from the plan and why.
      - Ask user to approve or reject the deviation.
      - If approved: continue execution.
      - If rejected: rollback wave and retry.

  11. If `COMPLETED`:
      - Write SUMMARY.md to phase directory:
        ```markdown
        # Phase {N} Summary: {slug}
        > Executed: {ISO timestamp}
        > Waves: {wave_count}
        > Tasks: {task_count}
        > Status: complete

        ## What Was Built
        {list of features/changes implemented}

        ## Files Changed
        {list of files created or modified}

        ## Deviations
        {any approved deviations from plan, or "None"}

        ## Commits
        {list of wave commits with short hashes}
        ```

  12. Update `.planning/STATE.md`:
      - Set phase status to "executed"
      - Record completion timestamp

  13. Final commit for summary:
      ```
      git add .planning/phases/{N}-{slug}/{N}-SUMMARY.md .planning/STATE.md
      git commit -m "feat(phase-{N}): complete execution — {slug}"
      ```

  13b. Push to remote:
       ```
       git push
       ```

  14. Display completion report:
      ```
      ## Phase {N} Executed: {slug}

      Waves completed: {wave_count}
      Tasks completed: {task_count}
      Files changed: {file_count}
      Commits: {commit_count}

      → Run `/sn:phase-verify {N}` to validate the implementation.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} implemented with atomic commits per wave"
  ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-SUMMARY.md"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:verify can validate implementation against plan and requirements"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "All tasks in the source plan (frozen/hardened/mini/single) were executed or explicitly skipped",
    "SUMMARY.md exists with complete execution record",
    "Each wave has an atomic git commit",
    "STATE.md updated with phase status = executed",
    "No unresolved deviations from plan",
    "Git push to remote succeeded"
  ]
  ALTERNATIVES: [
    {
      path: "sequential-execution",
      cost: "slower but simpler — no parallel waves",
      rejected_reason: "wave parallelization reduces execution time significantly"
    }
  ]
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$2.00"
  COST_MODEL: "BEST_EXECUTION"
</budget>
