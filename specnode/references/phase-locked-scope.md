---
name: phase-locked-scope
version: 1.0.0
description: "Rules governing phase scope boundaries, scope creep prevention, and todo capture for out-of-scope work"
domain: framework
authority: "Phase scope boundaries, scope creep detection and prevention, todo capture for deferred work, and CONTEXT.md locked decisions"
token-estimate: 1200
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Phase scope boundary enforcement",
    "Scope creep prevention and detection",
    "Todo capture for out-of-scope ideas",
    "CONTEXT.md locked decision authority"
  ]
  DOES_NOT_COVER: [
    "BOM/Manifest compliance (see verify-dont-trust.md)",
    "Lifecycle mode transitions (see FRAMEWORK.md Lifecycle section)",
    "Specification ordering (see spec-before-code.md)"
  ]
  CONSULT_WHEN: "An agent or command encounters work that might be outside the current phase scope, or when deciding whether to act on a new idea during execution."
</scope>

## <rules>
  ### SCOPE-1: Phase scope is defined by the ROADMAP.md phase description and locked decisions in CONTEXT.md — nothing else authorizes work
  **Rationale:** Without a single source of scope truth, agents expand scope based on what seems useful rather than what was agreed upon. ROADMAP.md defines the goal; CONTEXT.md defines the constraints.

  ### SCOPE-2: Locked decisions in CONTEXT.md are NON-NEGOTIABLE — no plan, research, or execution step may contradict them
  **Rationale:** Locked decisions represent deliberate user choices made during the discussion phase with trade-off analysis. Re-litigating them during planning wastes context and violates the user's intent.

  ### SCOPE-3: Out-of-scope ideas discovered during execution MUST be captured as todos, not acted upon
  **Rationale:** Good ideas surfaced during execution are valuable but acting on them creates unplanned additions that the BOM cannot account for. Capture in `.planning/todos/pending/` preserves the idea without breaking scope.

  ### SCOPE-4: A task that serves no must-have MUST NOT appear in any plan — orphan tasks are scope creep
  **Rationale:** Must-haves are derived from the phase goal. A task without a must-have has no justification for existing in this phase. It may be valuable, but it belongs in a future phase.

  ### SCOPE-5: Unplanned additions in the delivery manifest MUST be justified — they are WARN findings, not automatic failures
  **Rationale:** Execution sometimes reveals genuinely needed additions (e.g., a helper function the plan did not anticipate). These are acceptable when justified but must be flagged so they don't become a habit.

  ### SCOPE-6: Phase-locked scope takes precedence over compound learning when a lesson suggests expanding scope
  **Rationale:** A lesson from Phase N-1 saying "we should also add X" is an input for future planning, not a mandate for the current phase. Scope lock prevents well-intentioned but unauthorized work.

  ### SCOPE-7: If a locked decision makes the phase goal impossible, the planner MUST return PLAN_FAILED — not override the decision
  **Rationale:** The planner is not authorized to override user decisions. An impossible constraint is an escalation to the user, not a creative workaround that silently violates intent.
</rules>

## <examples>
  ### Example: Todo Capture During Execution
  **Context:** While implementing Phase 25 doctor checks, the executor discovers that `sn doctor` could benefit from a `--fix` mode that auto-creates missing files.
  **Action:** Per SCOPE-3, the executor creates a todo in `.planning/todos/pending/` capturing the idea: "Doctor --fix mode for auto-creating missing framework files." The executor does NOT implement --fix.
  **Result:** The idea is preserved for future prioritization via `sn next`. Phase 25 scope remains unchanged.

  ### Example: Anti-Pattern — Scope Creep via "Quick Fix"
  **Context:** During Phase 22 (Risk Gate) execution, the executor notices a typo in Phase 21's Pulse Dashboard output.
  **Action:** The executor fixes the typo in Phase 21 code and includes it in the Phase 22 summary.
  **Result:** Per SCOPE-4, the typo fix serves no Phase 22 must-have. The fix is flagged as an unplanned addition (WARN per SCOPE-5). It should have been captured as a todo instead.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "FRAMEWORK.md",
      via: "inline reference link",
      uses: "Narrative description of Phase-Locked Scope principle"
    },
    {
      file: "sn doctor --framework",
      via: "validation check",
      uses: "Verifies this reference file exists and conforms to template"
    }
  ]
</consumers>