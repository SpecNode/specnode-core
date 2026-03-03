---
name: sn:util-tests
cli: sn util tests
version: 1.0.0
description: Generate tests for a completed phase from specs and acceptance criteria
scope: PHASE
argument-hint: "<phase-number>"
allowed-tools:
  - Read
  - Write
  - Edit
  - Bash
  - Glob
  - Grep
  - Task
---

## <intent>
  Generate meaningful tests that verify a phase's acceptance criteria are met.
  Tests are derived from the plan's criteria, not guessed from code — ensuring
  they test what was intended, not just what happens to exist.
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
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/add-tests.md"
  ]
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/tdd.md"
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
     If no phase number: "Usage: `/sn:util-tests <number>`" — exit.

  2. Verify phase has been executed:
     ```bash
     ls .planning/phases/{N}-*/{N}-SUMMARY.md 2>/dev/null
     ```
     If no SUMMARY.md: "Phase {N} not yet executed. Run `/sn:phase-execute {N}` first." — exit.

  3. Read phase artifacts:
     - `{N}-PLAN.md` — acceptance criteria per task
     - `{N}-SUMMARY.md` — files changed, features implemented
     - `{N}-VERIFICATION.md` (if exists) — known pass/fail criteria

  4. Extract all acceptance criteria from PLAN.md.

  5. Detect test framework and conventions:
     ```bash
     # Check for test configs
     ls jest.config* vitest.config* pytest.ini setup.cfg .mocharc* Cargo.toml 2>/dev/null
     # Check existing test patterns
     find . -maxdepth 3 -name "*.test.*" -o -name "*.spec.*" -o -name "test_*" 2>/dev/null | head -10
     ```

  ### Workflow Delegation

  6. DELEGATE: @specnode/workflows/add-tests.md
     <!-- Workflow handles:
          - Analyze acceptance criteria and map to testable assertions
          - Identify test file locations based on project conventions
          - Spawn test-writer subagent with:
            * Acceptance criteria list
            * Source file paths from SUMMARY.md
            * Test framework and conventions
            * Existing test patterns as examples
          - Agent generates test files:
            * One test file per source file or per feature group
            * Each acceptance criterion becomes at least one test case
            * Tests are runnable (not pseudocode)
          - Run tests to verify they pass:
            * Execute test suite
            * Report pass/fail counts
          Returns: TESTS_WRITTEN(count, pass, fail) | FAILED(reason) -->

  ### Frozen Steps — Post-Generation

  7. If `FAILED`:
     - Display error reason.
     - "Test generation failed. Check test framework configuration." — exit.

  8. Display results:
     ```
     ## Tests Generated for Phase {N}

     Test files: {count}
     Test cases: {total_cases}
     Passing: {pass_count}
     Failing: {fail_count}

     Files created:
     {list of test files}

     Criteria coverage:
     {list of acceptance criteria and which test covers each}
     ```

  9. Commit:
     ```
     git add {test files}
     git commit -m "test(phase-{N}): add {total_cases} tests for {slug}"
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} has generated tests covering acceptance criteria"
  ARTIFACTS: [
    "{test files based on project conventions}"
  ]
  NEXT_PHASE_EXPECTATION: "Tests can be run independently to verify phase implementation"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "At least one test file was created",
    "Every acceptance criterion has at least one corresponding test",
    "Tests are syntactically valid (no parse errors)",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.40"
  COST_MODEL: "BEST_EXECUTION"
</budget>
