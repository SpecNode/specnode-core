---
name: sn:process-map
cli: sn process map
version: 1.0.0
description: Guided process mapping with best practice suggestions
scope: PROJECT
argument-hint: "<name> [--yolo] [--codebase <path>] [--description <desc>]"
argument-instructions: |
  <name> is the process map slug (lowercase, hyphens, 2-60 chars).
  --yolo enables LLM auto-answers from codebase analysis.
  --codebase points at a codebase directory for context.
  --description provides an initial description.
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Interactive guided process mapping through 4 discovery rounds:
  1. Entry Points & Triggers
  2. Data Flow & Transformations
  3. Actors & Responsibilities
  4. Failure Modes & Observability

  Produces a ProcessMap YAML artifact with actors, triggers, nodes,
  data flows, decision points, and best practice suggestions.

  YOLO mode auto-extracts from codebase via AST analysis.
</intent>

## <capability>
  ROLE: PROCESS_MAPPER
  SUITABILITY: BEST_BALANCED
</capability>

## <rules>
  - MUST validate process map name before proceeding
  - MUST check for existing map with same name
  - In YOLO mode: auto-detect framework, extract patterns, build map
  - In interactive mode: walk through 4 discovery rounds
  - MUST run BestPracticeEngine after map creation
  - MUST persist map to .specnode/process-maps/{name}.yaml
  - Advisory SQLite recording (do not fail if DB unavailable)
</rules>
