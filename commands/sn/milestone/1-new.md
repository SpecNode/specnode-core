---
name: sn:milestone-new
cli: sn milestone new
version: 1.1.0
description: Start new milestone cycle with context gathering and requirements
scope: PROJECT
argument-hint: "[milestone name] [--yolo]"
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
  Begin a new milestone cycle with fresh requirements and roadmap. Carry forward
  project context and lessons from previous milestones while giving the user a
  clean slate for the next batch of work.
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
    "@specnode/workflows/new-milestone.md"
  ]
  TEMPLATES: [
    "@specnode/templates/requirements.md",
    "@specnode/templates/roadmap.md",
    "@specnode/templates/milestone.md"
  ]
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--yolo", description: "Skip all prompts — auto-generate requirements, auto-approve roadmap" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Validation

  1. Verify project exists:
     ```bash
     test -f .planning/PROJECT.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  2. Read `.planning/STATE.md` for current milestone number.

  2a. Parse $ARGUMENTS for --yolo flag.
      If --yolo is set, enter YOLO mode for all subsequent steps.

  3. Check if current milestone has incomplete phases:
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
     - Warn user: "Current milestone has {count} incomplete phases."
     - If --yolo: auto-proceed with new milestone (skip AskUserQuestion).
       Log: "[AUTO | confidence: HIGH] Proceeding despite {count} incomplete phases — YOLO mode auto-continues. Rationale: incomplete phases belong to current milestone scope; new milestone starts fresh."
     - Else ask: "Start new milestone anyway, or complete current first?"
       a. "Start new" — proceed
       b. "Complete current" — suggest `/sn:project-progress`, exit

  4. Compute new milestone number: current + 1.

  5. If $ARGUMENTS provided, use as milestone name.
     If --yolo and no $ARGUMENTS milestone name:
       Infer milestone name from STATE.md version progression:
       - Read current milestone version from STATE.md (e.g., "v2.3")
       - Increment minor version (e.g., "v2.4")
       - Set milestone name to "{version} Continuation"
       - Log: "[AUTO | confidence: MEDIUM] Milestone name inferred as '{version} Continuation' from version progression."
     Otherwise ask user: "What's the focus for Milestone {N}?"

  ### YOLO Carry-Forward & Auto-Requirements (--yolo only)

  Y1. If --yolo, extract carried-forward items:
      a. Read `.planning/STATE.md` "Deferred from" section — extract each bullet as an item.
         If "Deferred from" section heading not found: WARN "No 'Deferred from' section in STATE.md" and continue with empty set for this source.
      b. Compute previous milestone version from STATE.md (e.g., v2.3 -> v2.2).
      c. Check `.planning/archive/milestone-{prev}/RETROSPECTIVE.md` exists.
         If exists: search for "## Deferred Items" section heading. If heading found: extract items from bullet list. If heading NOT found: WARN "No 'Deferred Items' section in RETROSPECTIVE.md" and continue with empty set for this source.
      d. Check `.planning/archive/milestone-{prev}/AUDIT.md` exists.
         If exists: search for a markdown table with columns including "Gap" or "Gaps". If table found: extract items from table rows (skip header and separator rows). If table NOT found: WARN "No Gaps table in AUDIT.md" and continue with empty set for this source.
      e. Deduplicate across all 3 sources by matching requirement ID prefix (e.g., MODE-02)
         or substring for non-ID items (e.g., "RoadmapParser test failures").
      f. For each unique item, assign disposition:
         - Items deferred once: INCLUDE (create CF-{NN} requirement). Confidence: HIGH.
         - Items deferred 2+ times: flag for potential DROP with rationale. Confidence: MEDIUM.
         - Items resolved by milestone archival: DROP with rationale. An item is "resolved" if (a) its requirement ID appears in a VERIFICATION.md with status PASS in the archive, OR (b) the item text contains "cosmetic" or "traceability" and the archive STATE.md marks the milestone as COMPLETE.
      g. Log each disposition: "[AUTO | confidence: {level}] {item} -> {INCLUDE/DEFER/DROP}: {source_file} | {times_seen}/{total_sources} | {disposition_reason}"

  Y2. If --yolo, auto-generate requirements:
      a. For each INCLUDE carry-forward item, create a requirement with CF-{NN} prefix:
         - Description: from the deferred item text
         - Acceptance Criteria: exactly 2 criteria per item: (1) a functional criterion matching the item's original description, (2) a regression criterion "No regressions in existing test suite after implementation." If the item description is fewer than 10 words, use the item description verbatim as criterion 1.
         - Phase: "Unassigned" (roadmapper will assign)
         - Status: Pending
      b. If milestone name contains a recognizable keyword (e.g., "YOLO", "Performance", "Security", "Testing"):
         - Parse milestone name for keywords matching known domains.
         - Generate exactly min(keyword_match_count, 5) additional requirements with namespace prefix derived from the first 4 uppercase characters of the milestone name (pad with "X" if fewer than 4 chars).
         - If NO keywords match any known domain, generate 0 additional requirements.
      c. Log: "[AUTO | confidence: MEDIUM] Generated {N} requirements ({carry_count} carried forward, {new_count} new)"
      d. Validate: count of generated CF- requirements must equal count of INCLUDE items from Y1. If mismatch, WARN and list discrepancy.

  ### Workflow Delegation

  6. DELEGATE: @specnode/workflows/new-milestone.md
     <!-- In YOLO mode, workflow receives --yolo flag and:
          - Phase A: same (already automated)
          - Phase B: skipped — requirements already generated in Y2
          - Phase C: same — roadmapper generates roadmap from auto-generated requirements
          - Phase D: replaced by auto-approval (4-dimension check)
          Returns: APPROVED | APPROVED_YOLO | CANCELLED -->
     <!-- Workflow handles (interactive mode):
          - Review previous milestone outcomes (if exists):
            * Read archive or completed phase summaries
            * Identify carried-forward items (deferred, partially complete)
          - Gather requirements for new milestone:
            * What must be delivered this milestone?
            * What's out of scope?
            * Any lessons from previous milestone to apply?
          - Generate new roadmap:
            * Break requirements into phases
            * Include carried-forward items as early phases
            * User approval on roadmap
          Returns: APPROVED with requirements + roadmap | CANCELLED -->

  ### Frozen Steps — Write Artifacts

  7. If `CANCELLED`: "Milestone creation cancelled." — exit.

  7a. If YOLO mode and result is APPROVED_YOLO:
      Append auto-approval decision log as HTML comment in ROADMAP.md header:
      <!--
      YOLO Auto-Approval Decision Log
      Date: {ISO timestamp}
      Mode: YOLO (autonomous)

      Dimension 1 — Completeness: {PASS/FAIL} — {count}/{total} requirements assigned to phases
      Dimension 2 — Feasibility: {PASS/FAIL} — max requirements per phase: {max}, total phases: {count}
      Dimension 3 — Dependency Validity: {PASS/FAIL} — DependencyGraph.fromRoadmap() {succeeded/failed}
      Dimension 4 — Carried-Forward: {PASS/FAIL} — {count} items with dispositions, {unhandled} unhandled

      Overall: APPROVED
      [AUTO | confidence: HIGH] All 4 dimensions passed. Roadmap auto-approved.
      -->

  8. Write new REQUIREMENTS.md:
     ```markdown
     # Requirements — Milestone {N}: {name}
     > Generated: {ISO timestamp}

     ## Must-Have
     {numbered list}

     ## Nice-to-Have
     {numbered list}

     ## Carried Forward
     {items from previous milestone}

     ## Constraints
     {constraints}
     ```
     Save to `.planning/REQUIREMENTS.md` (overwrite).

  9. Write new ROADMAP.md:
     ```markdown
     # Roadmap — Milestone {N}: {name}
     > Generated: {ISO timestamp}
     > Phases: {count}

     | # | Phase | Complexity | Status | Dependencies |
     |---|-------|-----------|--------|--------------|
     | 1 | {description} | {S/M/L} | pending | — |
     ...
     ```
     Save to `.planning/ROADMAP.md` (overwrite).

  10. Reset phase directories:
      ```bash
      # Archive old phases if not already archived
      mkdir -p .planning/archive/milestone-{prev_N}
      mv .planning/phases/* .planning/archive/milestone-{prev_N}/ 2>/dev/null
      mkdir -p .planning/phases
      ```

  11. Update STATE.md:
      - Set milestone to {N}: {name}
      - Set active phase to none
      - Set status to "initialized"

  12. Commit:
      ```
      git add .planning/
      git commit -m "milestone({N}): start — {name}"
      ```

  13. Display summary:
      ```
      ## Milestone {N} Started: {name}

      Requirements: {must_have_count} must-have, {nice_count} nice-to-have
      Roadmap: {phase_count} phases planned
      Carried forward: {carry_count} items from previous milestone

      → Run `/sn:phase-plan 1` to start planning.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "New milestone initialized with requirements and roadmap"
  RETURNS: {
    success: "APPROVED | APPROVED_YOLO",
    failure: "FAILED(milestone, reason)",
    partial: "CANCELLED"
  }
  ARTIFACTS: [
    ".planning/REQUIREMENTS.md",
    ".planning/ROADMAP.md",
    ".planning/STATE.md (updated)"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:plan 1 can begin planning the first phase of the new milestone"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "REQUIREMENTS.md exists with milestone {N} header",
    "ROADMAP.md exists with at least 1 phase",
    "STATE.md reflects new milestone",
    "Old phase directories archived",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.80"
  COST_MODEL: "BEST_REASONING"
</budget>
