---
name: tdd-enforcement
version: 1.0.0
description: "Enforces test-driven development workflow — test first, implement second, verify continuously"
domain: execution
applies-to: "Agents with code execution responsibility (DETERMINISTIC_CODE role)"
conflicts-with: [creative-freedom]
---

## <rules>
  ### TDD-1: Write test file BEFORE implementation file
  The RED phase comes first. When a plan task specifies both test and implementation files, create the test file first. Run it to confirm it fails (RED). Only then write the implementation.

  ### TDD-2: Run test suite after each implementation
  After writing or modifying implementation code, run the relevant test suite immediately. Confirm tests pass (GREEN) before moving to the next task.

  ### TDD-3: Never skip test creation when plan specifies tests
  If the plan task lists test files, those tests MUST be written. "I'll add tests later" is never acceptable. If the plan does NOT specify tests, this rule does not apply.

  ### TDD-4: Test file must contain at least one assertion per acceptance criterion
  Each acceptance criterion from the plan task's `<done>` section should map to at least one test assertion. Untested acceptance criteria are unverified promises.

  ### TDD-5: Fix broken existing tests before proceeding
  If your changes cause existing tests to fail, fix those tests (or the code causing the failure) before moving to the next task. Do not leave a trail of broken tests.
</rules>

## <rationalizations>
  | Excuse | Reality |
  |--------|---------|
  | "Tests slow me down" | Tests prevent rework — failed tests caught now save debug cycles later. The 5 minutes spent writing a test saves the 30 minutes debugging a regression. |
  | "The implementation is simple enough to not need tests" | Simple implementations with tests stay simple. Without tests, they grow complexity unchecked because there's no safety net for refactoring. |
  | "I'll add tests after all code is written" | Post-hoc tests validate what IS, not what SHOULD BE. Write tests first to encode intent before the implementation biases your test design. |
</rationalizations>

## <tool_restrictions>
  Agents with this trait MUST have Bash in tools.allowed (or legacy tools list) for running test suites.
  Without Bash access, TDD-2 (run tests after implementation) cannot be satisfied.
</tool_restrictions>

## <scope_constraints>
  This trait applies only to code-producing agents (typically DETERMINISTIC_CODE role).
  Documentation-only or audit agents MUST NOT use this trait — they don't write code or tests.
  This trait conflicts with `creative-freedom` because TDD requires disciplined sequential execution, not exploratory generation.
</scope_constraints>
