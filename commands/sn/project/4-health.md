---
name: sn:project-health
cli: sn project health
version: 1.0.0
description: Diagnose .planning/ directory integrity and optionally repair
scope: PROJECT
argument-hint: "[--fix]"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - AskUserQuestion
---

## <intent>
  Detect corruption, drift, or missing files in the .planning/ directory before
  they cause command failures. Give the user a clear health report and, if they
  opt in, fix what can be fixed automatically.
</intent>

## <capability>
  ROLE: AUDITOR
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
  WORKFLOWS: [
    "@specnode/workflows/health.md"
  ]
  TEMPLATES: []
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--fix", description: "Automatically repair issues that can be fixed without user input" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Diagnostic Checks

  1. Verify `.planning/` directory exists:
     ```bash
     test -d .planning && echo "exists" || echo "missing"
     ```
     If missing: "No .planning/ directory. Run `/sn:project-new` to initialize." — exit.

  2. Run diagnostic checks. For each check, record: PASS, WARN, or FAIL.

     **Check 1 — STATE.md exists and is parseable:**
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If exists, read and verify it contains: milestone name, phase status section.
     - PASS: file exists with expected sections
     - WARN: file exists but missing sections
     - FAIL: file missing

     **Check 2 — ROADMAP.md exists and is parseable:**
     ```bash
     test -f .planning/ROADMAP.md && echo "exists" || echo "missing"
     ```
     If exists, verify it contains at least one phase entry.
     - PASS: file exists with phases listed
     - WARN: file exists but empty or unparseable
     - FAIL: file missing

     **Check 3 — PROJECT.md exists:**
     ```bash
     test -f .planning/PROJECT.md && echo "exists" || echo "missing"
     ```
     - PASS: exists
     - FAIL: missing

     **Check 4 — Phase directory integrity:**
     ```bash
     ls -d .planning/phases/*/ 2>/dev/null
     ```
     For each phase directory, verify:
     - Directory name matches pattern `{N}-{slug}/`
     - Phase is listed in ROADMAP.md
     - If phase has PLAN.md, it's non-empty
     - PASS: all phase dirs match roadmap
     - WARN: orphaned dirs (in filesystem but not in roadmap) or missing dirs (in roadmap but not filesystem)
     - FAIL: no phases/ directory when ROADMAP.md lists phases

     **Check 5 — Config integrity:**
     ```bash
     test -f .specnode/config.json && echo "exists" || echo "missing"
     ```
     If exists, verify it's valid JSON.
     - PASS: valid JSON with expected keys
     - WARN: valid JSON but missing expected keys
     - FAIL: invalid JSON (parse error)

     **Check 6 — Stale handoff files:**
     ```bash
     test -f .continue-here.md && echo "found" || echo "none"
     ```
     - PASS: no stale handoff file
     - WARN: `.continue-here.md` exists (session was paused but never resumed)

     **Check 7 — Git status clean:**
     ```bash
     git status --porcelain 2>/dev/null | head -20
     ```
     - PASS: no uncommitted changes in .planning/
     - WARN: uncommitted changes in .planning/ files

  3. Compute health score:
     - All PASS = "Healthy"
     - Any WARN, no FAIL = "Needs Attention"
     - Any FAIL = "Unhealthy"

  4. Display health report:
     ```
     ## SN Health Report

     Status: {Healthy | Needs Attention | Unhealthy}
     Score: {pass_count}/{total_checks} checks passed

     | Check | Status | Detail |
     |-------|--------|--------|
     | STATE.md | {PASS/WARN/FAIL} | {detail} |
     | ROADMAP.md | {PASS/WARN/FAIL} | {detail} |
     | PROJECT.md | {PASS/WARN/FAIL} | {detail} |
     | Phase dirs | {PASS/WARN/FAIL} | {detail} |
     | Config | {PASS/WARN/FAIL} | {detail} |
     | Handoff | {PASS/WARN/FAIL} | {detail} |
     | Git status | {PASS/WARN/FAIL} | {detail} |
     ```

  ### Workflow Delegation

  5. If any WARN or FAIL exists AND `--fix` flag is set:
     DELEGATE: @specnode/workflows/health.md
     <!-- Workflow handles:
          - Rebuild missing STATE.md from phase directories and ROADMAP.md
          - Create missing directories referenced in ROADMAP.md
          - Fix malformed config.json with defaults
          - Offer to consume stale .continue-here.md
          - Commit repairs
          Returns: REPAIRS_MADE with list | NO_REPAIRS_POSSIBLE -->

  6. If any WARN or FAIL exists AND `--fix` flag NOT set:
     - Display: "Run `/sn:project-health --fix` to attempt automatic repairs."

  ### Frozen Steps — Post-Repair

  7. If `REPAIRS_MADE`:
     - Display what was repaired.
     - Commit:
       ```
       git add .planning/ .specnode/
       git commit -m "fix: repair .planning/ integrity issues"
       ```

  8. If `NO_REPAIRS_POSSIBLE`:
     - Display which issues require manual intervention and why.
</logic>

## <contract_out>
  PRODUCED_STATE: "Project health assessed, issues identified and optionally repaired"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "If healthy, user proceeds with normal workflow. If repaired, re-run health to verify."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "All 7 diagnostic checks were executed",
    "Health report was displayed to user",
    "If --fix was used, repairs were committed"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.05"
  COST_MODEL: "CHEAPEST"
</budget>
