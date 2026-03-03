---
name: sn:process-status
cli: sn process status
version: 1.0.0
description: Show process workflow status
scope: PROJECT
argument-hint: "[name]"
argument-instructions: |
  Optional process name. If omitted, shows status of all processes.
allowed-tools:
  - Read
  - Bash
  - Glob
  - Grep
---

## <intent>
  Display the current execution status of one or all process workflows.
  Shows step-level progress with status icons, durations, and error details.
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
  FLAGS: []
</context>

## <logic>
  1. Parse $ARGUMENTS. If name provided, show that process. Otherwise show all.

  2. If name provided:
     - Read manifest via ManifestBuilder.readManifest(name).
     - If not found: "Error: Process '{name}' not found." — exit.
     - Render via ProcessSheetRenderer.renderStatus(manifest).

  3. If no name:
     - List all manifests via ManifestBuilder.listManifests().
     - If empty: "No process workflows found." — exit.
     - Render status for each manifest.

  4. Display formatted output to console.
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.80
  VALIDATION: [
    "Status output includes step-level details",
    "Missing processes produce clear error messages"
  ]
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "UTILITY"
</budget>
