---
name: validation
version: 1.0.0
description: "Test coverage planning — strategy, targets, per-task verification map, and sampling rate"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-VALIDATION.md"
produced-by:
  - agent: "sn-planner"
    when: "During plan construction when the phase includes testable code changes"
consumed-by:
  - agent: "sn-executor"
    reads: "Per-task verification map — to know which tests to write alongside each task"
  - agent: "sn-verifier"
    reads: "Coverage targets, test strategy — to validate that test obligations were met"
---

## <purpose>
  Defines what testing is required for a phase and maps test obligations to
  specific plan tasks. Without this artifact, test coverage is ad-hoc — the
  executor writes tests for whatever seems important, the verifier has no
  baseline to check against, and gaps only surface in production. VALIDATION.md
  makes test planning explicit and auditable.
</purpose>

## <scaffold>
  # Phase {N} Validation Plan: {phase_name}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: COMPLETE
  > Produced by: sn-planner

  ## Test Strategy
  <!-- Which testing levels apply to this phase.
       Format: bulleted list with rationale.
       Each: "- **{level}:** {YES|NO} — {rationale}"
       Levels: Unit, Integration, E2E
       At least one level must be YES.
       If a level is NO, explain why (e.g., "E2E: NO — no user-facing behavior changes").
       Include the test runner and configuration used. -->

  ## Coverage Targets
  <!-- Quantitative coverage requirements for this phase.
       Format:
       - Minimum line coverage: {percent}% for new files
       - Critical paths: {list of functions/modules that MUST have tests}
       - Existing file policy: {whether modified files need new tests or just regression}

       Rules:
       - New files created by this phase: minimum coverage applies
       - Modified files: at minimum, new code paths must be tested
       - Critical paths are functions where bugs would be severe — these get explicit tests -->

  ## Per-Task Verification Map
  <!-- Table mapping each plan task to its test obligations.
       Format:
       | Task ID | Description | Test Type | What to Test | Priority |
       |---------|-------------|-----------|--------------|----------|
       | {id}    | {task desc} | {unit/integration/e2e/none} | {specific behavior to verify} | {P0/P1/P2} |

       Priority:
       P0 = must test, phase fails without it
       P1 = should test, high risk if skipped
       P2 = nice to have, test if time permits

       Every task in the plan must appear in this table.
       Tasks with "none" test type must explain why (e.g., "config change, no logic"). -->

  ## Test Framework
  <!-- How tests are run for this phase.
       Format:
       - Framework: {name and version}
       - Run command: `{exact command to run tests}`
       - Config file: `{path to test config}`
       - Coverage command: `{exact command to check coverage}` (if applicable)

       This ensures the executor and verifier use the same test infrastructure. -->

  ## Sampling Rate
  <!-- For large phases: which tasks get full test coverage vs spot checks.
       Format:
       - Full coverage: Tasks with priority P0 and P1 (estimated: {N} tasks)
       - Spot checks: Tasks with priority P2 ({N} tasks — {selection criteria})
       - Skip: Tasks marked "none" in verification map ({N} tasks)

       If the phase has fewer than 8 tasks, write "N/A — all tasks get full coverage."
       Sampling only applies to phases with 10+ tasks where testing everything
       would exceed the execution budget. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-VALIDATION.md`
  - [ ] All 5 section headers are present (Test Strategy through Sampling Rate)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Test Strategy lists all three levels (Unit, Integration, E2E) with YES/NO and rationale
  - [ ] Coverage Targets includes a minimum percentage for new files
  - [ ] Per-Task Verification Map has one row per task in the phase plan
  - [ ] Test Framework includes exact run command
  - [ ] Sampling Rate is either "N/A" with reason or includes full/spot/skip breakdown
</completeness>

## <quality_signals>
  ### Per-Task Verification Map
  GOOD: "| 14-01 | Add TodoAssessor class | unit | assess() returns scored results for valid input; throws on empty array; handles mixed priorities | P0 |
        | 14-02 | Add priority weight config | none | Config-only change, no logic — weights validated by 14-01 tests | — |
        | 14-03 | Wire assessor into CLI | integration | `sn todo assess` exits 0 with valid todos, exits 1 with no todos, renders table output | P0 |"
  BAD: "| 14-01 | Add class | unit | Test it | P0 |
        | 14-02 | Config | none | N/A | — |"
  WHY: "The executor reads 'What to Test' to write test cases. Vague descriptions
        produce vague tests that miss edge cases. Specific behaviors produce
        specific assertions."

  ### Coverage Targets
  GOOD: "- Minimum line coverage: 80% for new files
        - Critical paths: `TodoAssessor.assess()`, `PriorityScorer.score()`,
          `CLI todo assess handler` — these are the core logic paths
        - Existing file policy: `todo.ts` is modified — new subcommand path must
          have integration test, existing paths are regression-tested by existing suite"
  BAD: "- Coverage: should be good
        - Test the important stuff"
  WHY: "The verifier needs numeric targets and named critical paths to validate.
        'Should be good' is unverifiable. Named functions with percentages are
        mechanically checkable."
</quality_signals>
