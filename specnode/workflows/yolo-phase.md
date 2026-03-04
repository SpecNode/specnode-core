---
name: yolo-phase
version: 1.0.1
description: "Orchestrates fire-and-forget phase pipeline with Task agent isolation per step"
triggered-by: sn:phase:yolo
pulse: true
budget-sensitivity: high
agents: []
---

## <purpose>
  Run the full phase pipeline (discuss → research → plan → assess → freeze → execute)
  sequentially, with each step isolated in its own Task agent. The orchestrator carries
  only phase number, slug, and completed step list between steps (~3K tokens). All substance
  transfers via disk artifacts — the orchestrator never reads CONTEXT.md, RESEARCH.md, etc.
  It only verifies they exist via gate checks.

  Without this workflow, running 6 phase commands in one conversation would exhaust the
  context window by step 3-4 (each step consumes 30K-100K tokens).
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: [
      "--from: resume from specific step",
      "--dry-run: show pipeline table without executing (handled by command, not workflow)",
      "--full-pipeline: extend pipeline to 8 steps (verify + transition after execute)"
    ],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/ROADMAP.md (phase slug extraction only)",
      "Command specs at commands/sn/phase/*.md (paths only — agents read them)"
    ],
    pipeline: {
      start_index: "0 (default) or --from step index",
      phase_number: "N",
      phase_slug: "extracted from ROADMAP.md"
    }
  }

  RETURNS: {
    success: "PIPELINE_COMPLETE",
    failure: "PIPELINE_FAILED(step_index, step_name, reason)",
    aborted: "PIPELINE_ABORTED(step_index, step_name, completed_steps)"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-CONTEXT.md (step 0)",
    ".planning/phases/{N}-{slug}/{N}-RESEARCH.md (step 1)",
    ".planning/phases/{N}-{slug}/{N}-*-PLAN.md (step 2)",
    ".planning/phases/{N}-{slug}/{N}-HARDENED-PLAN.md (step 3)",
    ".planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md (step 4)",
    ".planning/phases/{N}-{slug}/{N}-SUMMARY.md (step 5)",
    ".planning/phases/{N}-{slug}/{N}-VERIFICATION.md (step 6, if --full-pipeline)",
    "Updated ROADMAP.md with phase status SHIPPED (step 7, if --full-pipeline)"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/ROADMAP.md (slug extraction only)"]
  PHASE:      []
  REFERENCES: []
  AGENTS:     []
  <!-- No agent specs loaded — each Task agent is self-contained.
       The orchestrator only needs the phase number and slug. -->
</context_load>

## <process>
  <!-- Session Learning: Reset — @specnode/references/session-learning.md -->
  <!-- YOLO pipeline is a phase boundary per SL-4.
       RESET .planning/session-learnings.json: new session_id, clear issues array.
       Preserve learned patterns from prior session for cross-session analysis. -->
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Pipeline Definition
  <!-- Condition: always -->

  1. RECEIVE: phase number (N), slug, start_index from command spec.

  2. DEFINE: Pipeline steps array:
     ```
     STEPS = [
       {
         index: 0,
         name: "discuss",
         command_spec: "commands/sn/phase/1-discuss.md",
         gate_pattern: "{N}-CONTEXT.md",
         yolo_instructions: "Pass --yolo flag. Auto-answer all 12 rounds of questioning. Do NOT use AskUserQuestion. Select answers based on project context, codebase analysis, and roadmap goals. Tag every decision [AUTO | confidence: HIGH/MEDIUM/LOW]."
       },
       {
         index: 1,
         name: "research",
         command_spec: "commands/sn/phase/3-research.md",
         gate_pattern: "{N}-RESEARCH.md",
         yolo_instructions: "If existing research found, overwrite it without asking. Do NOT use AskUserQuestion to confirm overwrite. Proceed directly with research."
       },
       {
         index: 2,
         name: "plan",
         command_spec: "commands/sn/phase/4-plan.md",
         gate_pattern: "{N}-*-PLAN.md",
         yolo_instructions: "Research already exists on disk — do NOT pass --skip-research. Auto-approve the plan without asking the user. If plan checker finds issues, auto-iterate to fix them (max 2 iterations). Do NOT use AskUserQuestion."
       },
       {
         index: 3,
         name: "assess",
         command_spec: "commands/sn/phase/5-assess-plan.md",
         gate_pattern: "{N}-HARDENED-PLAN.md",
         yolo_instructions: "Already fully autonomous — no user interaction in spec. Run the 5-check red-team audit and produce the hardened plan."
       },
       {
         index: 4,
         name: "freeze",
         command_spec: "commands/sn/phase/6-freeze-plan.md",
         gate_pattern: "{N}-PLAN-FROZEN.md",
         yolo_instructions: "Already fully autonomous — no user interaction in spec. Freeze the hardened plan into a deterministic machine specification."
       },
       {
         index: 5,
         name: "execute",
         command_spec: "commands/sn/phase/7-execute.md",
         gate_pattern: "{N}-SUMMARY.md",
         yolo_instructions: "If partial execution found (SUMMARY.md exists), auto-resume from last wave without asking. Auto-approve any deviations from plan. If a task fails, skip it and continue (skip-on-fail). Do NOT use AskUserQuestion for any decision. If git working tree is dirty, auto-stash."
       }
     ]

     If --full-pipeline flag is set, append to STEPS:
       {
         index: 6,
         name: "verify",
         command_spec: "commands/sn/phase/8-verify.md",
         gate_pattern: "{N}-VERIFICATION.md",
         yolo_instructions: "Auto-approve verification if all success criteria pass. If any HARD criterion fails, mark the phase as FAILED and return a clear error. Do NOT use AskUserQuestion. Treat WARN findings as acceptable (non-blocking). Write VERIFICATION.md with all results."
       },
       {
         index: 7,
         name: "transition",
         command_spec: "commands/sn/phase/9-transition.md",
         gate_pattern: "ROADMAP.md status updated",
         yolo_instructions: "Auto-approve transition. Update ROADMAP.md Progress table to show phase as SHIPPED with current date. Update STATE.md to advance active phase. Generate lessons. Do NOT use AskUserQuestion."
       }

     Set: max_step = --full-pipeline ? 7 : 5
     ```

  3. SET: completed_steps = [] (empty list, populated as steps complete)

  ### Phase B — Sequential Step Execution
  <!-- Condition: always -->
  <!-- Iteration: one iteration per step (sequential, start_index through 5) -->

  4. FOR EACH step S in STEPS[start_index..max_step] (sequential — each step must complete before next):

     <context_filter>
       CARRY_FORWARD: "phase number (N), slug, completed_steps list, step S definition"
       DISCARD: "Previous step's Task agent return message, command spec contents, artifact contents"
     </context_filter>

     a. DISPLAY: Step progress banner:
        ```
        ### Step {S.index}/5: {S.name}
        Running: {S.command_spec}
        Gate: {S.gate_pattern}
        ```

     b. SPAWN: ONE Task agent (subagent_type: "general-purpose") with prompt:
        ```
        You are executing a SpecNode phase command as part of an automated YOLO pipeline.

        ## Your Task
        Read and execute the command specification at `{S.command_spec}`.
        Follow all instructions in the <logic> section step by step.

        ## Phase Info
        - Phase number: {N}
        - Phase slug: {slug}
        - Arguments to pass: "{N} {step-specific-flags}"

        ## YOLO Overrides (MANDATORY)
        {S.yolo_instructions}

        ## Critical Rules
        1. Do NOT use AskUserQuestion — this is a YOLO pipeline, all decisions are automatic.
        2. Read the command spec FIRST, then follow its <logic> section exactly.
        3. Write all artifacts to `.planning/phases/{N}-{slug}/`.
        4. Commit your work as specified in the command spec.
        5. If you encounter an error you cannot resolve, return a clear error message.

        ## Prior Artifacts on Disk
        These artifacts already exist from previous pipeline steps (do not re-create them):
        {list completed_steps with their gate artifacts}
        ```

     c. GATE CHECK: After Task agent returns:
        ```bash
        ls .planning/phases/{N}-*/{S.gate_pattern} 2>/dev/null
        ```
        - IF artifact exists: PASS → add S.name to completed_steps, continue to next step.
        - IF artifact missing: FAIL → proceed to retry logic (step d).

     d. ON GATE FAILURE:
        - RETRY: Spawn the same Task agent ONE more time with the same prompt
          plus additional context: "Previous attempt failed to produce {S.gate_pattern}. Ensure this artifact is written."
        - GATE CHECK again after retry.
        - IF still missing: ASK_USER (this is the ONLY user interaction in the pipeline):
          "Step '{S.name}' failed to produce {S.gate_pattern} after 2 attempts."
          OPTIONS: [
            "Retry" → re-spawn agent (final attempt),
            "Skip" → mark step SKIPPED, continue to next step,
            "Abort" → RETURN PIPELINE_ABORTED(S.index, S.name, completed_steps)
          ]
        - IF user chooses "Retry": spawn agent one final time, gate check, if still fail → abort.
        - IF user chooses "Skip": add S.name + "(SKIPPED)" to completed_steps, continue.
        - IF user chooses "Abort": RETURN PIPELINE_ABORTED.

  ### Phase C — Finalization
  <!-- Condition: all steps complete (or skipped) -->

  <context_filter>
    CARRY_FORWARD: "phase number, slug, completed_steps with status"
    DISCARD: "All Task agent return messages, command spec contents"
  </context_filter>

  5. EVALUATE: Check completed_steps for any SKIPPED entries.
     - IF all steps completed (6 standard or 8 with --full-pipeline, no skips): RETURN PIPELINE_COMPLETE
     - IF any steps skipped: RETURN PIPELINE_COMPLETE with warnings about skipped steps
     - IF aborted: already returned in Phase B step d.

  6. RETURN result to command spec for final display.
  <!-- Session Learning: Update — @specnode/references/session-learning.md -->
  <!-- After agent return, check findings against session-learnings.json patterns.
       If match: increment occurrences, update last_seen per SL-PATTERN-1.
       If new: add entry with occurrences=1.
       Write updated session-learnings.json. -->

</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, 'yolo-pipeline', 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_NAME, 'running', step_index)"
  ON_STEP_COMPLETE:  "emit(RUN_ID, STEP_NAME, 'complete', gate_artifact)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_NAME, 'failed', error_reason)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, 'yolo-pipeline', 'complete', completed_steps)"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before each step Task agent spawn",
    payload: "{ agent_id: 'step-agent', model_tier: 'BALANCED', input_context_tokens, workflow: 'yolo-phase', phase, step_name }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each step Task agent return",
    payload: "{ agent_id: 'step-agent', status, duration_ms, output_tokens, artifacts, gate_artifact }",
    v3_action: "Orchestrator logs metrics, verifies gate artifact, routes to next step"
  }

  CHECKPOINT: {
    timing: "after each step gate check passes",
    payload: "{ workflow: 'yolo-phase', step_index, step_name, completed_steps, remaining_steps }",
    v3_action: "Orchestrator persists state for crash recovery, enables step-level resume"
  }
