---
name: sn:util-manual
cli: sn util manual
version: 2.0.0
description: Generate and check code-coupled documentation with Mermaid diagrams
scope: PROJECT
argument-hint: "generate [--output <path>] [--fresh] [--preview] [--no-llm] | check | hook"
argument-instructions: |
  Subcommands:
    generate — Generate MANUAL.md from codebase analysis (AST + LLM + dependency graph)
    check    — Detect documentation drift from code changes (exit 0 = fresh, 1 = stale)
    hook     — Install post-commit Git hook for automatic doc regeneration

  Generate flags:
    --output <path>  Custom output file path (default: MANUAL.md in project root)
    --fresh          Skip all caches, full regeneration
    --preview        Show outline only, no file writes or LLM calls
    --no-llm         Generate structure only, skip LLM descriptions
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
---

## <intent>
  Generate code-coupled documentation from AST analysis, dependency graphs, and LLM descriptions.
  Produces a single MANUAL.md with per-module sections, Mermaid diagrams, and symbol tables.
  Detects documentation drift via hash-based comparison. Supports incremental regeneration.
</intent>

## <capability>
  ROLE: UTILITY
  SUITABILITY: TIER_1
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
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--output", description: "Output file path (default: MANUAL.md)" },
    { flag: "--fresh", description: "Skip cache, full regeneration" },
    { flag: "--preview", description: "Show outline only, no writes or LLM calls" },
    { flag: "--no-llm", description: "Generate structure only, skip LLM descriptions" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS to determine subcommand: generate, check, or hook.

  2. For `generate`:
     - Initialize StateManager from `.specnode/state.db`
     - Initialize MapperEngine and sync codebase
     - Initialize LLMRouter (or null if --no-llm)
     - Create ManualGenerator and call generate() with options
     - Output: MANUAL.md with embedded Mermaid diagrams

  3. For `check`:
     - Initialize StateManager and MapperEngine
     - Sync and get entries
     - Run DriftDetector.detect() against stored doc_hashes
     - Report per-module drift with category
     - Exit 0 (fresh) or 1 (stale)

  4. For `hook`:
     - Write post-commit hook to .git/hooks/post-commit
     - Hook runs `sn util manual generate --no-llm` in background on commit
     - Lock file prevents concurrent execution

  5. Display results summary.
</logic>

## <contract_out>
  PRODUCED_STATE: "Documentation generated or drift report produced"
  ARTIFACTS: [
    "MANUAL.md (generate)",
    ".git/hooks/post-commit (hook)"
  ]
  NEXT_PHASE_EXPECTATION: "Documentation stays coupled to code via post-commit hook and drift checks"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "MANUAL.md file exists and contains module sections with HTML comment markers",
    "Mermaid code blocks render valid graph TB and sequenceDiagram syntax",
    "sn util manual check returns exit code 0 after fresh generation",
    "All documented modules match codebase entries"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.10"
  COST_MODEL: "TIER_1"
</budget>
