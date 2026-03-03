---
name: summary-minimal
version: 1.0.0
description: "Lightweight phase summary for simple phases (5 or fewer tasks) — delivery manifest, task list, files changed"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-SUMMARY.md"
produced-by:
  - agent: "sn-executor"
    when: "After execution completes for simple phases with 5 or fewer tasks"
consumed-by:
  - agent: "sn-verifier"
    reads: "Delivery manifest, task list — to verify phase completion"
  - agent: "user"
    reads: "Full document — quick review of what was built"
---

## <purpose>
  A lightweight delivery receipt for simple phases that don't need the full
  summary.md treatment. When a phase has 5 or fewer tasks, no wave structure,
  and no significant deviations, the full summary template adds ceremony without
  value. This template captures just enough for the verifier to confirm delivery
  and the user to see what changed, without the overhead of decisions, deferred
  items, and per-wave breakdowns.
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
         Format: same as standard summary —
         - CATEGORY: ["{filename or filepath}"]
         Omit categories with no entries.
         Keep it flat — no subcategories needed for small phases. -->

    ### Verification Link
    <!-- BOM compliance check.
         Format:
         - BOM_COMPLIANCE: {percent}% ({explanation})
         - UNPLANNED_ADDITIONS: ["{item}"] or "None"
         - MISSING_FROM_BOM: ["{item}"] or "None" -->
  </delivery_manifest>

  ## Tasks Completed
  <!-- Simple list of tasks and their status.
       Format: bulleted list.
       Each: "- **{task_id}:** {description} — {DONE|SKIPPED: reason}"
       No table needed — a flat list is sufficient for 5 or fewer tasks. -->

  ## Files Changed
  <!-- Flat list of all files created, modified, or deleted.
       Format: bulleted list.
       Each: "- `{filepath}` — {CREATED|MODIFIED|DELETED}"
       Sort alphabetically. No descriptions needed — the task list provides context. -->

  ## Verification Note
  <!-- Brief statement confirming acceptance criteria are met.
       Format: one of:
       - "All acceptance criteria met. No issues."
       - "{specific note about caveats or minor items}"
       Only expand if something unexpected happened.
       This is NOT a full verification section — just a quick health signal. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-SUMMARY.md`
  - [ ] All 4 section headers are present (delivery_manifest, Tasks Completed, Files Changed, Verification Note)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] delivery_manifest includes BOM_COMPLIANCE percentage
  - [ ] Tasks Completed lists every task from the phase plan
  - [ ] Files Changed lists every file with action type (CREATED/MODIFIED/DELETED)
</completeness>

## <quality_signals>
  ### delivery_manifest (Verification Link)
  GOOD: "- BOM_COMPLIANCE: 100% (1 command spec and 1 source file from BOM delivered)
        - UNPLANNED_ADDITIONS: None
        - MISSING_FROM_BOM: None"
  BAD: "- BOM_COMPLIANCE: Done"
  WHY: "Even for small phases, the verifier diffs BOM against manifest. Structured
        compliance data is required regardless of phase size."

  ### Verification Note
  GOOD: "All acceptance criteria met. `sn todo assess` exits 0 with valid todos,
        renders scored table, handles empty directory gracefully. No issues."
  BAD: "Looks good."
  WHY: "The verification note is a quick health signal — it must reference the
        acceptance criteria even briefly. 'Looks good' provides no evidence
        for the verifier to confirm."
</quality_signals>
