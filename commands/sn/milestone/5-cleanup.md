---
name: sn:milestone-cleanup
cli: sn milestone cleanup
version: 1.0.0
description: Archive phase directories from completed milestones
scope: PROJECT
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Remove clutter from the .planning/ directory by archiving completed phase
  artifacts. Keep the project workspace clean for active work without
  losing historical data.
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
  FLAGS: []
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found." — exit.

  2. Scan for cleanup candidates:
     ```bash
     # Verified phases (completed full lifecycle)
     for dir in .planning/phases/*/; do
       has_verification=$(ls "$dir"*-VERIFICATION.md 2>/dev/null | head -1)
       if [ -n "$has_verification" ]; then
         echo "ARCHIVABLE: $(basename $dir)"
       fi
     done
     ```

  3. Check for other cleanup targets:
     - Resolved debug sessions: `.planning/debug/*` with status "resolved"
     - Completed quick tasks: `.planning/quick/*` with status "completed"
     - Stale handoff files: `.continue-here.md` older than 7 days

  4. If no cleanup candidates found:
     - "Nothing to clean up. Project workspace is tidy." — exit.

  5. Display cleanup plan to user:
     ```
     ## Cleanup Plan

     ### Phase Directories (verified → archive)
     {list of archivable phase dirs with file counts}

     ### Debug Sessions (resolved → archive)
     {list of resolved debug files}

     ### Quick Tasks (completed → archive)
     {list of completed quick task files}

     ### Stale Files
     {stale handoff or temp files}

     Total items: {count}
     Proceed with cleanup?
     ```

  6. Ask user: "Archive all, select items, or cancel?"
     a. "Archive all" — process everything
     b. "Select" — let user pick which categories to clean
     c. "Cancel" — exit

  7. Archive selected items:
     ```bash
     mkdir -p .planning/archive/cleanup-{date}

     # Move verified phases
     for each archivable phase:
       mv ".planning/phases/{dir}" ".planning/archive/cleanup-{date}/"

     # Move resolved debug sessions
     mv .planning/debug/*-resolved.md ".planning/archive/cleanup-{date}/debug/" 2>/dev/null

     # Move completed quick tasks
     mv .planning/quick/*-completed.md ".planning/archive/cleanup-{date}/quick/" 2>/dev/null

     # Remove stale files
     rm -f .continue-here.md  # only if stale
     ```

  8. Commit:
     ```
     git add .planning/
     git commit -m "chore: cleanup — archive {count} completed items"
     ```

  9. Display result:
     ```
     ## Cleanup Complete

     Archived: {count} items to .planning/archive/cleanup-{date}/
     Space reclaimed from active directories.

     Active phases remaining: {remaining_count}
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Completed artifacts archived, active workspace clean"
  ARTIFACTS: [
    ".planning/archive/cleanup-{date}/ (created)"
  ]
  NEXT_PHASE_EXPECTATION: "Active working directories contain only in-progress items"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "No verified phases remain in .planning/phases/ (all archived)",
    "Archive directory contains all moved items",
    "No data was deleted (only moved to archive)",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.02"
  COST_MODEL: "CHEAPEST"
</budget>
