---
name: summary
version: 1.0.0
description: "Phase execution summary — delivery manifest, results, files changed, decisions made"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-SUMMARY.md"
produced-by:
  - agent: "sn-executor"
    when: "After all plans in the phase complete execution"
consumed-by:
  - agent: "sn-verifier"
    reads: "Delivery manifest, plan results — to verify phase goal was achieved"
  - agent: "sn-phase-researcher"
    reads: "Key decisions, files changed — as context for the next phase's research"
  - agent: "sn:milestone:audit"
    reads: "Plan results, delivery manifest — to assess milestone coverage"
  - agent: "user"
    reads: "Full document — to review what was built before verification"
---

## <purpose>
  The delivery receipt for a completed phase. SUMMARY.md records what was
  actually built, what decisions were made during execution, and whether
  the delivery matches what was promised in the plan's infrastructure BOM.
  Without it, the verifier has no evidence to verify against, the next
  phase's researcher has no context, and the milestone auditor can't
  determine coverage.
</purpose>

## <scaffold>
  # Phase {N} Summary: {phase_name}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: COMPLETE
  > Executor: sn-executor

  ## <delivery_manifest>
    ### Built/Modified Components
    <!-- List every SN component created or modified during this phase.
         Format:
         - AGENTS_CREATED: ["{filename}"]
         - AGENTS_MODIFIED: ["{filename}"]
         - COMMANDS_CREATED: ["{filename}"]
         - COMMANDS_MODIFIED: ["{filename}"]
         - WORKFLOWS_CREATED: ["{filename}"]
         - REFERENCES_CREATED: ["{filename}"]
         - ARTIFACTS_CREATED: ["{filename}"]
         - SCHEMAS_UPDATED: ["{description}"]
         - SOURCE_FILES_CREATED: ["{filepath}"]
         - SOURCE_FILES_MODIFIED: ["{filepath}"]
         - TESTS_CREATED: ["{filepath}"]

         Omit categories with no entries (don't write empty arrays).
         Every item must have a filename or filepath — no vague descriptions. -->

    ### Verification Link
    <!-- How the manifest compares to the plan's infrastructure BOM.
         Format:
         - BOM_COMPLIANCE: {percent}% ({explanation})
         - UNPLANNED_ADDITIONS: ["{item} ({justification})"] or "None"
         - MISSING_FROM_BOM: ["{item} ({explanation})"] or "None"

         100% compliance = every BOM item delivered, no unplanned additions.
         <100% = either missing items or unplanned additions.
         Missing items with no explanation = automatic phase failure. -->
  </delivery_manifest>

  ## Plan Results
  <!-- Table summarizing every plan's outcome.
       Format: | Plan | Task | Status | Notes |
       Status: PASSED | FAILED_THEN_FIXED | SKIPPED
       Notes: brief explanation if not PASSED. -->

  ## Files Changed
  <!-- Complete list of files created, modified, or deleted.
       Format per file:
       - `{filepath}` — {action}: {one-line description of change}
       Action: CREATED | MODIFIED | DELETED
       Sort by action, then alphabetically. -->

  ## Key Decisions
  <!-- Decisions made during execution that affect future phases.
       Format: numbered list.
       Each: "- [{plan_id}] {decision} — {rationale}"
       Only include decisions with ongoing relevance.
       These get copied into STATE.md Accumulated Context. -->

  ## Verification Results
  <!-- Summary of automated validation that ran during execution.
       Format:
       - Lint: {PASSED|FAILED} ({warning_count} warnings, {error_count} errors)
       - TypeScript: {PASSED|FAILED}
       - Tests: {PASSED|FAILED} ({pass_count}/{total_count} tests)
       - Peer Review: {PASSED|SKIPPED} (tightness_score: {N}/10)

       If any stage failed and was fixed, note which plan fixed it. -->

  ## Open Issues
  <!-- Anything unresolved that transfers to the next phase or milestone.
       Format: numbered list with severity (critical/warning/info).
       If none, write "None — phase is self-contained." -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-SUMMARY.md`
  - [ ] All 6 section headers are present (delivery_manifest through Open Issues)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] delivery_manifest lists every file created/modified with actual filenames
  - [ ] BOM_COMPLIANCE percentage is present with explanation
  - [ ] Plan Results table has one row per plan in the phase
  - [ ] Files Changed lists every file with action (CREATED/MODIFIED/DELETED)
  - [ ] Key Decisions entries include plan ID tags for traceability
</completeness>

## <quality_signals>
  ### delivery_manifest (Verification Link)
  GOOD: "- BOM_COMPLIANCE: 100% (All 3 agents and 2 commands from BOM delivered)
        - UNPLANNED_ADDITIONS: ['sn-helper-util.ts (extracted from executor during refactoring)']
        - MISSING_FROM_BOM: None"
  BAD: "- BOM_COMPLIANCE: Done
        - Everything was delivered."
  WHY: "The verifier diffs BOM against manifest. Without structured compliance data,
        the diff is impossible and phantom deliveries go undetected."

  ### Key Decisions
  GOOD: "- [09-02] ToolAdapter sanitizes $schema, $defs, definitions keywords;
          collapses union type arrays to first non-null type
        - [09-02] MCPClientManager throws on empty filtered tool list at connect
          time (fail-fast, not silent degradation)"
  BAD: "- Made some changes to the tool adapter
        - Fixed error handling"
  WHY: "Decision entries are copied verbatim into STATE.md. Future planners read
        them. Vague entries provide zero guidance to future phases."

  ### Files Changed
  GOOD: "- `src/core/connectivity/mcp/ToolAdapter.ts` — CREATED: MCP tool-to-AI-SDK adapter
          with schema sanitization and union type collapsing
        - `src/core/connectivity/mcp/ToolAdapter.test.ts` — CREATED: 8 unit tests covering
          sanitization, empty schema, and error paths"
  BAD: "- Some files were created in the mcp directory"
  WHY: "The next phase's researcher uses Files Changed to understand what exists.
        Vague entries force re-scanning the entire codebase."
</quality_signals>
