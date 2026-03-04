---
name: sn:bug-hunt
cli: sn bug-hunt
version: 2.0.0
description: Scan VERIFICATION.md files for untracked bugs
scope: MILESTONE
argument-hint: "[--milestone <name>] [--phase <N>] [--report]"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Scan VERIFICATION.md files across a milestone's phases to discover untracked
  quality issues. Extract FAIL, WARN, MISMATCH, MISSING, and deferred findings,
  reconcile against existing bugs, and create new bug files for untracked issues.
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
  TEMPLATES: ["specnode/templates/bug.md"]
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [--milestone, --phase, --report]
</context>

## <logic>
  ### Frozen Steps

  1. **Read STATE.md** for current milestone and project root.

  2. **Determine target milestone:**
     - If `--milestone <name>` provided, use that.
     - Otherwise use the current milestone from STATE.md frontmatter.
     - If milestone is "none" or empty, ask user which milestone to scan.

  3. **Locate phase directories:**
     - Check `.planning/archive/milestone-{name}/` for archived phases.
     - Check `.planning/phases/` for active phases.
     - If `--phase <N>` provided, filter to only that phase directory.
     - Each phase dir matches pattern `{N}-{slug}/` (e.g., `43-behavioral-baseline/`).

  4. **Find VERIFICATION.md files in each phase dir:**
     - Primary: `{N}-VERIFICATION.md`
     - Also check: `{N}-STRUCTURAL-VERIFICATION.md`
     - Fallback: any `*VERIFICATION*.md`

  5. **For each VERIFICATION.md, scan for findings using these 7 patterns:**

     **(a) Verdict pattern** — lines matching `**Verdict:** FAIL` or `**Verdict:** WARN`:
     - Severity: FAIL → major, WARN → minor
     - Title: `"{VERDICT}: {nearest ## or ### header}"`
     - Description: 200 chars of surrounding context

     **(b) Criteria pattern** — numbered lines with `— **FAIL**` or `— **WARN**`:
     - Pattern: `^\d+\.\s+.*?—\s+\*\*(FAIL|WARN)\*\*`
     - Severity: FAIL → major, WARN → minor

     **(c) BOM mismatch** — table rows containing `| MISMATCH |` or `| MISSING |`:
     - Severity: always major
     - Category: from context (integration, test-gap, etc.)

     **(d) Deferred items** — bullet items under `## Deferred` or `## Deferred Items`:
     - Severity: minor
     - Each `- ` or `* ` item becomes a finding

     **(e) Gaps table** — rows under `## Gaps` section (skip "No gaps identified"):
     - Parse table rows for REQ-ID and severity column
     - Map: critical/major/minor/cosmetic from cell text

     **(f) User Decisions** — items under `## User Decisions`:
     - Skip entries with "fixed during verification" or "false positive"
     - Severity: deferred → minor, accepted → cosmetic

     **(g) Structural markers** — in structural verification format only:
     - Detect: content contains "## Structural Verification" or "Three-Level Artifact"
     - Scan for standalone `FAIL:`, `WARN:`, `WARNING:`, `MISSING:`, `INCOMPLETE:`
     - Skip if already captured by patterns (a)-(f)

     **IMPORTANT:** Strip code blocks (``` ... ```) before scanning to avoid false positives.

  6. **Reconcile findings against existing bugs:**
     - Read `.planning/bugs/open/` — skip findings where source_phase + source_criterion already tracked
     - Read `.planning/bugs/resolved/` — skip findings already resolved
     - Count: existing (already open), resolved (already fixed), new (untracked)

  7. **If `--report` flag: display findings table WITHOUT creating files:**
     ```
     ## Bug Hunt Report: {milestone}

     | Phase | Finding | Severity | Category | Status |
     |-------|---------|----------|----------|--------|
     | 43    | FAIL: ... | major  | test-gap | NEW    |
     | 45    | WARN: ... | minor  | integration | EXISTING |
     ```
     Then exit.

  8. **Create bug files for NEW findings only:**
     - Directory: `.planning/bugs/open/`
     - Filename: `BH-{NNN}-{slug}.md` (NNN = next sequential number)
     - Use bug template from `specnode/templates/bug.md`
     - Auto-classify category from context keywords:
       - regression, performance, test/coverage, integration/seam,
         spec/ambiguous, edge/boundary, estimate/budget, tool/config
     - Severity→Priority map: critical→critical, major→high, minor→medium, cosmetic→low

  9. **Display results summary:**
     ```
     ## Bug Hunt Complete: {milestone}

     | Phase | Slug | New | Existing | Resolved | Skipped |
     |-------|------|-----|----------|----------|---------|
     | 43    | behavioral-baseline | 0 | 0 | 0 | 0 |

     **Totals:** {new_total} new bugs created, {existing_total} already tracked, {resolved_total} resolved

     New bugs written to: .planning/bugs/open/
     → Run `sn bug list` to view all tracked bugs.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "New bug files created in .planning/bugs/open/"
  ARTIFACTS: [".planning/bugs/open/BH-{NNN}-{slug}.md"]
  NEXT_PHASE_EXPECTATION: "sn bug list/show/resolve for CRUD operations"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "VERIFICATION.md files are parsed without crashes",
    "Existing bugs are not duplicated",
    "New bug files follow the template structure",
    "Results table displays correct counts"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.05"
  COST_MODEL: "CHEAPEST"
</budget>
