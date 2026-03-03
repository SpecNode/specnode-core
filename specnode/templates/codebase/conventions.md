---
name: codebase-conventions
version: 1.0.0
description: "Code style conventions — naming, patterns, error handling, and formatting standards"
type: codebase
output-path: ".planning/codebase/conventions.md"
produced-by:
  - agent: "sn-mapper-worker"
    when: "During map-codebase workflow, conventions variant"
consumed-by:
  - agent: "sn-executor"
    reads: "Naming patterns, error handling style — to produce code that matches existing style"
  - agent: "sn-planner"
    reads: "Patterns in use — to specify consistent approaches in task steps"
---

## <purpose>
  Documents the code style patterns that the codebase actually uses — not what
  a style guide says, but what the existing code does. Without this, agents
  produce code that's technically correct but stylistically foreign — different
  naming conventions, different error handling patterns, different class structures.
  The conventions map ensures generated code looks like it was written by the
  same developer who wrote the rest.
</purpose>

## <scaffold>
  # Codebase Conventions

  > Scanned: {YYYY-MM-DD}
  > Status: COMPLETE
  > Mapper: sn-mapper-worker (conventions)

  ## Naming Conventions
  <!-- How things are named in the codebase.
       Format per category:
       - **Files:** {pattern} — Example: {real example from codebase}
       - **Classes:** {pattern} — Example: {real example}
       - **Functions:** {pattern} — Example: {real example}
       - **Constants:** {pattern} — Example: {real example}
       - **Interfaces/Types:** {pattern} — Example: {real example}
       - **Test files:** {pattern} — Example: {real example}

       Base every pattern on observed usage, not assumptions. -->

  ## Error Handling
  <!-- How the codebase handles errors.
       Include:
       - Custom error classes (names, locations, inheritance)
       - try/catch patterns (what gets caught where)
       - Error propagation (throw vs return vs log-and-continue)
       - User-facing error formatting

       Format: description with code snippet examples from actual codebase. -->

  ## Class Patterns
  <!-- How classes are structured.
       Include:
       - Singleton pattern (if used — how: getInstance(), constructor, etc.)
       - Dependency injection (constructor params vs method params)
       - Method visibility (public/private conventions)
       - Static vs instance methods

       Format: description with examples from actual codebase. -->

  ## Async Patterns
  <!-- How async operations are handled.
       Include:
       - async/await vs Promises vs callbacks
       - Concurrent execution (Promise.all, sequential loops)
       - Timeout patterns
       - Cancellation patterns

       Format: description with code snippet examples. -->

  ## Import/Export Patterns
  <!-- How modules export and import.
       Include:
       - Named vs default exports (which is preferred)
       - Re-export patterns (barrel files)
       - Import ordering convention (stdlib, external, internal)
       - Type-only imports (import type { ... })

       Format: description with examples. -->

  ## Comment Style
  <!-- When and how comments are used.
       Include:
       - JSDoc: used or not, for what (all exports? only complex ones?)
       - Inline comments: style (// vs /* */)
       - TODO/FIXME conventions
       - File-level documentation

       Format: description with examples. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/codebase/conventions.md`
  - [ ] All 6 section headers are present (Naming Conventions through Comment Style)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Naming Conventions covers at least: files, classes, functions, test files
  - [ ] Error Handling includes at least one code snippet from the actual codebase
  - [ ] Every convention is backed by a real example from the codebase (not hypothetical)
</completeness>

## <quality_signals>
  ### Naming Conventions
  GOOD: "- **Files:** PascalCase for classes (PlanEngine.ts), camelCase for utilities (toposort.ts)
          Example: src/core/planner/PlanEngine.ts, src/core/planner/toposort.ts
        - **Test files:** {name}.test.ts co-located with source
          Example: src/core/planner/PlanEngine.test.ts"
  BAD: "Files use standard naming conventions."
  WHY: "The executor writes filenames. Wrong naming conventions trigger lint failures
        or make files unfindable by import resolution."

  ### Error Handling
  GOOD: "Custom error classes in src/core/: UnderspecifiedContextError (extends Error),
        thrown by ContextParser when required sections are missing. Pattern: throw new
        SpecificError(message) — never throw new Error(). Caught at command level
        (cli/commands/) with user-friendly formatting."
  BAD: "Errors are handled using try-catch blocks."
  WHY: "Agents need to know whether to throw Error, a custom class, or return null.
        The wrong pattern breaks error boundary contracts."
</quality_signals>
