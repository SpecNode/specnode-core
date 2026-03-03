---
name: sn:roadmap-reorder
cli: sn roadmap reorder
version: 1.0.0
description: Reorder phases in the roadmap without losing phase metadata
scope: MILESTONE
argument-hint: "<phase-number> --to <new-position>"
argument-instructions: |
  First argument is the phase number to move.
  --to specifies the new position in the roadmap.
  Example: `/sn:roadmap-reorder 8 --to 6` moves phase 8 to position 6.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Move a phase to a different position in the roadmap without the destructive
  remove-then-add cycle. Preserves all phase metadata (research, plans, context)
  and renumbers surrounding phases to maintain a contiguous sequence.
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
    { flag: "--to", description: "Target position number for the phase" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS:
     - Extract source phase number.
     - Extract `--to` target position.
     - If missing either: "Usage: `/sn:roadmap-reorder <phase> --to <position>`" — exit.

  2. Verify roadmap exists:
     ```bash
     test -f .planning/ROADMAP.md && echo "exists" || echo "missing"
     ```
     If missing: "No roadmap found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/ROADMAP.md` and validate:
     - Source phase exists in the roadmap.
     - Target position is within valid range (1 to total phases).
     - Source ≠ target (nothing to do).

  4. Check source phase is not completed:
     ```bash
     ls .planning/phases/{source}-*/{source}-SUMMARY.md 2>/dev/null
     ```
     If SUMMARY exists: "Phase {source} has been executed. Cannot reorder completed phases." — exit.

  5. Check dependency constraints:
     - If moving the phase earlier: verify none of its dependencies have a higher number than target.
     - If moving the phase later: verify no phase between old and new position depends on it.
     - If constraints violated: show the conflict and ask user to confirm or cancel.

  6. Confirm with user:
     ```
     Move Phase {source} ({name}) from position {source} to position {target}?
     Phases {affected range} will be renumbered.
     ```

  7. Execute the reorder:
     a. Remove the source phase row from ROADMAP.md.
     b. Insert it at the target position.
     c. Renumber all affected phases (between old and new position).
     d. Update all dependency references to use new phase numbers.

  8. Rename phase directories to match new numbers:
     ```bash
     # Use a temp directory to avoid collisions during rename
     mkdir -p .planning/phases/.reorder-tmp
     # Move source to temp
     mv ".planning/phases/{source}-{slug}" ".planning/phases/.reorder-tmp/{target}-{slug}"
     # Shift affected phases
     for each affected phase:
       mv ".planning/phases/{old}-{slug}" ".planning/phases/{new}-{slug}"
       # Rename internal files
       for f in .planning/phases/{new}-{slug}/{old}-*.md; do
         mv "$f" "$(echo $f | sed "s/{old}-/{new}-/")"
       done
     done
     # Move source from temp to final
     mv ".planning/phases/.reorder-tmp/{target}-{slug}" ".planning/phases/{target}-{slug}"
     rmdir .planning/phases/.reorder-tmp
     # Rename source internal files
     for f in .planning/phases/{target}-{slug}/{source}-*.md; do
       mv "$f" "$(echo $f | sed "s/{source}-/{target}-/")"
     done
     ```

  9. Update dependency references in all affected PLAN.md files.

  10. Stage and commit:
      ```
      git add .planning/
      git commit -m "roadmap: reorder phase {source} → position {target}"
      ```

  11. Display summary:
      ```
      ## Phase Reordered

      Moved: Phase {source} ({name}) → position {target}
      Phases renumbered: {count}

      Updated roadmap:
      {abbreviated roadmap showing new ordering}
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase moved to new position, surrounding phases renumbered"
  ARTIFACTS: [
    ".planning/ROADMAP.md (modified)",
    ".planning/phases/ (directories renamed)"
  ]
  NEXT_PHASE_EXPECTATION: "All phase references use updated numbers. sn:roadmap:view shows correct ordering."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "Source phase now has target number in ROADMAP.md",
    "All phases have contiguous numbering",
    "No dangling dependency references",
    "Phase directories match ROADMAP.md numbering",
    "All phase internal files match their directory number",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.03"
  COST_MODEL: "CHEAPEST"
</budget>
