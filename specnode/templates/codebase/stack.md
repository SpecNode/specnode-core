---
name: codebase-stack
version: 1.0.0
description: "Technology stack analysis — languages, frameworks, dependencies, and build tools"
type: codebase
output-path: ".planning/codebase/stack.md"
produced-by:
  - agent: "sn-mapper-worker"
    when: "During map-codebase workflow, stack variant"
consumed-by:
  - agent: "sn-phase-researcher"
    reads: "Dependency versions, language features — to scope approach options"
  - agent: "sn-planner"
    reads: "Available libraries, build pipeline — to write feasible task steps"
  - agent: "sn-executor"
    reads: "Build commands, module format — to produce compatible code"
---

## <purpose>
  Captures the concrete technology choices in the codebase — what languages,
  what versions, what libraries, what build tools. Without this, agents guess
  at module formats (CJS vs ESM), import wrong library APIs, or introduce
  dependencies that conflict with existing ones. The stack map turns "figure
  out the tech" from a per-phase cost into a one-time scan.
</purpose>

## <scaffold>
  # Codebase Stack Analysis

  > Scanned: {YYYY-MM-DD}
  > Status: COMPLETE
  > Mapper: sn-mapper-worker (stack)

  ## Language & Runtime
  <!-- Primary language(s) and runtime.
       Format:
       - Language: {name} {version}
       - Runtime: {name} {version}
       - Module system: {ESM|CJS|dual}
       - Strict mode: {yes|no} (tsconfig strict, eslint rules, etc.)
       Include evidence: tsconfig.json settings, package.json type field. -->

  ## Dependencies
  <!-- Key production dependencies.
       Format: table | Package | Version | Purpose | Usage Scope |
       Usage Scope: core | cli | optional
       Only include packages actually imported in source files —
       not every devDependency.
       Minimum: 10 entries for non-trivial projects. -->

  ## Dev Dependencies
  <!-- Build and test tooling.
       Format: table | Package | Version | Purpose |
       Include: bundler, test framework, linter, formatter, type checker.
       Note any custom configurations (e.g., "vitest with globals: true"). -->

  ## Build Pipeline
  <!-- How code goes from source to runnable.
       Format: numbered steps.
       Include: compile command, output directory, entry points.
       Example: "1. `tsc` compiles src/ to dist/ (tsconfig.json)
                 2. Entry point: dist/cli/index.js (package.json bin.spn)" -->

  ## Module Resolution
  <!-- How imports resolve.
       Include: path aliases (tsconfig paths), extension conventions (.js for ESM),
       barrel files (index.ts re-exports), package.json exports map.
       This prevents agents from writing imports that don't resolve. -->

  ## Environment
  <!-- Required environment setup.
       Include: .env variables (names only, not values), required system tools,
       platform constraints (e.g., "win32-x64 N-API binaries for LanceDB").
       Format: bulleted list. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/codebase/stack.md`
  - [ ] All 6 section headers are present (Language & Runtime through Environment)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Language & Runtime includes specific version numbers
  - [ ] Dependencies table has at least 10 entries with version and purpose
  - [ ] Build Pipeline includes actual compile commands and output paths
  - [ ] Module Resolution specifies import extension convention
</completeness>

## <quality_signals>
  ### Dependencies
  GOOD: "| better-sqlite3 | 11.8.1 | SQLite database driver with WAL mode | core |
        | @ai-sdk/anthropic | 1.2.3 | Claude LLM provider for AI SDK | core |
        | @modelcontextprotocol/sdk | 1.12.1 | MCP client for external tools | core |"
  BAD: "The project uses various npm packages for database and AI functionality."
  WHY: "The planner needs exact package names and versions to write correct imports
        and avoid version-specific API differences."

  ### Module Resolution
  GOOD: "Imports use .js extension for ESM NodeNext resolution (e.g., `import { foo } from './bar.js'`).
        No path aliases configured. Barrel files at src/core/index.ts re-export all core modules."
  BAD: "Standard Node.js imports are used."
  WHY: "Wrong import extensions cause runtime failures. Agents must know whether to
        write './bar', './bar.js', or './bar/index.js' — there is no safe default."
</quality_signals>
