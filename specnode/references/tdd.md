---
name: tdd
version: 1.0.0
description: "Criteria-driven test generation, framework detection, and test execution conventions for SN"
domain: testing
authority: "Test generation patterns, framework detection, and test lifecycle conventions"
token-estimate: 1100
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Test generation from PLAN.md acceptance criteria",
    "Test framework detection (never impose a framework)",
    "Test file naming, placement, and execution conventions",
    "Criteria-to-test mapping requirements"
  ]
  DOES_NOT_COVER: [
    "Verification or audit of test results (see verification-patterns reference)",
    "CI/CD pipeline configuration",
    "Performance benchmarking or load testing"
  ]
  CONSULT_WHEN: "A command needs to generate, organize, or run tests for a completed or in-progress phase."
</scope>

## <rules>
  ### TEST-1: Tests are generated from PLAN.md acceptance criteria — never reverse-engineered from implementation
  **Rationale:** Reverse-engineered tests validate what code does, not what it should do. Criteria-driven tests validate intent. If the implementation is wrong, reverse-engineered tests pass anyway — criteria-driven tests catch the bug.

  ### TEST-2: Minimum one test per acceptance criterion — no criterion left untested
  **Rationale:** Untested criteria are unverified promises. The 1:1 minimum ensures every acceptance criterion has at least one executable proof point. Complex criteria may need multiple tests.

  ### TEST-3: Detect the project's test framework — never impose one
  **Rationale:** Imposing Jest on a Vitest project (or vice versa) creates configuration conflicts and developer friction. Detect what exists and conform to it.

  ### TEST-4: Generated tests MUST be immediately runnable without manual setup
  **Rationale:** A test that requires manual configuration to run is a test that won't run. Generated tests must work with the existing project setup: correct imports, proper config paths, valid fixtures.

  ### TEST-5: One test file per source file or feature area — no monolithic test files
  **Rationale:** Monolithic test files become unmaintainable and slow to run. Scoped test files enable targeted test runs and clear ownership of test coverage per feature.

  ### TEST-6: Run all generated tests immediately after writing them
  **Rationale:** A test that has never been run is assumed broken. Immediate execution validates that tests pass (for existing features) or fail meaningfully (for upcoming features). Never commit untested tests.

  ### TEST-7: Test files get their own commit, separate from implementation code
  **Rationale:** Per git-integration conventions, test commits use the `test(phase-{N}):` prefix. Mixing test and implementation commits makes it impossible to revert tests independently.
</rules>

## <patterns>
  ### TEST-PATTERN-1: Framework Detection
  **Trigger:** `sn:util:tests` is invoked and needs to determine which test framework to use.
  **Steps:**
  1. Check for config files: `ls jest.config* vitest.config* .mocharc* karma.conf* pytest.ini* setup.cfg pyproject.toml`.
  2. Check for existing test files: `find . -path "*/test*" -o -path "*/__tests__/*" -o -path "*_test.*" | head -5`.
  3. If config found: use that framework. If multiple configs: prefer the one with existing test files.
  4. If no config but test files exist: infer framework from import statements in those files.
  5. If no config and no tests: ask the user which framework to use — do not guess.
  **Outcome:** Confirmed test framework with correct import syntax and config awareness.

  ### TEST-PATTERN-2: Criteria-to-Test Mapping
  **Trigger:** Test generation begins for a phase with defined acceptance criteria in PLAN.md.
  **Steps:**
  1. Extract all acceptance criteria from PLAN.md task definitions.
  2. For each criterion, write at least one test case that directly validates it.
  3. Name each test with the criterion reference: `"[CRITERION-{N}] {description}"`.
  4. Group tests by source file or feature area per TEST-5.
  5. Run all tests per TEST-6 and report results.
  **Outcome:** Test suite where every acceptance criterion has traceable test coverage.
</patterns>

## <examples>
  ### Example: Framework Detection
  **Context:** Project root contains `vitest.config.ts` and `src/__tests__/auth.test.ts`. No Jest config exists.
  **Action:** Per TEST-PATTERN-1 step 1, `vitest.config.ts` found. Per step 3, use Vitest as the framework.
  **Result:** Generated tests use `import { describe, it, expect } from 'vitest'` and run via `npx vitest run`.

  ### Example: Criteria-to-Test Mapping
  **Context:** Phase 7 PLAN.md has acceptance criterion: "Login endpoint returns 401 for invalid credentials."
  **Action:** Per TEST-1, generate test from criterion (not from inspecting the login route code). Per TEST-2, write at least one test. Per TEST-PATTERN-2 step 3, name it `"[CRITERION-3] Login endpoint returns 401 for invalid credentials"`.
  **Result:** Test file `src/__tests__/auth.test.ts` contains a test that sends invalid credentials to `/api/login` and asserts 401 status.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/util/6-tests.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules TEST-1 through TEST-7, both patterns for test generation workflow"
    }
  ]
</consumers>
