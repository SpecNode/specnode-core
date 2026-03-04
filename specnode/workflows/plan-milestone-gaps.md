---
name: plan-milestone-gaps
version: 1.1.1
description: "Automatically creates new phases from milestone audit gap findings"
triggered-by: sn-milestone-plan-gaps (after audit identifies gaps)
pulse: true
budget-sensitivity: standard
agents:
  - sn-planner
---

## <purpose>
  When a milestone audit reveals gaps (requirements not fully covered, integration holes, missing features), this workflow converts each gap into a properly planned phase. Without this, gap closure is manual and often forgotten — gaps discovered during audit become stale notes rather than actionable phases.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (milestone name or ID, validated by command)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/ROADMAP.md",
      "@.planning/REQUIREMENTS.md",
      "Milestone audit results (gap list from audit-milestone workflow)"
    ],
    inheritance: "constraint chain from calling command's <inheritance>"
  }

  RETURNS: {
    success: "PHASES_CREATED(count, phase_numbers)",
    failure: "FAILED(reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "NO_GAPS"
  }

  PRODUCES: [
    "Updated .planning/ROADMAP.md with new gap-closure phases",
    "Per-phase directories: .planning/phases/{N}-{slug}/",
    "Per-phase PLAN.md: .planning/phases/{N}-{slug}/{N}-PLAN.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/REQUIREMENTS.md", "@.planning/ROADMAP.md"]
  PHASE:      []
  REFERENCES: ["@specnode/references/phase-numbering.md (if exists)"]
  AGENTS:     ["@agents/sn-planner.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Gap Analysis
  <!-- Condition: always -->

  1. READ: Milestone audit results for the gap list. Each gap should include: description, affected requirements, severity, and original audit finding ID.

  2. VALIDATE: Gaps exist.
     - IF no gaps found: RETURN NO_GAPS
     - IF gaps found: continue

  3. VALIDATE: Classify each gap by severity and group related gaps.
     - Classify severity:
       - CRITICAL: blocks milestone completion, must be fixed
       - HIGH: degrades quality or coverage, should be fixed
       - MEDIUM: missing polish or minor coverage gap, nice to fix
     - Merge related gaps into logical units. Gaps in the same area (same module, same requirement cluster, same integration surface) become one phase, not separate phases.

  4. VALIDATE: Each gap group is real (not already addressed by a pending or in-progress phase).
     - READ: ROADMAP.md to check for existing phases covering the same area.
     - IF a gap is already covered: remove from gap list, note in output.

  ### Phase B — Phase Creation
  <!-- Condition: at least one valid gap group remains after Phase A -->
  <context_filter>
    CARRY_FORWARD: "Validated gap groups with severity, affected requirements, audit finding IDs"
    DISCARD: "Raw audit results, duplicate/already-covered gaps"
  </context_filter>

  6. FOR EACH gap group (sequential):

     a. VALIDATE: Phase number assignment.
        - IF gap-closure phases should be inserted between existing phases: use decimal insertion (e.g., 14.1)
        - IF gap-closure phases go after existing phases: use next available integer
        - Derive slug from gap description (e.g., `gap-auth-coverage`)

     b. CREATE: Phase directory `.planning/phases/{N}-{slug}/`

     c. SPAWN: @agents/sn-planner.md
        MODEL: quality
        INPUT: {
          objective: "Create a gap-closure plan for phase {N}",
          mode: "gap-closure",
          gap_description: "{gap group description}",
          affected_requirements: "{requirement IDs}",
          audit_finding_ids: "{original finding IDs}",
          constraints: "Scope is fix-only — no new features, no scope creep. Address the gap and nothing else."
        }
        AWAIT: PLAN_COMPLETE | PLAN_FAILED

     d. BRANCH:
        - IF PLAN_FAILED: Log failure, continue to next gap group (do not block)
        - IF PLAN_COMPLETE: continue

     e. VALIDATE: Plan addresses the gap without scope creep.
        - Task count should be proportional to gap severity
        - No tasks unrelated to the gap description
        - IF scope creep detected: ASK_USER "Plan for gap '{description}' includes tasks beyond gap scope. Trim or accept?"
          DECISION_JOURNAL: Record user decision on scope.

  ### Phase C — Roadmap Update
  <!-- Condition: at least one phase was successfully created -->
  <context_filter>
    CARRY_FORWARD: "Created phase numbers, slugs, gap descriptions, any failed gap groups"
    DISCARD: "Planner agent logs, intermediate plan drafts"
  </context_filter>

  7. UPDATE: ROADMAP.md with new gap-closure phases inserted at correct positions.

  8. UPDATE: STATE.md with new phase entries (status: NOT_STARTED).

  9. ASK_USER: "Created {N} gap-closure phases: {phase list with numbers and descriptions}. Review and approve?"
     DECISION_JOURNAL: Record approval or modifications.
     OPTIONS: [
       "Approve all" -> finalize,
       "Review individually" -> per-phase approval,
       "Cancel" -> RETURN FAILED("User cancelled gap phase creation")
     ]

  10. BRANCH:
      - IF any gap groups failed to produce plans:
        WRITE: Note in output listing failed gaps for manual attention.
      - RETURN PHASES_CREATED(count, phase_numbers)
  <!-- Session Learning: Update — @specnode/references/session-learning.md -->
  <!-- After agent return, check findings against session-learnings.json patterns.
       If match: increment occurrences, update last_seen per SL-PATTERN-1.
       If new: add entry with occurrences=1.
       Write updated session-learnings.json. -->

</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', drift_score)"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before SPAWN sn-planner for gap phases",
    payload: "{ agent_id: 'sn-planner', model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'plan-milestone-gaps', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after SPAWN AWAIT resolution",
    payload: "{ agent_id: 'sn-planner', status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after gap analysis, after each gap phase creation",
    payload: "{ workflow: 'plan-milestone-gaps', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Audit results missing or unreadable",
    action: "RETURN FAILED('Cannot read milestone audit results')",
    rollback: "None — nothing created yet"
  }

  PHASE_B_FAILURE: {
    trigger: "Planner fails for one or more gap groups",
    action: "Continue with remaining gaps. Partial success returns PHASES_CREATED with note about failed gaps.
             If ALL gap groups fail: RETURN FAILED('Planner failed for all gap groups')",
    rollback: "Delete phase directories for failed plans"
  }

  PHASE_C_FAILURE: {
    trigger: "User cancels during approval",
    action: "RETURN FAILED('User cancelled gap phase creation')",
    rollback: "Delete all created phase directories and revert ROADMAP.md changes"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Workflow exceeds time limit (likely many gap groups)",
    action: "Checkpoint completed phases. RETURN PHASES_CREATED(completed_count, completed_phase_numbers) with note about remaining gaps",
    rollback: "Preserve completed phase directories. Delete in-progress ones."
  }
</error_protocol>

## <success_criteria>
  - [ ] All gap groups analyzed and categorized by severity
  - [ ] Duplicate/already-covered gaps filtered out
  - [ ] Each created phase has a directory and PLAN.md
  - [ ] Plans are scoped to gap closure only (no feature creep)
  - [ ] ROADMAP.md updated with new phases at correct positions
  - [ ] STATE.md updated with new phase entries
  - [ ] User approved created phases
  - [ ] Failed gap groups documented for manual follow-up
  - [ ] Return value matches one of the declared RETURNS
  - [ ] Decision Journal populated for scope and approval decisions
</success_criteria>
