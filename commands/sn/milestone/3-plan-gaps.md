---
name: sn:milestone-plan-gaps
cli: sn milestone plan-gaps
version: 1.0.0
description: Create phases to close gaps identified by milestone audit
scope: MILESTONE
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Turn audit gaps into actionable phases. Each gap marked "close" in the audit
  becomes a phase in the roadmap, sized and sequenced so the user can systematically
  close all gaps before completing the milestone.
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
  CONSTRAINTS: [
    "@.specnode/project/constraints.json"
  ]
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/plan-milestone-gaps.md"
  ]
  TEMPLATES: []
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

  1. Verify audit exists:
     ```bash
     test -f .planning/AUDIT.md && echo "exists" || echo "missing"
     ```
     If missing: "No audit found. Run `/sn:milestone-audit` first." — exit.

  2. Read `.planning/AUDIT.md` and extract gaps marked as "close":
     - Parse the Gaps table for rows where Decision = "close".
     - Collect: gap description, severity, estimated effort.

  3. If no gaps to close:
     - "No gaps marked for closure. Run `/sn:milestone-complete` to finish."
     - Exit.

  ### Workflow Delegation

  4. DELEGATE: @specnode/workflows/plan-milestone-gaps.md
     <!-- Workflow handles the heavy lifting:

          Phase A — Gap Analysis:
            - Classify gaps by severity (CRITICAL / HIGH / MEDIUM)
            - Group related gaps into logical units
            - Filter out gaps already covered by existing roadmap phases

          Phase B — Phase Creation:
            - Assign phase numbers (next available integer or decimal insertion)
            - Create phase directories
            - Spawn sn-planner per gap group to produce PLAN.md
            - Validate plans are scoped to gap closure only (no feature creep)

          Phase C — Roadmap Update:
            - Update ROADMAP.md with new gap-closure phases
            - Update STATE.md with new phase entries
            - Present to user for approval (approve all / review individually / cancel)

          Returns: PHASES_CREATED(count, phase_numbers) |
                   NO_GAPS | FAILED(reason) -->

  ### Frozen Steps — Post-Delegation

  5. If `FAILED`:
     - Display failure reason.
     - Exit.

  6. If `NO_GAPS`:
     - "All gaps already covered by existing phases. Run `/sn:milestone-complete` to finish."
     - Exit.

  7. If `PHASES_CREATED`:
     - Commit:
       ```
       git add .planning/ROADMAP.md .planning/STATE.md .planning/phases/
       git commit -m "roadmap: add {count} gap closure phases from audit"
       ```

     - Display summary:
       ```
       ## Gap Closure Phases Added

       Added {count} phases to roadmap (phases {phase_numbers}).

       -> Run `/sn:phase-plan {first_N}` to start planning the first gap closure.
       ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Gap closure phases added to ROADMAP.md from audit findings"
  ARTIFACTS: [
    ".planning/ROADMAP.md (modified)"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:plan plans each gap closure phase individually"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "All user-approved gaps have corresponding phases in ROADMAP.md",
    "Phase directories created for each gap closure phase",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.10"
  COST_MODEL: "BEST_REASONING"
</budget>
