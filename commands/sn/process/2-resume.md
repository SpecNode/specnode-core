---
name: sn:process-resume
cli: sn process resume
version: 1.0.0
description: Resume or execute a process workflow
scope: PROJECT
argument-hint: "<name> [--force] [--skip-step <ids...>]"
argument-instructions: |
  <name> is the process slug to resume or execute.
  --force restarts execution from the beginning.
  --skip-step lists step IDs to skip during execution.
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Execute a previously created process workflow by invoking MCP tools
  step-by-step. Supports resume from interruption point, force restart,
  and selective step skipping. Handles SIGINT gracefully.
</intent>

## <capability>
  ROLE: WORKFLOW_EXECUTOR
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
  REFERENCES: [
    "@specnode/references/mcp-integration.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--force", description: "Force restart execution from beginning" },
    { flag: "--skip-step", description: "Step IDs to skip (space-separated)" }
  ]
</context>

## <logic>
  1. Parse $ARGUMENTS to extract process name and flags.
     If no name: "Usage: `/sn:process-resume <name>`" — exit.

  2. Read manifest via ManifestBuilder.readManifest(name).
     If not found: "Error: Process '{name}' not found." — exit.

  3. If --force: reset all steps to pending, clear timestamps/output/errors.

  4. Connect MCP servers via ConfigManager + MCPClientManager.

  5. Create ProcessExecutor with ManifestBuilder, ToolCaller (wrapping MCPClientManager),
     and ProgressReporter (console output with chalk formatting).

  6. Execute: ProcessExecutor.execute(manifest, skipStepIds).
     Steps run sequentially with dependency checking.
     SIGINT sets shutdown flag, marks current step as interrupted.

  7. Display final status via ProcessSheetRenderer.renderStatus(manifest).

  8. Update SQLite process_workflows record (advisory).

  9. Disconnect MCP servers in finally block.
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.80
  VALIDATION: [
    "Manifest read successfully from disk",
    "MCP servers connected for tool execution",
    "All non-skipped steps executed or interrupted cleanly",
    "Manifest updated with final status on disk"
  ]
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.05"
  COST_MODEL: "UTILITY"
</budget>
