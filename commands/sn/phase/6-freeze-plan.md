---
name: sn:phase-freeze-plan
cli: sn phase freeze-plan
version: 1.1.0
description: Freeze hardened plan into deterministic machine specification
scope: PHASE
argument-hint: "<phase-number>"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Transform a hardened plan into a fully deterministic specification that
  requires zero interpretation from the executor. Every step has exact file
  paths, exact code patterns, exact validation commands. The frozen spec
  can be handed to any execution agent (including Codex) and produce
  identical results every time.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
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
  <!-- Fully frozen. The freezing process itself must be deterministic. -->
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
     If no phase number: "Usage: `/sn:phase-freeze-plan <number>`" — exit.

  2. Look for plans in priority order:
     ```bash
     ls .planning/phases/{N}-*/{N}-HARDENED-PLAN.md 2>/dev/null    # (a) hardened file (may contain multiple mini plans)
     ls .planning/phases/{N}-*/{N}-PLAN-HARDENED.md 2>/dev/null    # (b) legacy hardened single plan
     ls .planning/phases/{N}-*/{N}-*-PLAN.md 2>/dev/null           # (c) original mini plans (15-01-PLAN.md, etc.)
     ls .planning/phases/{N}-*/{N}-PLAN.md 2>/dev/null             # (d) single plan fallback
     ```
     If (a) found: parse by `# Hardened Plan {N}-0X` headings to split into mini plans.
       Each heading boundary = one mini plan. Freeze each as its own wave group.
     If (b) found: use as single source (existing behavior).
     If (c) found: warn "No hardened plan found. Recommend `/sn:phase-assess-plan {N}` first."
       Read all mini plans and freeze each as its own wave group.
     If (d) found: warn same, freeze single plan.
     If none found: "No plan for phase {N}." — exit.

  3. Read source plan fully.

  4. Read codebase context needed for freezing:
     - Current file tree (relevant directories)
     - Existing file contents for files the plan modifies
     - Import patterns, naming conventions from codebase

  ### Frozen Steps — Freeze Each Task

  5. For each mini plan (from hardened file split or from individual plan files),
     produce frozen specifications for all tasks within it:
     - Each mini plan becomes a wave group in the frozen spec
     - Wave numbering follows the mini plan's `wave:` frontmatter value
     - Mini plans sharing the same wave value can be parallelized
     - For single-plan sources, treat the whole plan as one wave group

     For each task within a mini plan, produce a frozen specification:

     **5a. File Operations — make exact:**
     - "Create {file}" → specify full path, exact initial content (not pseudocode)
     - "Modify {file}" → specify exact `old_string` and `new_string` for Edit tool
     - "Delete {file}" → specify exact path

     **5b. Code Patterns — make literal:**
     - "Add a function that..." → write the exact function signature and body
     - "Import {library}" → write the exact import statement
     - "Add error handling" → write the exact try/catch or error check code

     **5c. Shell Commands — make executable:**
     - "Install dependency" → `npm install {exact-package}@{exact-version}`
     - "Run tests" → exact test command with expected exit code
     - "Create directory" → `mkdir -p {exact-path}`

     **5d. Validation — make verifiable:**
     - "Verify it works" → exact command that produces exact expected output
     - "Check file exists" → `test -f {path} && echo "PASS" || echo "FAIL"`
     - "Ensure no errors" → exact lint/compile command with expected exit code 0

  6. Write PLAN-FROZEN.md:
     ```markdown
     # Frozen Specification: Phase {N} — {slug}
     > Frozen: {ISO timestamp}
     > Source: {PLAN-HARDENED.md or PLAN.md}
     > Determinism: FULL — every step produces identical output regardless of executor

     ## Execution Contract
     - This spec requires NO interpretation
     - Every file operation has exact content
     - Every shell command is copy-paste executable
     - Every validation has exact expected output
     - Deviations from this spec are ERRORS, not creative decisions

     ## Prerequisites
     {exact commands to verify prerequisites are met}

     ## Wave 1: {mini plan 01 title} + {mini plan 02 title}  (if same wave)

     ### Plan 01 — {mini plan 01 title}

     #### Task 1.1: {task name}

     **Operation:** CREATE | MODIFY | DELETE
     **File:** {exact absolute path}

     **Action:**
     ```
     {exact file content for CREATE}
     {exact old_string → new_string for MODIFY}
     {exact path for DELETE}
     ```

     **Validation:**
     ```bash
     {exact command}
     # Expected output: {exact string}
     ```

     #### Task 1.2: ...

     ### Plan 02 — {mini plan 02 title}
     ...

     ## Wave 2: {mini plan 03 title}
     ### Plan 03 — {mini plan 03 title}
     ...

     <!-- For single-plan sources, omit Plan sub-headings and use original flat structure -->

     ## Post-Execution Validation
     {comprehensive validation commands that confirm all tasks succeeded}
     ```
     Save to `.planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md`.

  7. Generate validation script:
     ```bash
     #!/bin/bash
     # Auto-generated validation for Phase {N}
     PASS=0
     FAIL=0

     # Task validations
     {for each task validation command}
     if {command}; then PASS=$((PASS+1)); else FAIL=$((FAIL+1)); echo "FAIL: {task}"; fi

     echo "Results: $PASS passed, $FAIL failed"
     test $FAIL -eq 0
     ```
     Save to `.planning/phases/{N}-{slug}/validate-{N}.sh`.

  8. Commit:
     ```
     git add .planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md
     git add .planning/phases/{N}-{slug}/validate-{N}.sh
     git commit -m "freeze(phase-{N}): deterministic spec — {task_count} tasks, {wave_count} waves"
     ```

  9. Display summary:
     ```
     ## Plan Frozen: Phase {N}

     Source: {PLAN-HARDENED.md or PLAN.md}
     Tasks: {count} (fully specified)
     Waves: {count}
     Validation script: validate-{N}.sh

     Files produced:
     - {N}-PLAN-FROZEN.md — deterministic execution spec
     - validate-{N}.sh — automated validation script

     This spec can be executed by any agent without interpretation.
     → Run `/sn:phase-execute {N}` to execute from the frozen spec.
     ```

  10. **STOP.** Do NOT execute. Only produce the frozen specification.
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} plan frozen into deterministic machine specification"
  ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md",
    ".planning/phases/{N}-{slug}/validate-{N}.sh"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:execute reads PLAN-FROZEN.md for zero-interpretation execution"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "PLAN-FROZEN.md contains no vague language — every instruction is literal",
    "Every CREATE operation has exact file content (not pseudocode)",
    "Every MODIFY operation has exact old_string and new_string",
    "Every validation has exact expected output",
    "validate-{N}.sh is executable and tests all tasks",
    "No implementation code was written — only specification artifacts",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.70"
  COST_MODEL: "BEST_REASONING"
</budget>
