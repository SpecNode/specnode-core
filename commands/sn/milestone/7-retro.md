---
name: sn:milestone-retro
cli: sn milestone retro
version: 1.0.0
description: Run milestone retrospective analysis — lessons learned, process improvements, and metrics
scope: MILESTONE
argument-hint: "[milestone-version]"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
---

## <intent>
  Produce a structured retrospective for a completed or in-progress milestone. Captures
  what went well, what went poorly, process improvements, technical debt, and key metrics
  across all shipped phases. The retrospective feeds lessons into `.planning/memory/`
  topic files so future milestones benefit from accumulated process knowledge.
</intent>

## <capability>
  ROLE: STRATEGIC_PLANNER
  SUITABILITY: BEST_REASONING
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/retrospective.md"
  ]
  TEMPLATES: [
    "@specnode/templates/retrospective.md"
  ]
  REFERENCES: []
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
  ### Frozen Steps — Validation

  1. Parse $ARGUMENTS to extract optional milestone version.
     If no version provided: use current milestone from STATE.md.
     Valid format: `vX.Y` (e.g., `v2.6`).

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/STATE.md` for current milestone version and progress.

  4. Read `.planning/ROADMAP.md` and verify milestone version exists.
     If not found: "Milestone {version} not in roadmap." — exit.

  5. Extract SHIPPED phases for the target milestone from ROADMAP.md Progress table.
     Count shipped phases.

  6. If shipped_count == 0:
     "Milestone {version} has no SHIPPED phases. Run phases first before retrospective." — exit.

  ### Workflow Delegation

  7. DELEGATE: @specnode/workflows/retrospective.md
     <!-- Workflow handles:
          - Collecting SUMMARY.md + VERIFICATION.md paths for shipped phases
          - Spawning sn-retrospective-analyst with file paths
          - Returning structured retrospective content

          Returns: RETROSPECTIVE_COMPLETE | RETROSPECTIVE_FAILED | BLOCKED -->

  ### Frozen Steps — Post-Delegation

  8. If RETROSPECTIVE_COMPLETE:
     Write retrospective artifact to `.planning/RETROSPECTIVE-v{version}.md`:
     ```markdown
     # Retrospective: Milestone {version}

     > Milestone: {version}
     > Date: {ISO date}
     > Status: COMPLETE
     > Produced by: sn:milestone-retro
     > Phases analyzed: {shipped_count}

     ## Milestone Summary
     {from analyst output}

     ## What Went Well
     {from analyst output — 3-5 items with evidence}

     ## What Went Poorly
     {from analyst output — 3-5 items with root cause and impact}

     ## Process Improvements
     {from analyst output — traceable to What Went Poorly}

     ## Technical Debt Incurred
     {from analyst output — severity-tagged with effort estimates}

     ## Key Metrics
     {from analyst output — numeric data}
     ```

  9. Update memory files (append-only):
     a. `.planning/memory/milestones.md` — Append milestone summary entry:
        ```markdown
        ### v{version} — {milestone_name}
        - Phases: {shipped_count}/{total_count}
        - Plans: {total_plans}
        - Period: {start_date} to {end_date}
        - Verdict: {one-line summary}
        ```
     b. `.planning/memory/conventions.md` — Append process improvements as new conventions (only if improvements have actionable process changes).

  10. Commit retrospective artifact:
      ```
      git add -f .planning/RETROSPECTIVE-v{version}.md .planning/memory/milestones.md .planning/memory/conventions.md
      git commit -m "retro(milestone-{version}): retrospective analysis — {shipped_count} phases analyzed"
      ```

  11. Display completion summary:
      ```
      ## Retrospective Complete: Milestone {version}

      Phases analyzed: {shipped_count}/{total_count}
      What Went Well: {count} items
      What Went Poorly: {count} items
      Process Improvements: {count} items
      Technical Debt: {count} items

      Retrospective saved to .planning/RETROSPECTIVE-v{version}.md
      Memory files updated: milestones.md, conventions.md

      → Review the retrospective before starting the next milestone.
      → Run `/sn:milestone-new` to start the next milestone.
      ```

  12. If RETROSPECTIVE_FAILED or BLOCKED:
      Display error:
      ```
      ## Retrospective Failed: Milestone {version}

      Reason: {reason from workflow}
      Suggestion: {fix suggestion}

      Retry: `/sn:milestone-retro {version}`
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Milestone {version} retrospective complete — lessons captured in memory"
  ARTIFACTS: [
    ".planning/RETROSPECTIVE-v{version}.md",
    ".planning/memory/milestones.md (updated)",
    ".planning/memory/conventions.md (updated)"
  ]
  NEXT_PHASE_EXPECTATION: "Review retrospective, then run /sn:milestone-new for next milestone"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "RETROSPECTIVE-v{version}.md exists with all 6 template sections",
    "No section contains placeholder text (TBD, TODO)",
    "What Went Well has at least 3 items with evidence",
    "What Went Poorly has at least 3 items with root cause",
    "Process Improvements trace to What Went Poorly items",
    "Memory files updated (milestones.md entry added)"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.50"
  COST_MODEL: "BEST_REASONING"
</budget>
