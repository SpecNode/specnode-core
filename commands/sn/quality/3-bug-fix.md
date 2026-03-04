---
name: sn:bug-fix
cli: sn bug-fix
version: 1.0.0
description: Automated end-to-end bug fix pipeline
scope: PROJECT
argument-hint: "<bug-id> [--yolo] [--dry-run]"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
---

## <intent>
  Automate the complete bug fix lifecycle from triage through verified resolution.
  Given a bug ID, the command reads the bug file, dispatches the bug-fix workflow
  to triage (determine if cause is known or unknown), investigate (if needed),
  apply a fix, verify it, and resolve the bug. This replaces ad-hoc manual fixing
  with a structured pipeline that includes a revision loop for fix-introduced-bugs.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: FASTEST (orchestration), BEST_REASONING (via delegated agents)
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
    "@specnode/workflows/bug-fix.md"
  ]
  TEMPLATES: [
    "@specnode/templates/bug.md"
  ]
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--yolo", description: "Autonomous mode — no user confirmations, triager auto-routes, verifier auto-accepts WARNs" },
    { flag: "--dry-run", description: "Display pipeline plan without executing — shows which variant would be selected" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Validation

  1. Parse $ARGUMENTS to extract bug ID and flags.
     Bug ID format: `BH-NNN` (where NNN is 3+ digits). Validate with pattern `/^BH-\d{3,}$/`.
     If no bug ID provided: "Usage: `/sn:bug-fix <bug-id> [--yolo] [--dry-run]`" — exit.
     Parse `--yolo` flag if present (boolean).
     Parse `--dry-run` flag if present (boolean).

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Find bug file:
     ```bash
     test -f ".planning/bugs/open/${id}.md" && echo "found" || echo "missing"
     ```
     If missing: "Bug {id} not found in open bugs. Use `sn bug list` to see open bugs." — exit.

  4. Read bug file and display summary:
     ```
     ## Bug: {id} — {title}

     Severity: {severity} | Priority: {priority} | Category: {category}
     Source: Phase {source_phase} | Criterion: {source_criterion}
     Status: {status}
     Affects: {affects list, or "none listed"}
     ```

  5. If `--dry-run`:
     Read Root Cause Analysis section. Predict variant:
     - If Root Cause Analysis has specific file + function + issue + fix direction → "Predicted variant: KNOWN_CAUSE (direct fix)"
     - If Root Cause Analysis is empty/vague → "Predicted variant: UNKNOWN_CAUSE (investigation first)"
     Display pipeline plan:
     ```
     ## Dry Run: Bug Fix Pipeline for {id}

     | Step | Agent | Action | Estimated |
     |------|-------|--------|-----------|
     | 1 | sn-bug-triager | Triage & route | ~30s |
     | 2 | sn-debugger | Investigation | ~2min (UNKNOWN only) |
     | 3 | sn-executor | Apply fix | ~1-3min |
     | 4 | sn-verifier | Verify fix | ~1min |
     | 5 | — | Resolve & move | ~10s |

     Predicted variant: {KNOWN_CAUSE | UNKNOWN_CAUSE}
     Estimated total: {2-4min for KNOWN | 4-6min for UNKNOWN}

     Run without --dry-run to execute.
     ```
     — exit.

  ### Workflow Delegation

  6. DELEGATE: @specnode/workflows/bug-fix.md
     <!-- Workflow handles the full pipeline:
          Phase A: Pre-flight validation
          Phase B: Triage (sn-bug-triager classifies)
          Phase C: Investigation (sn-debugger, UNKNOWN_CAUSE only)
          Phase D: Fix execution (sn-executor applies fix)
          Phase E: Verification & revision loop (sn-verifier, max 2 cycles)
          Phase F: Resolution (update bug file, move to resolved/)

          Returns: BUG_FIXED | FIX_FAILED | INVESTIGATION_COMPLETE -->

  ### Frozen Steps — Post-Workflow

  7. If `BUG_FIXED(bug_id, commit_sha)`:
     ```
     ## Bug Fixed: {id} — {title}

     Variant: {KNOWN_CAUSE | UNKNOWN_CAUSE}
     Fix commit: {commit_sha}
     Status: Resolved
     Location: .planning/bugs/resolved/{id}.md

     Bug has been fixed, verified, and resolved.
     ```

     Stage and commit any remaining file changes:
     ```bash
     git add -f .planning/bugs/
     git commit -m "resolve(bug-{id}): {title} — verified and resolved"
     ```

  8. If `FIX_FAILED(bug_id, stage, reason)`:
     ```
     ## Bug Fix Failed: {id} — {title}

     Failed at: {stage}
     Reason: {reason}

     Bug remains open at .planning/bugs/open/{id}.md.
     Timeline updated with failure details.

     Retry: `sn bug-fix {id}`
     Manual: Review the bug file and add more context, then retry.
     ```

  9. If `INVESTIGATION_COMPLETE(bug_id, analysis_path)`:
     ```
     ## Investigation Complete: {id} — {title}

     Root cause could not be determined automatically.
     Debugger analysis saved to: {analysis_path}

     Next steps:
     1. Review the analysis: Read {analysis_path}
     2. If root cause is identified, add it to the bug file's Root Cause Analysis section
     3. Retry: `sn bug-fix {id}` (will now route as KNOWN_CAUSE)
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Bug {id} resolved via automated pipeline, or failure documented with retry instructions"
  ARTIFACTS: [
    ".planning/bugs/resolved/{id}.md (on success — moved from open/)",
    ".planning/debug/{debug_id}-ANALYSIS.md (if investigation was needed)"
  ]
  NEXT_PHASE_EXPECTATION: "Bug is resolved. Run `sn bug list --resolved` to see resolved bugs. Run `sn bug stats` for quality metrics."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "Bug file exists before pipeline starts",
    "Pipeline delegates to bug-fix.md workflow",
    "Success path: bug resolved and moved to resolved/",
    "Failure path: bug remains open with Timeline entry explaining failure",
    "Investigation path: analysis saved, user directed to review and retry",
    "No unhandled error states — every workflow return is mapped to a user-facing message",
    "Git commits do not include attribution trailers"
  ]
  ALTERNATIVES: []
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER with retry instruction"
</gate>

## <budget>
  ESTIMATED_COST: "$1.50 (KNOWN_CAUSE) / $2.50 (UNKNOWN_CAUSE)"
  COST_MODEL: "BEST_REASONING (triager + debugger + verifier) + FASTEST (orchestration)"
</budget>
