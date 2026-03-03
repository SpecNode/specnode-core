---
name: sn:brainstorm-resume
cli: sn brainstorm resume
version: 1.0.0
description: "Resume a paused or closed brainstorm session with full context restoration"
scope: PROJECT
argument-hint: "<name>"
argument-instructions: |
  First argument is the session name.
  Example: /sn:brainstorm-resume feature-idea
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Reopen a paused or closed brainstorm session, transitioning its status back
  to active and displaying current state for context restoration.
</intent>

## <capability>
  ROLE: IDEATION_FACILITATOR
  SUITABILITY: BALANCED
</capability>

## <execution_context>
  REFERENCES: ["@specnode/references/brainstorm-workspace-spec.md"]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
</context>

## <logic>
  1. Parse $ARGUMENTS for session name. If empty: "Usage: `/sn:brainstorm-resume <name>`" -- exit.

  2. Verify session exists at `.specnode/brainstorms/{name}/`. If missing: "Session '{name}' not found. Run `/sn:brainstorm-list` to see available sessions." -- exit.

  3. Read SESSION.yaml. If status is already "active": "Session '{name}' is already active." -- display current state and continue.

  4. Update SESSION.yaml: set status to "active", update last_activity timestamp, append "brainstorm-resume" to tools_used.

  5. Update PROGRESS.md with resume activity entry.

  6. Read PROBLEM.md and display it for context.

  7. Display session summary: status, phase, note count, decision count, last activity.

  8. Suggest next steps based on current phase (e.g., if phase is "explore", suggest brainstorm-explore).
</logic>

## <contract_out>
  PRODUCED_STATE: "Session '{name}' resumed with status active"
  ARTIFACTS: []
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "SESSION.yaml status updated to active",
    "PROGRESS.md updated with resume entry"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.05"
  COST_MODEL: "BALANCED"
</budget>
