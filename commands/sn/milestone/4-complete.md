---
name: sn:milestone-complete
cli: sn milestone complete
version: 1.0.0
description: Archive completed milestone and prepare for next
scope: MILESTONE
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Close out the current milestone with a clean archive so the project state
  is tidy for the next cycle. Everything from this milestone is preserved
  but moved out of the active working area.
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

  2. Read `.planning/STATE.md` for current milestone number and name.

  3. Check if audit was performed:
     ```bash
     test -f .planning/AUDIT.md && echo "exists" || echo "missing"
     ```
     If missing:
     - Warn: "No audit found. Recommend running `/sn:milestone-audit` first."
     - Ask: "Complete without audit?" (Yes / Run audit first)
     - If "Run audit first": exit.

  4. Check for incomplete phases:
     ```bash
     for dir in .planning/phases/*/; do
       has_plan=$(ls "$dir"*-PLAN.md 2>/dev/null | head -1)
       has_verification=$(ls "$dir"*-VERIFICATION.md 2>/dev/null | head -1)
       if [ -n "$has_plan" ] && [ -z "$has_verification" ]; then
         echo "INCOMPLETE: $(basename $dir)"
       fi
     done
     ```
     If incomplete phases exist:
     - Warn: "{count} phases are incomplete."
     - Ask: "Archive incomplete phases too?" (Yes / Cancel)

  5. Create archive directory:
     ```bash
     mkdir -p ".planning/archive/milestone-{N}"
     ```

  6. Write milestone retrospective:
     ```markdown
     # Milestone {N} Retrospective: {name}
     > Completed: {ISO timestamp}

     ## Phases
     | # | Phase | Status |
     |---|-------|--------|
     {list all phases with final status}

     ## Audit Summary
     {from AUDIT.md if exists, or "No audit performed"}

     ## Key Metrics
     - Total phases: {count}
     - Completed: {verified_count}
     - Incomplete: {incomplete_count}
     - Duration: {start_date} to {end_date}
     ```
     Save to `.planning/archive/milestone-{N}/RETROSPECTIVE.md`.

  7. Move milestone files to archive:
     ```bash
     mv .planning/phases/* ".planning/archive/milestone-{N}/" 2>/dev/null
     mv .planning/ROADMAP.md ".planning/archive/milestone-{N}/"
     mv .planning/REQUIREMENTS.md ".planning/archive/milestone-{N}/"
     mv .planning/AUDIT.md ".planning/archive/milestone-{N}/" 2>/dev/null
     mv .planning/research/* ".planning/archive/milestone-{N}/research/" 2>/dev/null
     ```

  8. Recreate empty working directories:
     ```bash
     mkdir -p .planning/phases
     mkdir -p .planning/research
     ```

  9. Update STATE.md:
     - Increment milestone number
     - Set active phase to none
     - Set status to "milestone completed, awaiting new milestone"
     - Add entry to milestone history section

  10. Commit:
      ```
      git add .planning/
      git commit -m "milestone({N}): complete — {name}"
      ```

  11. Display summary:
      ```
      ## Milestone {N} Completed: {name}

      Archived to: .planning/archive/milestone-{N}/
      Phases archived: {count}

      → Run `/sn:milestone-new` to start the next cycle.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Milestone archived, working directories reset for next cycle"
  ARTIFACTS: [
    ".planning/archive/milestone-{N}/RETROSPECTIVE.md",
    ".planning/STATE.md (updated)"
  ]
  NEXT_PHASE_EXPECTATION: "sn:milestone:new creates fresh requirements and roadmap"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "Archive directory exists with milestone files",
    "RETROSPECTIVE.md written with phase summary",
    "Working .planning/phases/ directory is empty",
    "STATE.md reflects milestone completion",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.03"
  COST_MODEL: "CHEAPEST"
</budget>
