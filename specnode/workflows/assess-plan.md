---
name: assess-plan
version: 1.0.1
description: "Red-team plan assessment — spawns sn-red-teamer for 6-dimension adversarial audit"
triggered-by: sn:phase-assess-plan
pulse: true
budget-sensitivity: standard
agents:
  - sn-red-teamer
---

## <purpose>
  Subject phase plans to adversarial scrutiny before execution. The workflow validates that plan artifacts exist, dispatches sn-red-teamer for 6-dimension analysis, and returns structured findings for the calling command to write as PLAN-AUDIT.md and HARDENED-PLAN.md. Without this workflow, plan assessment runs as monolithic command logic without agent behavioral hardening, trait composition, or structured response contracts.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/PROJECT.md",
      "@.planning/ROADMAP.md",
      "@.planning/REQUIREMENTS.md"
    ],
    inheritance: "Project constraints from .specnode/config.json"
  }

  RETURNS: {
    success: "ASSESSMENT_COMPLETE(finding_counts)",
    failure: "ASSESSMENT_FAILED(reason)",
    blocked: "BLOCKED(reason)"
  }

  PRODUCES: []
  <!-- Workflow returns structured findings to the calling command.
       The command writes PLAN-AUDIT.md and HARDENED-PLAN.md using its frozen steps 9-11.
       This keeps artifact writing in the command where format is frozen. -->
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md", "@.planning/REQUIREMENTS.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-PLAN.md (or {N}-*-PLAN.md)", "@.planning/phases/{N}-{slug}/{N}-RESEARCH.md (if exists)", "@.planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists)"]
  REFERENCES: ["@specnode/references/verification-patterns.md"]
  AGENTS:     ["@agents/sn-red-teamer.md"]
</context_load>

## <preflight>
  REQUIRED_ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-PLAN.md or {N}-*-PLAN.md — plan to audit must exist"
  ]
  REQUIRED_CONTEXT: [
    ".planning/PROJECT.md — project constraints for inheritance check (dimension 5)"
  ]
  PHASE_STATUS_CHECK: {
    expected: "planned",
    halt_on_mismatch: false
  }
  HANDOFF_VALIDATION: [
    ".planning/phases/{N}-{slug}/{N}-PLAN.md — verify plan exists and is non-empty before spawning red-teamer"
  ]
</preflight>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Pre-Flight
  <!-- Condition: always -->

  1. READ: Discover plan files.
     ```bash
     ls .planning/phases/{N}-*/{N}-*-PLAN.md 2>/dev/null   # multi-plan
     ls .planning/phases/{N}-*/{N}-PLAN.md 2>/dev/null      # single-plan fallback
     ```

  2. VALIDATE: At least one plan file exists.
     - IF no plan files found: RETURN BLOCKED("No plan found for phase {N}. Run /sn:phase-plan {N} first.")

  3. READ: {N}-RESEARCH.md (if exists — enhances cross-reference quality in dimension 1).
     - IF missing: Log "PREFLIGHT NOTE: No RESEARCH.md found. Cross-reference checks will be limited."

  4. READ: .planning/PROJECT.md and .planning/REQUIREMENTS.md for constraint and requirements context.

  ### Phase B — Red-Team Audit
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Phase number, slug, list of discovered plan file paths, RESEARCH.md path (if exists)"
    DISCARD: "Raw file contents from Phase A reads — agent will re-read via files_to_read"
  </context_filter>

  5. SPAWN: @agents/sn-red-teamer.md
     MODEL: quality
     INPUT: {
       objective: "Red-team audit phase {N} plans across 6 dimensions: cross-reference, fragility, logic, vague instructions, constraints, and acceptance criteria completeness",
       files_to_read: ["{all discovered plan file paths}", "{N}-RESEARCH.md (if exists)", ".planning/PROJECT.md", ".planning/REQUIREMENTS.md"],
       constraints: "from inheritance — project constraints from .specnode/config.json"
     }
     AWAIT: AUDIT_COMPLETE | AUDIT_FAILED

  6. BRANCH:
     - IF AUDIT_FAILED: RETURN ASSESSMENT_FAILED(agent_reason)
     - IF AUDIT_COMPLETE: continue to Phase C

  ### Phase C — Results Relay
  <!-- Condition: AUDIT_COMPLETE received -->
  <context_filter>
    CARRY_FORWARD: "Agent return message with structured findings"
    DISCARD: "Agent internal logs, file read details"
  </context_filter>

  7. EXTRACT: Parse agent return message for per-dimension findings.
     Each dimension has a `### Dimension N: {name}` header followed by a findings table.
     Extract: total_findings, critical_count, major_count, minor_count, per_dimension_findings.

  8. RETURN: ASSESSMENT_COMPLETE with structured payload:
     ```
     {
       total_findings: {count},
       critical_count: {count},
       major_count: {count},
       minor_count: {count},
       per_dimension_counts: [{dim1_count}, {dim2_count}, ..., {dim6_count}],
       raw_findings: "{full agent return message for command to format into PLAN-AUDIT.md}"
     }
     ```
     Note: The calling command (5-assess-plan.md) writes PLAN-AUDIT.md using its step 9 format
     and produces HARDENED-PLAN.md using its step 11 format. This workflow does not write files.

     In interactive mode: if CRITICAL findings exist (ESCALATION: HUMAN_DECISION in agent status),
     the command's post-delegation steps handle the user override prompt.
     In YOLO mode: all findings are auto-addressed in the hardened plan.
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
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', {finding_counts})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before Phase B SPAWN sn-red-teamer",
    payload: "{ agent_id: 'sn-red-teamer', model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'assess-plan', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after Phase B AWAIT resolution",
    payload: "{ agent_id: 'sn-red-teamer', status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after Phase A validation, after Phase B assessment",
    payload: "{ workflow: 'assess-plan', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "No plan files found or PROJECT.md missing",
    action: "RETURN BLOCKED('Missing required artifacts for plan assessment')",
    rollback: "None — no artifacts created by this workflow"
  }

  PHASE_B_FAILURE: {
    trigger: "Agent spawn fails or agent returns AUDIT_FAILED",
    action: "RETURN ASSESSMENT_FAILED(reason) — include agent's partial work if available",
    rollback: "None — agent produces no disk artifacts"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Workflow exceeds reasonable time limit",
    action: "RETURN ASSESSMENT_FAILED('Assessment timed out — plan may be too large for single-pass audit')",
    rollback: "None — no disk artifacts to clean up"
  }

  CONTEXT_OVERFLOW: {
    trigger: "Agent context approaching limit with large multi-plan phases",
    action: "Agent should write intermediate findings to scratch file per context_management strategy",
    rollback: "None — prevention strategy"
  }
</error_protocol>

## <success_criteria>
  - [ ] Return value matches one of declared RETURNS (ASSESSMENT_COMPLETE, ASSESSMENT_FAILED, BLOCKED)
  - [ ] If ASSESSMENT_COMPLETE: all 6 dimensions represented in findings payload
  - [ ] Preflight validated plan existence before spawning agent
  - [ ] Agent was spawned with correct INPUT matching its upstream INPUT_SCHEMA
  - [ ] No disk artifacts created by workflow (file writing is command's responsibility)
  - [ ] Finding counts in return payload are accurate
</success_criteria>
