---
name: sn:milestone-audit
cli: sn milestone audit
version: 1.0.0
description: Verify milestone completion against original intent
scope: MILESTONE
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
  - AskUserQuestion
---

## <intent>
  Determine whether the milestone actually delivered what was promised in the
  requirements. Not a celebration — an honest gap analysis that catches what
  was missed, what drifted, and what needs follow-up before closing out.
</intent>

## <capability>
  ROLE: AUDITOR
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
    "@specnode/workflows/audit-milestone.md"
  ]
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/verification-patterns.md"
  ]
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
  ### Frozen Steps — Gather Evidence

  1. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found." — exit.

  2. Read core files:
     - `.planning/REQUIREMENTS.md` — what was promised
     - `.planning/ROADMAP.md` — what was planned
     - `.planning/STATE.md` — current status

  3. Collect all phase summaries and verifications:
     ```bash
     for dir in .planning/phases/*/; do
       name=$(basename "$dir")
       summary=$(ls "$dir"*-SUMMARY.md 2>/dev/null | head -1)
       verification=$(ls "$dir"*-VERIFICATION.md 2>/dev/null | head -1)
       echo "$name|$summary|$verification"
     done
     ```

  4. Read each phase summary to build a list of what was actually delivered.

  ### Workflow Delegation

  5. DELEGATE: @specnode/workflows/audit-milestone.md
     <!-- Workflow handles the audit:

          Phase A — Requirement Coverage:
            - Map each must-have requirement to phase deliverables
            - Status per requirement: DELIVERED | PARTIAL | MISSING | DRIFTED
            - DRIFTED = delivered something different from what was specified

          Phase B — Quality Assessment:
            - Were verifications run for all phases?
            - Any phases with warnings or deferred items?
            - Any skipped phases?

          Phase C — Gap Analysis:
            - List all PARTIAL, MISSING, DRIFTED requirements
            - For each gap: severity (critical/major/minor), effort to close
            - Recommend: close now vs defer to next milestone

          Phase D — User Review:
            - Present findings to user
            - For each gap, ask: "Close this gap, defer, or accept?"

          Returns: AUDIT_COMPLETE with findings -->

  ### Frozen Steps — Write Report

  6. Write AUDIT.md:
     ```markdown
     # Milestone Audit: {milestone name}
     > Audited: {ISO timestamp}

     ## Summary
     - Requirements: {total}
     - Delivered: {delivered_count}
     - Partial: {partial_count}
     - Missing: {missing_count}
     - Drifted: {drifted_count}
     - Coverage: {delivered_count}/{total} ({percentage}%)

     ## Requirement Coverage
     | # | Requirement | Status | Delivered By | Notes |
     |---|------------|--------|-------------|-------|
     | 1 | {requirement} | {DELIVERED/PARTIAL/MISSING/DRIFTED} | Phase {N} | {notes} |

     ## Gaps
     | # | Gap | Severity | Effort | Decision |
     |---|-----|----------|--------|----------|
     | 1 | {gap description} | {critical/major/minor} | {S/M/L} | {close/defer/accept} |

     ## Deferred Items
     {items user chose to defer to next milestone}

     ## Quality Notes
     {phase verification summary, warnings, skipped phases}
     ```
     Save to `.planning/AUDIT.md`.

  7. Commit:
     ```
     git add .planning/AUDIT.md
     git commit -m "audit: milestone {N} — {coverage}% coverage"
     ```

  8. Display result:
     ```
     ## Milestone Audit Complete

     Coverage: {percentage}%
     Gaps found: {gap_count}
     Gaps to close: {close_count}
     Deferred: {defer_count}

     {if close_count > 0}
     → Run `/sn:milestone-plan-gaps` to create fix phases for open gaps.

     {if close_count == 0}
     → Run `/sn:milestone-complete` to archive and move on.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Milestone audited with coverage report and gap decisions"
  ARTIFACTS: [
    ".planning/AUDIT.md"
  ]
  NEXT_PHASE_EXPECTATION: "sn:milestone:plan-gaps reads AUDIT.md gaps, or sn:milestone:complete archives"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "AUDIT.md exists with all requirements mapped",
    "Every must-have requirement has a status",
    "Every gap has a user decision (close/defer/accept)",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.50"
  COST_MODEL: "BEST_REASONING"
</budget>
