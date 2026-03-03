---
name: sn:process-list
cli: sn process list
version: 1.0.0
description: List all process workflows
scope: PROJECT
argument-hint: "[--json]"
argument-instructions: |
  --json outputs the list as JSON array instead of a table.
allowed-tools:
  - Read
  - Bash
  - Glob
  - Grep
---

## <intent>
  List all process workflows with their status, step counts, and creation dates.
  Supports both human-readable table format and machine-readable JSON output.
</intent>

## <capability>
  ROLE: STATUS_REPORTER
  SUITABILITY: UTILITY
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
    { flag: "--json", description: "Output as JSON array" }
  ]
</context>

## <logic>
  1. Parse $ARGUMENTS for --json flag.

  2. List all manifests via ManifestBuilder.listManifests().

  3. If no manifests found:
     - JSON mode: output empty array `[]`.
     - Table mode: "No process workflows found."

  4. Read each manifest and collect metadata.

  5. If --json:
     - Output JSON array with name, status, steps, completed, created_at.

  6. If table mode:
     - Render cli-table3 with columns: Name, Status, Steps, Completed, Created.

  7. Display to console.
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.80
  VALIDATION: [
    "All manifests listed with correct metadata",
    "JSON output is valid JSON",
    "Empty state produces appropriate message"
  ]
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "UTILITY"
</budget>
