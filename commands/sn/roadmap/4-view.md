---
name: sn:roadmap-view
cli: sn roadmap view
version: 1.0.0
description: Display the current roadmap with phase status and progress
scope: MILESTONE
allowed-tools:
  - Read
  - Bash
  - Glob
---

## <intent>
  Give the user a quick, focused view of the roadmap — phase numbers, names,
  status, and dependencies — without the full project progress overhead.
  Faster and more targeted than `sn:project:progress`.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: CHEAPEST
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: []
  <!-- Fully frozen. Read-only command. -->
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: []
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Verify roadmap exists:
     ```bash
     test -f .planning/ROADMAP.md && echo "exists" || echo "missing"
     ```
     If missing: "No roadmap found. Run `/sn:project-new` first." — exit.

  2. Read `.planning/ROADMAP.md` and extract the phase table.

  3. For each phase in the roadmap, determine status by scanning phase directories:
     ```bash
     for dir in .planning/phases/*/; do
       phase=$(basename "$dir" | grep -oP '^\d+(\.\d+)?')
       has_research=$(ls "$dir"*-RESEARCH.md 2>/dev/null | head -1)
       has_plan=$(ls "$dir"*-PLAN.md 2>/dev/null | head -1)
       has_summary=$(ls "$dir"*-SUMMARY.md 2>/dev/null | head -1)
       has_verification=$(ls "$dir"*-VERIFICATION.md 2>/dev/null | head -1)
       echo "$phase: research=$has_research plan=$has_plan summary=$has_summary verify=$has_verification"
     done
     ```

  4. Determine status label for each phase:
     - No files → `NOT STARTED`
     - RESEARCH only → `RESEARCHED`
     - PLAN exists → `PLANNED`
     - SUMMARY exists → `EXECUTED`
     - VERIFICATION exists → `VERIFIED`

  5. Display the roadmap:
     ```
     ## Roadmap — {milestone name}

     | # | Phase | Status | Dependencies |
     |---|-------|--------|-------------|
     | {N} | {name} | {status} | {deps or —} |
     ...

     Progress: {completed}/{total} phases ({percent}%)
     Next action: {suggest next command based on first incomplete phase}
     ```

  6. If $ARGUMENTS contains a phase number, show detail for that phase:
     ```
     ## Phase {N}: {name}
     Status: {status}
     Dependencies: {list or none}
     Files: {count of files in phase directory}
     Requirements: {list from ROADMAP.md}
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "User has current roadmap status displayed"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "User knows which phase to work on next"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "ROADMAP.md was read successfully",
    "Phase statuses reflect actual directory contents",
    "Output displays a complete phase table"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
