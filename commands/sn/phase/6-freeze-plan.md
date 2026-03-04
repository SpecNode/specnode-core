---
name: sn:phase-freeze-plan
cli: sn phase freeze-plan
version: 2.0.0
description: Freeze hardened plan into deterministic machine specification
scope: PHASE
argument-hint: "<phase-number>"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
agents:
  - sn-spec-freezer
  - sn-freeze-checker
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
  WORKFLOWS: [
    "@specnode/workflows/freeze-plan.md"
  ]
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/agent-handoff-protocol.md"
  ]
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

  3. Read source plan fully (to verify it's non-empty and well-formed).

  ### Workflow Delegation

  4. DELEGATE: @specnode/workflows/freeze-plan.md
     <!-- Workflow handles:
          - SPAWN sn-spec-freezer to transform plan into PLAN-FROZEN.md
          - SPAWN sn-freeze-checker to validate the frozen spec
          - Iteration loop: max 2 passes between freezer and checker
          - Returns: FREEZE_COMPLETE | FAILED(freeze, reason) | BLOCKED(reason)

          Freezer reads:
          - Plan source (from step 2 priority cascade)
          - Codebase files (for exact content in frozen specs)
          - PROJECT.md (for conventions and constraints)

          Checker validates:
          - Zero TODO/TBD/FIXME markers
          - All file paths verified via filesystem
          - All code blocks are literal (no pseudocode)
          - All validation commands are executable -->

  5. BRANCH on workflow return:
     - IF FREEZE_COMPLETE: continue to step 6
     - IF BLOCKED(reason): display reason, exit
     - IF FAILED(freeze, reason): display reason with resume instructions, exit

  6. Commit:
     ```
     git add .planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md
     git add .planning/phases/{N}-{slug}/validate-{N}.sh
     git commit -m "freeze(phase-{N}): deterministic spec — {task_count} tasks, {wave_count} waves"
     ```

  7. Display summary:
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

  8. **STOP.** Do NOT execute. Only produce the frozen specification.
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
    "Workflow returned FREEZE_COMPLETE (not FAILED or BLOCKED)",
    "PLAN-FROZEN.md contains no vague language — every instruction is literal",
    "Freeze checker validated: zero TODO/TBD/FIXME, valid paths, complete code, executable validations",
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
