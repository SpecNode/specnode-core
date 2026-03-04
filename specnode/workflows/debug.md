---
name: debug
version: 1.1.0
description: "Orchestrates hypothesis-driven debugging with persistent session state"
triggered-by: sn:session:debug
pulse: true
budget-sensitivity: standard
agents:
  - sn-debugger
---

## <purpose>
  Systematically investigate execution failures through hypothesis-driven root cause analysis. Creates a persistent debug session file so debugging can survive context resets and be resumed across sessions. Without this workflow, debugging would be ad-hoc grep-and-guess.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (optional issue description)",
    flags: [],
    state: "@.planning/STATE.md",
    context: ["@.planning/PROJECT.md"],
    inheritance: "Project constraints"
  }

  RETURNS: {
    success: "ROOT_CAUSE_FOUND",
    failure: "FAILED(debug, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "CHECKPOINT(hypothesis_state) | INCONCLUSIVE"
  }

  PRODUCES: [
    ".planning/debug/{debug_id}-ANALYSIS.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      []
  REFERENCES: []
  AGENTS:     ["@agents/sn-debugger.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Symptom Gathering
  <!-- Condition: if no issue description provided in arguments -->

  1. ASK_USER: Gather symptoms.
     - "What was the expected behavior?"
     - "What actually happened?"
     - "Any error messages or stack traces?"
     - "Can you reproduce it? Steps?"
     DECISION_JOURNAL: Record symptom details.

  ### Phase B — Investigation
  <!-- Condition: always -->

  2. SPAWN: @agents/sn-debugger.md
     MODEL: quality
     INPUT: {
       objective: "Root cause analysis: {issue_description or symptom_summary}",
       files_to_read: ["{relevant SUMMARY.md if during execution}", "{debug snapshot if exists}"],
       constraints: "from inheritance",
       error_context: "{error messages, stack traces from symptoms}"
     }
     AWAIT: ROOT_CAUSE_FOUND | UNCERTAIN_CAUSE

  3. BRANCH:
     - IF ROOT_CAUSE_FOUND: continue to Phase C
     - IF UNCERTAIN_CAUSE: present remaining hypotheses to user
       ASK_USER: "Debugger narrowed to {N} hypotheses but couldn't confirm one. Review?"
       OPTIONS: [
         "Accept analysis" → continue to Phase C with best hypothesis,
         "Provide more context" → gather new info, ITERATE Phase B,
         "Abort" → RETURN INCONCLUSIVE
       ]

  ### Phase C — Results
  <!-- Condition: always -->

  4. ASK_USER: "Root cause identified: {summary}. Fix recommendation: {fix}. Proceed?"
     OPTIONS: [
       "Apply fix" → RETURN ROOT_CAUSE_FOUND (command handles execution),
       "Review analysis" → display full ANALYSIS.md,
       "Close session" → RETURN ROOT_CAUSE_FOUND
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
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', {hypothesis_count, root_cause_found})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before step 2 SPAWN sn-debugger",
    payload: "{ agent_id: 'sn-debugger', model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'debug', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after step 2 AWAIT resolution",
    payload: "{ agent_id: 'sn-debugger', status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after Phase B investigation",
    payload: "{ workflow: 'debug', phase_step: 'investigation', completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_B_FAILURE: {
    trigger: "Debugger agent fails to complete",
    action: "RETURN FAILED(debug, reason)",
    rollback: "Preserve partial analysis in debug session file"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Investigation exceeds time limit",
    action: "Write checkpoint with current hypotheses. RETURN CHECKPOINT(hypothesis_state)",
    rollback: "Preserve debug session for resume"
  }
</error_protocol>

## <success_criteria>
  - [ ] {debug_id}-ANALYSIS.md exists with root cause or hypotheses
  - [ ] Each hypothesis tested with evidence
  - [ ] Fix recommendation is actionable
  - [ ] User consulted on results
  - [ ] Return value matches declared RETURNS
</success_criteria>
