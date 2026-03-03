---
name: summary-complex
version: 1.0.0
description: "Extended phase summary for complex phases (10+ tasks) — full BOM compliance, per-wave breakdown, decisions, deviations, metrics"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-SUMMARY.md"
produced-by:
  - agent: "sn-executor"
    when: "After execution completes for complex phases with 10+ tasks, wave structure, or deviations"
consumed-by:
  - agent: "sn-verifier"
    reads: "Delivery manifest, plan results, deviations — to verify phase completion and flag gaps"
  - agent: "user"
    reads: "Full document — to review what was built, what changed, and what's deferred"
  - agent: "sn-planner"
    reads: "Key decisions, deferred items — as constraints and context for future phases"
---

## <purpose>
  The comprehensive delivery receipt for complex phases where the standard summary
  is insufficient. When a phase has 10+ tasks, multiple execution waves, plan
  deviations, or runtime decisions, this template captures the full picture. It
  separates what was planned from what actually happened, records decisions that
  constrain future phases, and tracks deferred items that become future work.
  Without this level of detail, complex phase outcomes are opaque and downstream
  phases inherit hidden assumptions.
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
         - TESTS_MODIFIED: ["{filepath}"]

         Omit categories with no entries.
         Every item must have a filename or filepath — no vague descriptions. -->

    ### Verification Link
    <!-- Full BOM compliance with percentages.
         Format:
         - BOM_COMPLIANCE: {percent}% ({N}/{M} BOM items delivered — {explanation})
         - UNPLANNED_ADDITIONS: ["{item} ({justification})"] or "None"
         - MISSING_FROM_BOM: ["{item} ({explanation})"] or "None"

         For complex phases, include per-category compliance if useful:
         - Agents: {X}/{Y} delivered
         - Commands: {X}/{Y} delivered
         - Source files: {X}/{Y} delivered -->
  </delivery_manifest>

  ## Plan Results
  <!-- Per-wave breakdown of task execution.
       Format per wave:
       ### Wave {N}: {wave_description}
       | Task ID | Description | Status | Notes |
       |---------|-------------|--------|-------|
       | {id}    | {desc}      | {status} | {notes} |

       Status: DONE | FAILED_THEN_FIXED | SKIPPED | DEFERRED
       Notes: brief explanation if status is not DONE.
       Include wave execution order and any dependency notes. -->

  ## Files Changed
  <!-- Categorized list of all file changes.
       Format:
       ### Created
       - `{filepath}` — {one-line description}

       ### Modified
       - `{filepath}` — {what changed}

       ### Deleted
       - `{filepath}` — {why it was removed}

       Sort alphabetically within each category.
       If a category is empty, write "None." -->

  ## Key Decisions
  <!-- Decisions made DURING execution that affect future phases.
       Format: numbered list.
       Each: "- [{task_id}] {decision statement} — Rationale: {why this was chosen over alternatives}"
       Only include decisions with ongoing relevance — ephemeral implementation choices don't belong here.
       These get copied into STATE.md Accumulated Context.
       If no key decisions, write "None — execution followed the plan without deviation." -->

  ## Deviations from Plan
  <!-- What changed from the original plan and why.
       Format: numbered list.
       Each: "- [{task_id}] {what was planned} -> {what actually happened} — Reason: {why}"
       Types of deviation: task added, task removed, task modified, order changed, approach changed.
       If no deviations, write "None — execution matched the plan exactly." -->

  ## Deferred Items
  <!-- Issues found during execution but not fixed in this phase.
       Format: numbered list.
       Each: "- [{severity}] {description} — Found during: {task_id}. Recommendation: {what to do}"
       Severity: critical (next phase must address) | medium (should address soon) | low (backlog)
       Deferred items with critical severity should produce todos.
       If none, write "None — all discovered issues were addressed in-phase." -->

  ## Open Issues
  <!-- Unresolved items that need attention after this phase.
       Format: numbered list with severity.
       Each: "- [{severity}] {issue description} — Owner: {who should address this}"
       Severity: critical | warning | info
       If none, write "None — phase is self-contained." -->

  ## Metrics
  <!-- Quantitative execution data.
       Format:
       - Files created: {N}
       - Files modified: {N}
       - Files deleted: {N}
       - Lines added: ~{N}
       - Lines removed: ~{N}
       - Tests added: {N} (total assertions: {M})
       - Waves executed: {N}
       - Execution time per wave: Wave 1: ~{N}min, Wave 2: ~{N}min, ...
       - Total execution time: ~{N}min
       - Deviations from plan: {N} -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-SUMMARY.md`
  - [ ] All 8 section headers are present (delivery_manifest through Metrics)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] delivery_manifest includes BOM_COMPLIANCE percentage with item counts
  - [ ] Plan Results has per-wave tables with one row per task
  - [ ] Files Changed is categorized into Created, Modified, Deleted
  - [ ] Key Decisions entries include task ID tags and rationale
  - [ ] Deviations from Plan lists what was planned vs what happened
  - [ ] Deferred Items include severity and recommendation
  - [ ] Metrics includes files created, tests added, and wave execution times
</completeness>

## <quality_signals>
  ### Key Decisions
  GOOD: "1. [14-03] TodoAssessor uses weighted scoring instead of simple priority sort —
            Rationale: weighted scoring allows future phases to add new scoring dimensions
            (staleness, dependency count) without changing the core algorithm.
         2. [14-05] Assessment output uses table format, not JSON —
            Rationale: CLI users scan tables faster; JSON output can be added later
            behind a --json flag without breaking the default experience."
  BAD: "1. Made some decisions about scoring.
        2. Changed the output format."
  WHY: "Key decisions become constraints for future phases via STATE.md. Vague entries
        provide no guidance — future planners may unknowingly contradict decisions
        made here. Specific decisions with rationale prevent that."

  ### Deviations from Plan
  GOOD: "1. [14-02] Planned: single `weights.json` config file -> Actual: weights
            embedded in TodoAssessor constructor with override via config —
            Reason: separate config file for 4 numbers was over-engineered; constructor
            defaults with optional override is simpler and still extensible.
         2. [14-06] Planned: 3 test files -> Actual: 2 test files (merged unit tests) —
            Reason: TodoAssessor and PriorityScorer are tightly coupled; testing them
            in separate files duplicated fixture setup."
  BAD: "1. Changed some things from the plan."
  WHY: "Deviations are not failures — they're evolution. But undocumented deviations
        make the plan unreliable as a reference. Specific deviations with reasons
        let the verifier confirm the changes were justified."

  ### Deferred Items
  GOOD: "1. [medium] TodoAssessor doesn't handle circular dependencies in todo
            `depends_on` fields — Found during: 14-03. Recommendation: add cycle
            detection in a future phase; current todos have no cycles.
         2. [low] Assessment table truncates long todo titles at 40 chars —
            Found during: 14-05. Recommendation: add --wide flag in a UX polish phase."
  BAD: "1. Some things were deferred."
  WHY: "Deferred items are future work with context. Without severity and
        recommendation, they become forgotten debt. With them, the next planner
        can schedule fixes at the right priority."
</quality_signals>