</orchestrator_hook>

## <error_protocol>
  STEP_FAILURE: {
    trigger: "Gate artifact missing after Task agent returns",
    action: "Retry once automatically → if still missing, ASK_USER (retry/skip/abort)",
    rollback: "Completed steps preserved. Failed step artifacts may be partial."
  }

  PIPELINE_ABORT: {
    trigger: "User chooses abort, or retry limit exhausted",
    action: "RETURN PIPELINE_ABORTED with completed_steps and --from resume command",
    rollback: "All completed step artifacts and commits preserved on disk."
  }

  CONTEXT_OVERFLOW: {
    trigger: "Orchestrator context approaching limit (should not happen with ~3K carry)",
    action: "Log warning, continue — Task agents have their own fresh context windows",
    rollback: "None — orchestrator state is minimal"
  }
</error_protocol>

## <success_criteria>
  - [ ] Each step ran in its own Task agent with isolated context
  - [ ] Orchestrator carried only phase number, slug, and completed_steps between steps
  - [ ] All 6 gate artifacts exist on disk (or marked SKIPPED)
  - [ ] No AskUserQuestion calls during normal pipeline flow (only on step failure)
  - [ ] Pipeline result (COMPLETE/FAILED/ABORTED) returned to command spec
  - [ ] Each step committed its own artifacts per its command spec
  - [ ] If --full-pipeline: verify step produces VERIFICATION.md
  - [ ] If --full-pipeline: transition step updates ROADMAP.md status to SHIPPED
  - [ ] Default (no flag): pipeline stops at execute (6 steps) — backward compatible
</success_criteria>
</output>
