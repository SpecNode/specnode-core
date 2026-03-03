---
name: sn:brainstorm-list
cli: sn brainstorm list
version: 1.0.0
description: "List all brainstorm sessions with status, phase, and activity"
scope: PROJECT
argument-hint: ""
allowed-tools:
  - Read
  - Bash
  - Glob
---

## <intent>
  Display all brainstorm sessions in a table with name, status, phase,
  note count, and last activity.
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
  1. Check if brainstorms directory exists:
     ```bash
     test -d .specnode/brainstorms && echo "exists" || echo "missing"
     ```
     If missing: "No brainstorm sessions found. Run `/sn:brainstorm-new <name>` to create one." -- exit.

  2. List all session directories:
     ```bash
     ls -d .specnode/brainstorms/*/ 2>/dev/null
     ```
     If empty: "No brainstorm sessions found." -- exit.

  3. For each session directory, read SESSION.yaml and extract: name, status, phase, note_count, last_activity.

  4. Display as markdown table:
     ```
     | Name | Status | Phase | Notes | Last Activity |
     |------|--------|-------|-------|---------------|
     | feature-idea | active | explore | 12 | 2026-03-03 14:30 |
     | competitor-analysis | paused | research | 8 | 2026-03-02 10:15 |
     ```

  5. Display total count: "{N} brainstorm session(s)."
</logic>

## <contract_out>
  PRODUCED_STATE: "Brainstorm session list displayed"
  ARTIFACTS: []
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Table displays all sessions with correct data from SESSION.yaml"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.05"
  COST_MODEL: "BALANCED"
</budget>
