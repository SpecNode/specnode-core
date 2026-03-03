---
name: sn:brainstorm-status
cli: sn brainstorm status
version: 1.0.0
description: "Show detailed status and progress of a brainstorm session"
scope: PROJECT
argument-hint: "<name>"
argument-instructions: |
  First argument is the session name.
  Example: /sn:brainstorm-status feature-idea
allowed-tools:
  - Read
  - Bash
  - Glob
  - Grep
---

## <intent>
  Display detailed session progress including counts per category, phase
  indicator, recent activity, and linked sessions.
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
  1. Parse $ARGUMENTS for session name. If empty: "Usage: `/sn:brainstorm-status <name>`" -- exit.

  2. Verify session exists. If missing: "Session '{name}' not found." -- exit.

  3. Read SESSION.yaml for metadata.

  4. Count files in each subdirectory: notes (by status via frontmatter), research, analysis, decisions, processes, visuals.

  5. Display detailed status:
     ```
     ## Brainstorm Status: {name}

     Status: {active|paused|closed}
     Phase: {frame|explore|research|analyze|synthesize|closed}
     Created: {date}
     Last Activity: {date}

     ### Counts
     | Category | Count | Details |
     |----------|-------|---------|
     | Notes | {N} | {raw}: raw, {expanded}: expanded, {decided}: decided |
     | Research | {N} | |
     | Analysis | {N} | |
     | Decisions | {N} | |
     | Processes | {N} | |
     | Visuals | {N} | |

     ### Linked Sessions
     - {session-name} (via note 02)

     ### Tools Used
     brainstorm-new, brainstorm-explore, brainstorm-research
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Detailed status displayed for session '{name}'"
  ARTIFACTS: []
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "All counts accurate",
    "Phase indicator matches SESSION.yaml"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.05"
  COST_MODEL: "BALANCED"
</budget>
