---
name: plan-phase
version: 3.0.1
description: "Orchestrates research, multi-plan creation, verification, and user approval for a single phase"
triggered-by: sn:phase:plan
pulse: true
budget-sensitivity: standard
agents:
  - sn-research-coordinator
  - sn-phase-research-worker (implicit sub-agent)
  - sn-phase-researcher (fallback)
  - sn-planner
  - sn-plan-checker
---

## <purpose>
  Produce executable, verified PLAN.md files for a single phase. The three-agent pipeline (research → plan → check) ensures plans are grounded in codebase reality, specific enough for deterministic execution, and free of vague instructions or phantom dependencies.

  v2.0.0: Planner now produces multiple PLAN.md files (3-6 tasks each) with inter-plan wave dependencies, interface extraction, and vertical slice decomposition.

  v3.0.0: Phase A research is now orchestrated by sn-research-coordinator with 4 parallel domain workers, prior lesson injection, and risk-adaptive depth. Monolithic sn-phase-researcher preserved as fallback.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: ["--skip-research: skip Phase A, plan from roadmap only", "--gaps: gap closure mode from audit"],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/PROJECT.md",
      "@.planning/ROADMAP.md",
      "@.planning/REQUIREMENTS.md"
    ],
    inheritance: "Project constraints from .specnode/config.json"
  }

  RETURNS: {
    success: "APPROVED",
    failure: "FAILED(phase, reason) | BLOCKED(reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "CANCELLED"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-{NN}-PLAN.md (one or more plan files)",
    ".planning/phases/{N}-{slug}/{N}-RESEARCH.md (unless --skip-research)"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md", "@.planning/REQUIREMENTS.md", "@.planning/ROADMAP.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists)"]
  REFERENCES: ["@specnode/references/phase-argument-parsing.md"]
  AGENTS:     ["@agents/sn-research-coordinator.md", "@agents/sn-phase-research-worker.md (implicit)", "@agents/sn-phase-researcher.md (fallback)", "@agents/sn-planner.md", "@agents/sn-plan-checker.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  <!-- OPTIONAL PRE-STEP: Sanity Check
       For phases introducing major new features, consider running
       /sn:sanity-check on each significant feature before planning.
       This is advisory, not a gate — the planner may skip it.
       See: @specnode/workflows/sanity-check.md -->

  ### Phase A.0 — Enrichment Pre-computation
  <!-- Condition: if NOT --skip-research AND no existing {N}-RESEARCH.md -->

  0a. PRE_COMPUTE: LessonInjector.getRelevantLessons(phase_description, phase_tags)
      RESULT: prior_lessons_xml (string — may be empty if no lessons exist)
      ON_FAIL: prior_lessons_xml = "" (non-fatal — research proceeds without lessons)

  0b. PRE_COMPUTE: RiskCollector.collect(phase_number) → RiskScorer.compute(inputs)
      RESULT: risk_assessment (RiskAssessment object — serialized as structured data)
      ON_FAIL: risk_assessment = null (non-fatal — coordinator uses STANDARD depth for all workers)

  ### Phase A — Research
  <!-- Condition: if NOT --skip-research AND no existing {N}-RESEARCH.md -->

  1. SPAWN: @agents/sn-research-coordinator.md
     MODEL: quality
     INPUT: {
       objective: "Research phase {N}: {phase_description}",
       files_to_read: [
         ".planning/PROJECT.md",
         ".planning/ROADMAP.md",
         ".planning/REQUIREMENTS.md",
         ".planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists)"
       ],
       constraints: "from inheritance",
       phase_description: "{from ROADMAP.md}",
       phase_requirement_ids: "[REQ-XX, ...] (if extracted from REQUIREMENTS.md, empty list otherwise)",
       prior_lessons_xml: "{from Phase A.0 step 0a}",
       risk_assessment: "{from Phase A.0 step 0b}",
       context_md_path: ".planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists, null otherwise)"
     }
     AWAIT: RESEARCH_COMPLETE | RESEARCH_FAILED

  2. BRANCH:
     - IF RESEARCH_COMPLETE: continue
     - IF RESEARCH_FAILED AND error_type == "SWARM_FAILED":
       SPAWN: @agents/sn-phase-researcher.md (monolithic fallback)
       MODEL: quality
       INPUT: {
         objective: "Research phase {N}: {phase_description}",
         files_to_read: [
           ".planning/PROJECT.md",
           ".planning/ROADMAP.md",
           ".planning/REQUIREMENTS.md",
           ".planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists)"
         ],
         constraints: "from inheritance",
         phase_description: "{from ROADMAP.md}",
         phase_requirement_ids: "[REQ-XX, ...] (if extracted from REQUIREMENTS.md, empty list otherwise)"
       }
       AWAIT: RESEARCH_COMPLETE | RESEARCH_FAILED
       NOTE: "Fallback RESEARCH.md sets research_version: 2.0.0 in frontmatter"
       IF RESEARCH_FAILED: RETURN BLOCKED("Research failed — {blocker}")
       IF RESEARCH_COMPLETE: continue
     - IF RESEARCH_FAILED (non-SWARM): RETURN BLOCKED("Research failed — {blocker}")

  ### Phase B — Planning
  <!-- Condition: always -->
  <!-- Iteration: max 2 (re-enter on checker feedback) -->
  <context_filter>
    CARRY_FORWARD: "{N}-RESEARCH.md path, PROJECT.md, ROADMAP.md, CONTEXT.md"
    DISCARD: "Raw research exploration logs, web search results"
  </context_filter>

  3. SPAWN: @agents/sn-planner.md
     MODEL: quality
     INPUT: {
       objective: "Create executable plan for phase {N}: {phase_description}",
       files_to_read: ["{N}-RESEARCH.md", ".planning/ROADMAP.md", ".planning/PROJECT.md", "{N}-CONTEXT.md (if exists)"],
       constraints: "from inheritance",
       feedback: "{checker feedback if iterating, empty otherwise}"
     }
     AWAIT: PLAN_COMPLETE | PLAN_FAILED

  4. BRANCH:
     - IF PLAN_FAILED: RETURN FAILED(planning, "Planner could not produce plan — {reason}")
     - IF PLAN_COMPLETE: continue

  ### Phase C — Verification
  <!-- Condition: always -->
  <!-- Iteration: max 2 (linked to Phase B iteration) -->

  5. SPAWN: @agents/sn-plan-checker.md
     MODEL: quality
     INPUT: {
       objective: "Validate plans for phase {N} against research and quality criteria",
       files_to_read: ["{N}-*-PLAN.md (all plan files)", "{N}-RESEARCH.md", ".planning/PROJECT.md", ".planning/REQUIREMENTS.md"],
       constraints: "from inheritance"
     }
     AWAIT: PLAN_VALID | ISSUES_FOUND

  6. BRANCH:
     - IF ISSUES_FOUND AND iterations < 2: feed issues back to Phase B step 3 as feedback, ITERATE
     - IF ISSUES_FOUND AND iterations >= 2: present issues to user in Phase D
     - IF PLAN_VALID: continue

  ### Phase D — User Approval
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "{N}-*-PLAN.md paths, checker results, {N}-RESEARCH.md path, wave structure"
    DISCARD: "Planner intermediate outputs, checker raw analysis"
  </context_filter>

  7. ASK_USER: "Phase {N} plan is ready for review."
     DECISION_JOURNAL: Record user's approval rationale or revision requests.
     OPTIONS: [
       "Approve" → RETURN APPROVED,
       "Revise" → gather feedback, ITERATE Phase B (resets iteration counter),
       "Cancel" → RETURN CANCELLED
     ]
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
    timing: "before SPAWN sn-research-coordinator, before SPAWN sn-planner, before SPAWN sn-plan-checker",
    payload: "{ agent_id, model_tier, input_context_tokens, workflow: 'plan-phase', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each SPAWN AWAIT resolution",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after research, after planning, after plan-check, after user approval",
    payload: "{ workflow: 'plan-phase', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }

  REVISION_TRIGGER: {
    timing: "Phase C BRANCH on ISSUES_FOUND from plan-checker",
    payload: "{ workflow: 'plan-phase', revision_cycle, max_cycles: 2, trigger_reason: 'PLAN_ISSUES_FOUND' }",
    v3_action: "Orchestrator may override plan iteration decision based on budget/quality policy"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Researcher returns RESEARCH_FAILED",
    action: "RETURN BLOCKED(reason) — command offers --skip-research or manual research",
    rollback: "Delete incomplete RESEARCH.md"
  }

  PHASE_B_FAILURE: {
    trigger: "Planner fails or iteration limit exceeded with unresolved checker issues",
    action: "RETURN FAILED(planning, reason) — include partial PLAN.md if available",
    rollback: "Delete incomplete PLAN.md"
  }

  PHASE_D_FAILURE: {
    trigger: "User cancels",
    action: "RETURN CANCELLED",
    rollback: "Delete PLAN.md. Keep RESEARCH.md (reusable)."
  }

  CONTEXT_OVERFLOW: {
    trigger: "Context approaching limit between phases",
    action: "Apply <context_filter>. Write intermediate to file.",
    rollback: "None — prevention strategy"
  }
</error_protocol>

## <success_criteria>
  - [ ] {N}-{NN}-PLAN.md files exist (3-6 tasks each) with waves, acceptance criteria, and BOM in plan 01
  - [ ] {N}-RESEARCH.md exists (unless --skip-research), with research_version field in frontmatter
  - [ ] Wave structure computed across all plans (no file overlap in same wave)
  - [ ] Plans passed checker or user accepted remaining issues
  - [ ] User approved the plan
  - [ ] Return value matches declared RETURNS
  - [ ] Decision Journal populated for approval step
  - [ ] Coordinator spawn includes pre-computed prior_lessons_xml and risk_assessment
  - [ ] Fallback to monolithic researcher is explicitly branched on SWARM_FAILED
  - [ ] RESEARCH.md frontmatter includes research_version field (3.0.0 or 2.0.0)
</success_criteria>
