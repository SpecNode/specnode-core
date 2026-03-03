---
name: sn:bug-hunt
cli: sn bug-hunt
version: 1.0.0
description: Scan VERIFICATION.md files for untracked bugs
scope: MILESTONE
argument-hint: "[--milestone <name>] [--phase <N>] [--rescan] [--report] [--severity <level>]"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Scan VERIFICATION.md files across a milestone's phases to discover untracked
  quality issues. Extract FAIL, WARN, MISMATCH, MISSING, and deferred findings,
  reconcile against existing bugs, and create new bug files for untracked issues.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: DETERMINISTIC_CODE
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
  TEMPLATES: ["specnode/templates/bug.md"]
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [--milestone, --phase, --rescan, --report, --severity]
</context>

## <logic>
  1. Determine project root and current milestone from STATE.md.
  2. Initialize StateManager for bug deduplication.
  3. Find all phase directories for the target milestone.
  4. For each phase, find VERIFICATION.md files and parse for findings.
  5. Reconcile findings against existing bugs to prevent duplicates.
  6. Create bug files in `.planning/bugs/open/` for new findings.
  7. Display results table with new/existing/resolved/skipped counts.
  8. In --report mode, show findings without creating files.
</logic>

## <contract_out>
  PRODUCED_STATE: "New bug files created in .planning/bugs/open/"
  ARTIFACTS: [".planning/bugs/open/BH-{NNN}-{slug}.md"]
  NEXT_PHASE_EXPECTATION: "sn bug list/show/resolve for CRUD operations"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "VERIFICATION.md files are parsed without crashes",
    "Existing bugs are not duplicated",
    "New bug files follow the template structure",
    "Results table displays correct counts"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>
