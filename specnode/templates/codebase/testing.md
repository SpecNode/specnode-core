---
name: codebase-testing
version: 1.0.0
description: "Test infrastructure — framework, patterns, coverage, and test writing conventions"
type: codebase
output-path: ".planning/codebase/testing.md"
produced-by:
  - agent: "sn-mapper-worker"
    when: "During map-codebase workflow, testing variant"
consumed-by:
  - agent: "sn-executor"
    reads: "Test patterns, mock setup — to write tests that match existing style"
  - agent: "sn:util:tests"
    reads: "Framework, conventions — to generate tests following project patterns"
  - agent: "sn-verifier"
    reads: "Test commands, coverage expectations — to run verification"
---

## <purpose>
  Documents how tests are written, run, and organized in the codebase. Without
  this, agents produce tests that use the wrong framework, wrong assertion style,
  wrong mock patterns, or wrong file locations. The testing map ensures generated
  tests are indistinguishable from hand-written ones and actually run in the
  existing test pipeline.
</purpose>

## <scaffold>
  # Codebase Testing Analysis

  > Scanned: {YYYY-MM-DD}
  > Status: COMPLETE
  > Mapper: sn-mapper-worker (testing)

  ## Test Framework
  <!-- Which framework, how configured.
       Include:
       - Framework name and version
       - Config file location and key settings
       - Global setup/teardown files
       - Reporter configuration
       Example: "Vitest 2.1.8, configured in vitest section of vite.config.ts.
       globals: true (no explicit imports needed). Reporter: default." -->

  ## Test Organization
  <!-- Where tests live and how they're named.
       Include:
       - Co-located vs separate directory
       - Naming convention ({name}.test.ts, {name}.spec.ts, etc.)
       - Test grouping (describe blocks, file-per-feature, etc.)
       Format: description with directory tree showing test file locations. -->

  ## Test Patterns
  <!-- Common patterns used in existing tests.
       Include:
       - Mock patterns (vi.mock, vi.fn, manual mocks, constructor mocks)
       - Setup/teardown (beforeEach, afterEach, beforeAll)
       - Assertion style (expect().toBe, expect().toEqual, etc.)
       - Async test patterns (await, resolves/rejects)

       Format: one subsection per pattern with code snippet from actual tests. -->

  ## Test Commands
  <!-- How to run tests.
       Format:
       - All tests: {command}
       - Single file: {command}
       - Watch mode: {command}
       - Coverage: {command}

       Include any environment setup required (e.g., "requires .env with TEST_DB_PATH"). -->

  ## Coverage
  <!-- Current test coverage status.
       Include:
       - Total test count
       - Files with tests vs files without
       - Known gaps (untested modules)
       Format: summary paragraph + table of tested modules. -->

  ## Gotchas
  <!-- Testing pitfalls specific to this codebase.
       Format: numbered list.
       Each: "{gotcha} — {how to avoid it}"
       Example: "vi.mock hoisting prevents reading source files in same module —
       use vi.importActual('fs') to bypass." -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/codebase/testing.md`
  - [ ] All 6 section headers are present (Test Framework through Gotchas)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Test Framework includes framework name, version, and config location
  - [ ] Test Patterns includes at least 2 code snippets from actual tests
  - [ ] Test Commands includes at least the "all tests" and "single file" commands
  - [ ] Gotchas has at least 1 entry (every codebase has testing gotchas)
</completeness>

## <quality_signals>
  ### Test Patterns (Mocking)
  GOOD: "Constructor mocking in Vitest requires function() syntax — arrow functions
        cannot be used as constructors. Example from MCPClientManager.test.ts:
        ```ts
        vi.mock('../Client', () => ({
          Client: vi.fn(function() { this.connect = vi.fn(); })
        }))
        ```"
  BAD: "Tests use vi.mock for mocking dependencies."
  WHY: "Agents will copy the mock pattern exactly. If the example uses arrow functions
        where function() is required, tests will fail at runtime with 'not a constructor'."

  ### Gotchas
  GOOD: "1. vi.mock hoisting prevents reading real source files in the same test module —
           use `vi.importActual('fs')` to bypass when you need to read source for
           assertion (e.g., verifying a source file contains expected imports).
        2. ts-morph Project must use `skipAddingFilesFromTsConfig: true` — without this,
           it scans the entire repo via tsconfig, causing 30+ second test timeouts."
  BAD: "Be careful with mocking."
  WHY: "Gotchas are the highest-value section. Each one represents a bug that was already
        debugged. Without specific avoidance instructions, agents will hit the same bug."
</quality_signals>
