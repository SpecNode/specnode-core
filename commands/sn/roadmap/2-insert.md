---
name: sn:roadmap-insert
cli: sn roadmap insert
version: 1.0.0
description: Insert urgent work as decimal phase between existing phases
scope: MILESTONE
argument-hint: "<after-phase-N> <description> [--complexity S|M|L]"
argument-instructions: |
  First argument is the phase number to insert after (e.g., 5 inserts 5.1).
  Remaining text before flags is the phase description.
  --complexity sets estimated complexity (default: M).
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Insert urgent or corrective work between existing phases without renumbering
  the entire roadmap. Decimal phases (5.1, 5.2) preserve existing references
  while making the insertion point clear.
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
  REFERENCES: [
    "@specnode/references/decimal-phase-calculation.md"
  ]
  <!-- Fully frozen. Reference doc explains decimal numbering rules. -->
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--complexity", description: "Phase complexity estimate: S, M, or L (default: M)" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS:
     - First token: phase number to insert after (must be numeric, integer or decimal).
     - Remaining text before flags: phase description.
     - Extract `--complexity` value (default: M).
     - If missing phase number or description: "Usage: `/sn:roadmap-insert <after-N> <description>`" — exit.

  2. Verify project exists:
     ```bash
     test -f .planning/ROADMAP.md && echo "exists" || echo "missing"
     ```
     If missing: "No roadmap found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/ROADMAP.md` and verify the anchor phase exists.
     If not found: "Phase {N} not in roadmap." — exit.

  4. Calculate decimal phase number:
     - Find all existing decimal phases after {N} (e.g., 5.1, 5.2).
     - New number = {N}.{highest_decimal + 1}.
     - If no existing decimals: new number = {N}.1.
     - Example: inserting after phase 5 with existing 5.1 → creates 5.2.

  5. Generate slug from description (lowercase, hyphens, max 40 chars).

  6. Insert new row into ROADMAP.md:
     - Find the row for phase {N} (or last decimal of {N}).
     - Insert the new row immediately after it:
       ```
       | {N.X} | {description} | {complexity} | pending | {N} |
       ```
     - Dependency automatically set to the anchor phase.

  7. Create phase directory:
     ```bash
     mkdir -p ".planning/phases/{N.X}-{slug}"
     ```

  8. Stage and commit:
     ```
     git add .planning/ROADMAP.md .planning/phases/{N.X}-{slug}/
     git commit -m "roadmap: insert phase {N.X} — {slug}"
     ```

  9. Display confirmation:
     ```
     ## Phase Inserted

     Phase {N.X}: {description}
     Inserted after: Phase {N}
     Complexity: {complexity}
     Dependencies: Phase {N}

     → Run `/sn:phase-plan {N.X}` when ready to plan.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Decimal phase inserted into ROADMAP.md after anchor phase"
  ARTIFACTS: [
    ".planning/ROADMAP.md (modified)",
    ".planning/phases/{N.X}-{slug}/ (created)"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:plan can plan the inserted phase using decimal number"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "New decimal phase appears in ROADMAP.md in correct position",
    "Phase directory exists with correct decimal naming",
    "No duplicate phase numbers in ROADMAP.md",
    "Existing phase numbers and references are unchanged",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.02"
  COST_MODEL: "CHEAPEST"
</budget>
