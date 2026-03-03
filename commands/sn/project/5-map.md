---
name: sn:project-map
cli: sn project map
version: 1.0.0
description: Analyze codebase with parallel agents and produce structured documents
scope: PROJECT
argument-hint: "[--focus tech|arch|quality|all]"
argument-instructions: |
  --focus narrows analysis to a specific area. Default: all.
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
---

## <intent>
  Build a comprehensive, structured understanding of the codebase so that
  planning and execution agents have accurate context. Produces reusable
  reference documents that prevent agents from making wrong assumptions
  about the codebase.
</intent>

## <capability>
  ROLE: DEEP_RESEARCHER
  SUITABILITY: BEST_REASONING
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/map-codebase.md"
  ]
  TEMPLATES: [
    "@specnode/templates/codebase/stack.md",
    "@specnode/templates/codebase/architecture.md",
    "@specnode/templates/codebase/conventions.md",
    "@specnode/templates/codebase/testing.md",
    "@specnode/templates/codebase/concerns.md"
  ]
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--focus", description: "Focus area: tech, arch, quality, or all (default: all)" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Setup

  1. Parse $ARGUMENTS:
     - Extract `--focus` value (default: all).
     - Valid values: tech, arch, quality, all.

  2. Create output directory:
     ```bash
     mkdir -p .planning/codebase
     ```

  3. Check for existing mapping:
     ```bash
     ls .planning/codebase/*.md 2>/dev/null | head -10
     ```
     If existing docs found:
     - Display: "Existing codebase mapping found ({count} documents)."
     - Note: "Will overwrite with fresh analysis."

  ### Workflow Delegation

  4. DELEGATE: @specnode/workflows/map-codebase.md
     <!-- Workflow spawns parallel mapper agents based on --focus:

          If focus=all, spawn 4 agents in parallel:
            a. TECH mapper — stack, dependencies, versions, build system
            b. ARCH mapper — file structure, patterns, module boundaries
            c. QUALITY mapper — test coverage, code quality, tech debt
            d. CONCERNS mapper — security issues, performance bottlenecks, anti-patterns

          If focus=tech: spawn only TECH mapper
          If focus=arch: spawn only ARCH mapper
          If focus=quality: spawn only QUALITY mapper

          Each mapper agent:
            - Explores codebase using Glob, Grep, Read
            - Writes its document to .planning/codebase/
            - Returns: COMPLETE with document path

          After all mappers complete:
            - Verify all documents written
            - Generate STRUCTURE.md (file tree overview)

          Returns: MAPPING_COMPLETE with document list -->

  ### Frozen Steps — Post-Mapping

  5. Verify output documents exist:
     ```bash
     ls .planning/codebase/*.md
     ```
     Expected documents (when focus=all):
     - `.planning/codebase/STACK.md` — tech stack analysis
     - `.planning/codebase/ARCHITECTURE.md` — architecture patterns
     - `.planning/codebase/CONVENTIONS.md` — code conventions and style
     - `.planning/codebase/TESTING.md` — test infrastructure
     - `.planning/codebase/CONCERNS.md` — quality and security concerns
     - `.planning/codebase/STRUCTURE.md` — file tree overview

  6. Commit:
     ```
     git add .planning/codebase/
     git commit -m "map: codebase analysis ({focus})"
     ```

  7. Display summary:
     ```
     ## Codebase Mapping Complete

     Focus: {focus}
     Documents produced: {count}

     Files:
     {list of documents with brief one-line summaries}

     These documents are now available as context for planning and execution agents.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Codebase analyzed with structured reference documents"
  ARTIFACTS: [
    ".planning/codebase/STACK.md",
    ".planning/codebase/ARCHITECTURE.md",
    ".planning/codebase/CONVENTIONS.md",
    ".planning/codebase/TESTING.md",
    ".planning/codebase/CONCERNS.md",
    ".planning/codebase/STRUCTURE.md"
  ]
  NEXT_PHASE_EXPECTATION: "Planning agents reference codebase docs for accurate context"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "At least one codebase document was produced",
    "Documents are non-empty with structured content",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.80"
  COST_MODEL: "BEST_REASONING"
</budget>
