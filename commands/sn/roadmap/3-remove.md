---
name: sn:roadmap-remove
cli: sn roadmap remove
version: 1.0.0
description: Remove future phase from roadmap and renumber subsequent phases
scope: MILESTONE
argument-hint: "<phase-number> [--keep-files]"
argument-instructions: |
  First argument is the phase number to remove.
  --keep-files preserves the phase directory instead of deleting it.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Cleanly remove a phase that is no longer needed, renumber subsequent phases
  to maintain a contiguous sequence, and update all references. Only future
  (unexecuted) phases can be removed — completed work is protected.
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
    { flag: "--keep-files", description: "Preserve the phase directory instead of deleting it" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS:
     - Extract phase number.
     - Detect `--keep-files` flag.
     - If no phase number: "Usage: `/sn:roadmap-remove <number>`" — exit.

  2. Verify project exists:
     ```bash
     test -f .planning/ROADMAP.md && echo "exists" || echo "missing"
     ```
     If missing: "No roadmap found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/ROADMAP.md` and verify phase exists.
     If not found: "Phase {N} not in roadmap." — exit.

  4. Check phase status:
     ```bash
     ls .planning/phases/{N}-*/{N}-SUMMARY.md 2>/dev/null
     ```
     If SUMMARY.md exists (phase was executed):
     - "Phase {N} has been executed. Cannot remove completed phases." — exit.

  5. Check if other phases depend on this one:
     - Scan ROADMAP.md for phases that list {N} in their dependencies column.
     - If dependents found:
       - List them: "These phases depend on phase {N}: {list}"
       - Ask user: "Remove dependencies and continue, or cancel?"
         a. "Continue" — remove dependency references from dependent phases
         b. "Cancel" — exit

  6. Confirm removal with user:
     - "Remove Phase {N}: {description}?"
     - If phase directory has files: show file count.
     - Ask: "Confirm removal?" (Yes / Cancel)

  7. Remove phase from ROADMAP.md:
     - Delete the row for phase {N}.

  8. Renumber subsequent phases:
     - For each phase with number > {N} (integer phases only):
       - Decrement phase number by 1 in ROADMAP.md.
       - Update dependency references that pointed to this phase.
     - Decimal phases (X.Y where X > N): adjust X by -1.
     - Decimal phases of the removed phase (N.1, N.2): also remove.

  9. Rename phase directories to match new numbers:
     ```bash
     # For each renumbered phase:
     mv ".planning/phases/{old_N}-{slug}" ".planning/phases/{new_N}-{slug}"
     # Rename files inside:
     for f in .planning/phases/{new_N}-{slug}/{old_N}-*.md; do
       mv "$f" "$(echo $f | sed "s/{old_N}-/{new_N}-/")"
     done
     ```

  10. Handle removed phase directory:
      - If `--keep-files`: move to `.planning/archive/{N}-{slug}/`
      - Else: `rm -rf ".planning/phases/{N}-{slug}"`

  11. Update dependency references in any renumbered phases' PLAN.md files
      (search and replace old phase numbers with new ones).

  12. Stage and commit:
      ```
      git add .planning/
      git commit -m "roadmap: remove phase {N} — {slug}, renumber subsequent"
      ```

  13. Display summary:
      ```
      ## Phase Removed

      Removed: Phase {N} — {description}
      Phases renumbered: {count}
      {if --keep-files: "Files preserved in .planning/archive/{N}-{slug}/"}

      Updated roadmap:
      {abbreviated roadmap showing renumbered phases}
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase removed from roadmap, subsequent phases renumbered"
  ARTIFACTS: [
    ".planning/ROADMAP.md (modified)"
  ]
  NEXT_PHASE_EXPECTATION: "All phase references use updated numbers. sn:project:progress shows correct state."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "Removed phase no longer appears in ROADMAP.md",
    "Subsequent phases have contiguous numbering",
    "No dangling dependency references",
    "Phase directories match ROADMAP.md numbering",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.03"
  COST_MODEL: "CHEAPEST"
</budget>
