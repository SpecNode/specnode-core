---
name: sn:roadmap-add
cli: sn roadmap add
version: 1.0.0
description: Add phase to end of current milestone roadmap
scope: MILESTONE
argument-hint: "<description> [--complexity S|M|L] [--depends <N>]"
argument-instructions: |
  Everything before flags is the phase description.
  --complexity sets estimated complexity (default: M).
  --depends sets dependency on another phase number.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Add new work to the roadmap without disrupting existing phase numbering.
  The user describes what needs to be built and it goes to the end of the queue
  with proper metadata.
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
  <!-- Fully frozen. No workflow delegation needed. -->
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--complexity", description: "Phase complexity estimate: S, M, or L (default: M)" },
    { flag: "--depends", description: "Phase number this phase depends on" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS:
     - Extract description (everything before flags).
     - Extract `--complexity` value (default: M).
     - Extract `--depends` value (default: none).
     - If no description provided, ask user: "Describe the phase to add."

  2. Verify project exists:
     ```bash
     test -f .planning/ROADMAP.md && echo "exists" || echo "missing"
     ```
     If missing: "No roadmap found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/ROADMAP.md` to determine:
     - Current highest phase number.
     - Total phase count.

  4. Compute new phase number: `highest_phase_number + 1`.

  5. Validate `--depends` if provided:
     - Verify referenced phase exists in ROADMAP.md.
     - If not found: "Dependency phase {N} not in roadmap." — exit.

  6. Generate slug from description (lowercase, hyphens, max 40 chars).

  7. Append new row to ROADMAP.md phase table:
     ```
     | {new_N} | {description} | {complexity} | pending | {depends or —} |
     ```

  8. Create phase directory:
     ```bash
     mkdir -p ".planning/phases/{new_N}-{slug}"
     ```

  9. Stage and commit:
     ```
     git add .planning/ROADMAP.md .planning/phases/{new_N}-{slug}/
     git commit -m "roadmap: add phase {new_N} — {slug}"
     ```

  10. Display confirmation:
      ```
      ## Phase Added

      Phase {new_N}: {description}
      Complexity: {complexity}
      Dependencies: {depends or "none"}

      → Run `/sn:phase-plan {new_N}` when ready to plan.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "New phase added to end of ROADMAP.md"
  ARTIFACTS: [
    ".planning/ROADMAP.md (modified)",
    ".planning/phases/{new_N}-{slug}/ (created)"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:plan can plan the new phase"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "New phase appears in ROADMAP.md with correct number",
    "Phase directory exists",
    "No duplicate phase numbers in ROADMAP.md",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.02"
  COST_MODEL: "CHEAPEST"
</budget>
