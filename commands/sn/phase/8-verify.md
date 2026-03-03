---
name: sn:phase-verify
cli: sn phase verify
version: 1.0.0
description: Validate built features through conversational UAT
scope: PHASE
argument-hint: "<phase-number>"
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
  Confirm that what was built actually works and matches what the user wanted.
  Not a rubber stamp — a genuine adversarial check that catches gaps between
  the plan and reality before the phase is marked complete.
</intent>

## <capability>
  ROLE: AUDITOR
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
    "@specnode/workflows/verify-work.md",
    "@specnode/workflows/verify-phase.md"
  ]
  TEMPLATES: [
    "@specnode/templates/verification-report.md",
  ]
  REFERENCES: [
    "@specnode/references/verification-patterns.md"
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
     If no phase number provided: "Usage: `/sn:phase-verify <number>`" — exit.

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Locate phase artifacts:
     ```bash
     ls .planning/phases/{N}-*/{N}-PLAN.md 2>/dev/null
     ls .planning/phases/{N}-*/{N}-SUMMARY.md 2>/dev/null
     ```
     If no PLAN.md: "No plan for phase {N}. Run `/sn:phase-plan {N}` first." — exit.
     If no SUMMARY.md: "Phase {N} not yet executed. Run `/sn:phase-execute {N}` first." — exit.

  4. Read phase context:
     - `{N}-PLAN.md` — what was planned (acceptance criteria per task)
     - `{N}-SUMMARY.md` — what was built (files changed, features implemented)
     - `{N}-RESEARCH.md` — original research (if exists)
     - `.planning/REQUIREMENTS.md` — milestone requirements for traceability

  5. Extract acceptance criteria from PLAN.md:
     - Collect all acceptance criteria from every task.
     - Group by category: functional, integration, edge cases.

  ### Workflow Delegation

  6. DELEGATE: @specnode/workflows/verify-work.md
     <!-- Workflow handles the verification process:

          Phase A — Automated Checks:
            - Spawn verifier subagent with:
              * PLAN.md acceptance criteria
              * SUMMARY.md execution record
              * Access to codebase
            - Verifier checks:
              * Every file listed in PLAN.md exists
              * Code compiles / lints clean (if applicable)
              * Test suite passes (if tests exist)
              * Each acceptance criterion has evidence in code
            - Produce preliminary report

          Phase B — Conversational UAT with User:
            - Present findings to user grouped by status:
              * PASS — criteria met with evidence
              * WARN — criteria partially met, needs user judgment
              * FAIL — criteria not met
            - For each WARN/FAIL, ask user:
              * "Is this acceptable?" (with context of what's missing)
              * User approves, flags for fix, or defers
            - Collect user decisions

          Phase C — Gap Analysis:
            - Compare original requirements (from REQUIREMENTS.md) against
              what this phase was supposed to deliver
            - Identify any requirement coverage gaps
            - Present gaps to user

          Returns: VERIFIED(pass_count, warn_count, fail_count) |
                   NEEDS_FIXES(list of issues) |
                   DEFERRED(list of deferred items) -->

  ### Structural Verification

  6b. DELEGATE: @specnode/workflows/verify-phase.md
      <!-- Runs AFTER the UAT check (step 6) as a deeper second pass.
           Workflow handles goal-backward structural verification:
             - Derives must-haves from phase goal
             - Spawns sn-verifier for 3-level artifact checks (EXISTS, SUBSTANTIVE, WIRED)
             - Spawns sn-integration-checker for export/import mapping and E2E flow tracing
             - Assesses each must-have against structural evidence
             - Produces {N}-STRUCTURAL-VERIFICATION.md

           Returns: STRUCTURALLY_SOUND | STRUCTURAL_GAPS(gap_list) | GOAL_NOT_ACHIEVED(reason)

           If STRUCTURAL_GAPS or GOAL_NOT_ACHIEVED:
             - Merge findings into the main verification results as additional WARN/FAIL items.
             - Continue to step 7 with combined results. -->

  ### Frozen Steps — Post-Verification

  7. If `NEEDS_FIXES`:
     - Display list of issues needing fixes.
     - Offer options:
       a. "Fix now" — spawn executor with fix tasks
       b. "Create fix phase" — suggest `/sn:roadmap-insert {N}.1`
       c. "Accept as-is" — proceed to step 8 with warnings recorded
       d. "Cancel" — exit without writing verification

  8. Write VERIFICATION.md to phase directory:
     ```markdown
     # Phase {N} Verification: {slug}
     > Verified: {ISO timestamp}
     > Result: {PASSED | PASSED_WITH_WARNINGS | FAILED}

     ## Summary
     - Criteria checked: {total}
     - Passed: {pass_count}
     - Warnings: {warn_count}
     - Failed: {fail_count}

     ## Detailed Results
     | # | Criterion | Status | Evidence |
     |---|-----------|--------|----------|
     | 1 | {criterion} | {PASS/WARN/FAIL} | {evidence or gap description} |

     ## User Decisions
     {any user overrides or approvals for WARN items}

     ## Deferred Items
     {items deferred to future phases}

     ## Requirement Coverage
     {which milestone requirements this phase addressed}
     ```

  9. Update `.planning/STATE.md`:
     - Set phase status to "verified"
     - Record verification result

  10. Commit:
      ```
      git add .planning/phases/{N}-{slug}/{N}-VERIFICATION.md .planning/STATE.md
      git commit -m "verify(phase-{N}): {result} — {slug}"
      ```

  10b. Push to remote:
       ```
       git push
       ```

  11. Display result:
      ```
      ## Phase {N} Verification: {result}

      Passed: {pass_count}/{total}
      Warnings: {warn_count}
      Failed: {fail_count}

      {if all pass}
      → Run `/sn:phase-transition {N}` to mark SHIPPED and advance to next phase.

      {if warnings}
      → Phase {N} passed with warnings. Run `/sn:phase-transition {N}` to advance, or review deferred items first.

      {if failures remain}
      → Phase {N} has unresolved issues. Consider `/sn:roadmap-insert {N}.1` for fixes.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} verified with detailed acceptance evidence"
  ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-VERIFICATION.md",
  ]
  NEXT_PHASE_EXPECTATION: "Phase is complete. sn:project:progress routes to next phase or milestone audit."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "VERIFICATION.md exists with all acceptance criteria checked",
    "Every FAIL item was addressed (fixed, deferred, or user-approved)",
    "STATE.md updated with phase status = verified",
    "Git commit and push succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.60"
  COST_MODEL: "BEST_REASONING"
</budget>
