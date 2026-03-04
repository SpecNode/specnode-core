---
name: audit-milestone
version: 1.1.0
description: "Orchestrates milestone completion audit with requirement coverage, quality assessment, and gap analysis"
triggered-by: sn:milestone:audit
pulse: true
budget-sensitivity: standard
agents: []
---

## <purpose>
  Evaluate whether a milestone achieved its original intent by auditing requirement coverage, phase quality, and cross-phase gaps. Produces a structured audit report that informs whether the milestone should be completed or needs gap-closure phases.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (none)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/PROJECT.md",
      "@.planning/REQUIREMENTS.md",
      "@.planning/ROADMAP.md"
    ],
    inheritance: "Project constraints"
  }

  RETURNS: {
    success: "AUDIT_COMPLETE",
    failure: "FAILED(audit, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "CANCELLED"
  }

  PRODUCES: [
    ".planning/AUDIT.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md", "@.planning/REQUIREMENTS.md", "@.planning/ROADMAP.md"]
  PHASE:      []
  REFERENCES: ["@specnode/references/verification-patterns.md"]
  AGENTS:     []
</context_load>

## <process>
  ### Phase A — Requirement Coverage
  <!-- Condition: always -->

  1. READ: REQUIREMENTS.md for all must-have requirements.

  2. READ: All phase SUMMARY.md and VERIFICATION.md files.

  3. Map each requirement to phase deliverables:
     - DELIVERED: requirement fully covered by verified phase output
     - PARTIAL: requirement partially addressed
     - MISSING: requirement not addressed by any phase
     - DRIFTED: requirement addressed but in a way that diverges from intent

  ### Phase B — Quality Assessment
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Requirement coverage table, requirement statuses"
    DISCARD: "Raw SUMMARY/VERIFICATION file contents"
  </context_filter>

  4. Analyze phase quality across the milestone:
     - Were verifications run for all executed phases?
     - Which phases had WARN or FAIL findings?
     - Were any phases skipped entirely?
     - BOM compliance across phases

  ### Phase C — Gap Analysis
  <!-- Condition: always -->

  5. For each PARTIAL, MISSING, or DRIFTED requirement:
     - Assess severity: critical (blocks milestone intent), major (significant gap), minor (nice-to-have)
     - Estimate effort to close: S/M/L
     - Recommend: close now vs defer to next milestone

  ### Phase D — User Review
  <!-- Condition: always -->

  6. ASK_USER: "Milestone audit complete. Review findings."
     Present:
     - Coverage summary (X delivered, Y partial, Z missing)
     - Gap table with severity and recommended action
     - Quality notes
     DECISION_JOURNAL: Record user decisions per gap.
     OPTIONS: [
       "Accept audit" → RETURN AUDIT_COMPLETE,
       "Cancel" → RETURN CANCELLED
     ]

  7. WRITE: .planning/AUDIT.md with:
     - Requirement coverage table
     - Quality assessment
     - Gap analysis with user decisions
     - Overall milestone verdict

  8. RETURN AUDIT_COMPLETE
</process>

## <telemetry_hooks>
  ON_START:    "emit(RUN_ID, 'audit-milestone', 'started', timestamp)"
  ON_FAIL:     "emit(RUN_ID, 'audit-milestone', 'failed', error_code)"
  ON_COMPLETE: "emit(RUN_ID, 'audit-milestone', 'complete', {coverage_pct, gap_count})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant. v3.0: Orchestrator intercepts. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->
  <!-- No agent dispatch in this workflow. Orchestrator hooks limited to checkpoint. -->

  CHECKPOINT: {
    timing: "after Phase C gap analysis",
    payload: "{ workflow: 'audit-milestone', completed_steps: ['coverage', 'quality', 'gaps'] }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Missing phase summaries or verifications",
    action: "Continue with available data. Flag missing phases as gaps.",
    rollback: "None — audit is read-only"
  }

  PHASE_D_FAILURE: {
    trigger: "User cancels",
    action: "RETURN CANCELLED",
    rollback: "Delete partial AUDIT.md"
  }
</error_protocol>

## <success_criteria>
  - [ ] Every must-have requirement has a coverage status
  - [ ] AUDIT.md exists with all required sections
  - [ ] Gaps have severity and recommended action
  - [ ] User reviewed and accepted findings
  - [ ] Return value matches declared RETURNS
  - [ ] Decision Journal populated for gap decisions
</success_criteria>
