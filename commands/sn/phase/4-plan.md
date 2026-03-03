---
name: sn:phase-plan
cli: sn phase plan
version: 1.0.0
description: Create detailed phase plan with research and verification
scope: PHASE
argument-hint: "<phase-number> [--skip-research] [--gaps]"
argument-instructions: |
  First argument is the phase number (integer or decimal like 5.1).
  --skip-research skips the research step and goes straight to planning.
  --gaps activates gap closure mode (uses gap analysis as input instead of roadmap).
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
  - AskUserQuestion
---

## <intent>
  Produce an unambiguous, step-by-step PLAN.md that an executor agent can follow
  without asking questions. The plan must be grounded in research, validated by
  a plan checker, and approved by the user before execution begins.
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
    "@.specnode/project/constraints.json",
    "@.specnode/milestone/interface_contract.json"
  ]
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/plan-phase.md"
  ]
  TEMPLATES: [
    "@specnode/templates/research.md",
    "@specnode/templates/phase-prompt.md"
  ]
  REFERENCES: [
    "@specnode/references/phase-argument-parsing.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--skip-research", description: "Skip research step, plan directly from roadmap description" },
    { flag: "--gaps", description: "Gap closure mode — plan from gap analysis instead of roadmap" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Validation

  1. Parse $ARGUMENTS to extract phase number and flags.
     If no phase number provided: "Usage: `/sn:phase-plan <number>`" — exit.

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/ROADMAP.md` and verify phase number exists.
     If phase not found: "Phase {N} not in roadmap. Run `/sn:roadmap-add` to add it." — exit.

  4. Extract phase description and dependencies from ROADMAP.md.

  5. Check if phase already has a plan:
     ```bash
     ls .planning/phases/{N}-*/{N}-PLAN.md 2>/dev/null
     ```
     If plan exists:
     - Ask user via AskUserQuestion:
       a. "Replan" — delete existing plan and start fresh
       b. "View existing" — display current plan, then exit
       c. "Cancel" — exit
     - If "Replan": delete existing PLAN.md.

  6. Create phase directory if it doesn't exist:
     ```bash
     # Extract slug from roadmap description (lowercase, hyphens, max 40 chars)
     mkdir -p ".planning/phases/{N}-{slug}"
     ```

  7. Check dependency phases are complete:
     - For each dependency listed in ROADMAP.md, verify it has a SUMMARY.md.
     - If incomplete dependencies: warn user but allow continuing.

  ### Frozen Steps — Research (unless --skip-research)

  8. If `--skip-research` flag is NOT set:
     - Read existing research if available:
       ```bash
       ls .planning/phases/{N}-*/{N}-RESEARCH.md 2>/dev/null
       ```
     - If no existing research, read `.planning/PROJECT.md` and `.planning/research/SUMMARY.md`
       for project context.

  ### Workflow Delegation

  9. DELEGATE: @specnode/workflows/plan-phase.md
     <!-- Workflow handles:
          Phase A — Research (if not --skip-research and no existing research):
            - Spawn researcher subagent with phase description + project context
            - Researcher investigates: relevant codebase areas, API patterns,
              existing implementations, potential blockers
            - Write {N}-RESEARCH.md

          Phase B — Planning:
            - Spawn planner subagent with:
              * Phase description from ROADMAP.md
              * Research findings ({N}-RESEARCH.md)
              * Project constraints from <inheritance>
              * Dependency phase summaries (if any)
            - Planner produces {N}-PLAN.md with:
              * Task breakdown (numbered, unambiguous steps)
              * File paths to create/modify
              * Wave grouping (which tasks can run in parallel)
              * Acceptance criteria per task
              * Estimated complexity per task

          Phase C — Verification:
            - Spawn plan-checker subagent with PLAN.md + RESEARCH.md
            - Checker validates:
              * No vague instructions ("handle errors", "implement properly")
              * All file paths are specific
              * Wave dependencies are correct
              * Acceptance criteria are testable
            - If issues found: return to planner with feedback (max 2 iterations)
            - If clean: proceed

          Phase D — User Approval:
            - Display plan summary to user
            - Ask: Approve / Revise / Cancel
            - If Revise: gather feedback, return to Phase B
            - If Cancel: delete plan, exit

          Returns: APPROVED | CANCELLED -->

  ### Frozen Steps — Post-Workflow

  10. If `CANCELLED`: "Planning cancelled for phase {N}." — exit.

  11. Verify artifacts exist:
      ```bash
      test -f ".planning/phases/{N}-{slug}/{N}-PLAN.md" && echo "plan exists"
      test -f ".planning/phases/{N}-{slug}/{N}-RESEARCH.md" && echo "research exists"
      ```

  12. Update `.planning/STATE.md`:
      - Set active phase to {N}
      - Set phase status to "planned"

  13. Stage and commit:
      ```
      git add .planning/phases/{N}-{slug}/ .planning/STATE.md
      git commit -m "plan(phase-{N}): {slug}"
      ```

  14. Display completion summary:
      ```
      ## Phase {N} Planned: {slug}

      Tasks: {task_count}
      Waves: {wave_count}
      Estimated complexity: {S/M/L}

      Files created:
      - .planning/phases/{N}-{slug}/{N}-PLAN.md
      - .planning/phases/{N}-{slug}/{N}-RESEARCH.md

      → Run `/sn:phase-execute {N}` to start building.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} planned with executable PLAN.md"
  ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-PLAN.md",
    ".planning/phases/{N}-{slug}/{N}-RESEARCH.md"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:execute can load PLAN.md and execute without asking questions"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "PLAN.md exists and is non-empty",
    "PLAN.md contains no vague instructions (no 'handle errors', 'implement properly')",
    "Every task in PLAN.md has a specific file path and acceptance criteria",
    "RESEARCH.md exists (unless --skip-research was used)",
    "STATE.md updated with phase status = planned",
    "Git commit succeeded"
  ]
  ALTERNATIVES: [
    {
      path: "skip-research",
      cost: "faster but riskier plans — may miss edge cases",
      rejected_reason: "research improves plan quality by ~40%"
    }
  ]
  ON_FAIL: "RETRY(max=2) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.80"
  COST_MODEL: "BEST_REASONING"
</budget>
