---
name: yolo-milestone
version: 1.0.1
description: "Orchestrates milestone-level YOLO execution — wave-by-wave Phase YOLO spawning with human checkpoints"
triggered-by: sn:milestone-yolo
pulse: true
budget-sensitivity: high
agents: []
---

## <purpose>
  Execute all unshipped phases in a milestone by iterating through computed wave groups.
  For each wave, spawn parallel Task agents running `sn:phase-yolo --full-pipeline` per phase.
  After all agents in a wave complete, check gate artifacts (each phase must have SUMMARY.md
  indicating pipeline completion). If all gates pass, display wave summary and proceed to human
  checkpoint (unless --auto-approve). If any phase fails, halt the orchestrator with detailed
  error and resume instructions. The orchestrator carries only wave results, completed phases
  list, and phase assignments between waves (~3K tokens).
</purpose>

## <contract>
  RECEIVES: {
    arguments: "wave_result (WaveResult), model_assignments (PhaseModelAssignment[]), auto_approve (boolean), from_wave (number|undefined)",
    state: "@.planning/STATE.md",
    context: ["@.planning/ROADMAP.md (status check only)"]
  }
  RETURNS: {
    success: "MILESTONE_COMPLETE",
    failure: "MILESTONE_FAILED(wave_index, phase_number, reason)",
    aborted: "MILESTONE_ABORTED(wave_index, completed_phases)"
  }
</contract>

## <context_load>
  PROJECT:    ["@.planning/ROADMAP.md (status check only)"]
  PHASE:      []
  REFERENCES: []
  AGENTS:     []
</context_load>

## <process>
  <!-- Session Learning: Reset — @specnode/references/session-learning.md -->
  <!-- Milestone YOLO pipeline is a phase boundary per SL-4.
       RESET .planning/session-learnings.json: new session_id, clear issues array.
       Preserve learned patterns from prior session for cross-session analysis. -->
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Wave Iteration Setup

  1. RECEIVE: wave_result, model_assignments, auto_approve, from_wave
  2. SET: completed_phases = [] (populated as phases ship)
  3. SET: start_wave = from_wave ?? 0

  ### Phase B — Wave Execution Loop

  4. FOR EACH wave W in wave_result.waves[start_wave..end] (sequential — wave N+1 waits for wave N):

     <context_filter>
       CARRY_FORWARD: "wave_result structure, completed_phases list, current wave index, model_assignments"
       DISCARD: "Previous wave's Task agent return messages, phase artifact contents"
       [H:C4-4] TOKEN_BUDGET: "~1200 tokens for 8-phase milestone: wave_result (~800), completed_phases (~160), wave index (1), model_assignments (~240)"
     </context_filter>

     a. DISPLAY: Wave progress banner:
        "### Wave {W.index + 1}/{wave_result.totalWaves} ({W.phases.length} phases)"
        List each phase with its model assignment.

     b. FOR EACH phase P in W.phases (PARALLEL — spawn all Task agents simultaneously):

        [H:C4-5] DETERMINE slug: scan directory with `ls -d .planning/phases/{P.number}-*/ 2>/dev/null` and extract slug from directory name pattern `{N}-{slug}`.

        SPAWN: Task agent with prompt:
        ```
        You are executing a SpecNode phase command as part of an automated YOLO pipeline.

        ## Your Task
        Read and execute the command specification at `commands/sn/phase/10-yolo.md`.
        Follow all instructions in the <logic> section step by step.

        ## Phase Info
        - Phase number: {P.number}
        - Phase slug: {slug from directory scan}
        - Arguments to pass: "{P.number} --full-pipeline"

        ## YOLO Overrides (MANDATORY)
        This is a milestone YOLO pipeline. Run the FULL 8-step pipeline (discuss through transition).
        The --full-pipeline flag activates verify (step 6) and transition (step 7) after execute.
        Do NOT use AskUserQuestion for any decision — all decisions are automatic.
        If a step fails after retry, mark the phase as FAILED and return.

        ## Critical Rules
        1. Do NOT use AskUserQuestion — this is a YOLO pipeline.
        2. Read commands/sn/phase/10-yolo.md FIRST, then follow its <logic> section.
        3. Write all artifacts to .planning/phases/{P.number}-{slug}/.
        4. Commit work as specified in each step's command spec.
        5. The final gate artifact is updated ROADMAP.md with phase status SHIPPED.
        ```

     c. WAIT: All Task agents in wave W complete (or fail).

     d. GATE CHECK: For each phase P in W.phases:
        - Check: `ls .planning/phases/{P.number}-*/{P.number}-SUMMARY.md 2>/dev/null`
        - If SUMMARY.md exists: phase pipeline completed (at minimum through execute)
        - Additionally check STATE.md for SHIPPED status of phase P [H:C3-1]
        - Track: passed_phases, failed_phases

     e. EVALUATE wave result:
        - IF all phases passed: add all to completed_phases, continue.
        - IF any phase failed:
          RETURN MILESTONE_FAILED(W.index, failed_phase_numbers, reasons)
          Display: which phases failed, which succeeded, completed waves, resume instructions.

     f. HUMAN CHECKPOINT (unless auto_approve):
        Display:
        ```
        ## Wave {W.index + 1}/{totalWaves} Complete

        | Phase | Status | Steps |
        |-------|--------|-------|
        | {P.number}: {P.name} | SHIPPED | 8/8 |

        Next wave: Wave {W.index + 2} ({next_wave_phases})

        [Continue to next wave?] (Y/n/abort)
        ```
        - If user approves or auto_approve: continue to next wave.
        - If user aborts: RETURN MILESTONE_ABORTED(W.index, completed_phases).

  ### Phase C — Completion

  5. All waves complete.
  6. RETURN MILESTONE_COMPLETE
  <!-- Session Learning: Update — @specnode/references/session-learning.md -->
  <!-- After agent return, check findings against session-learnings.json patterns.
       If match: increment occurrences, update last_seen per SL-PATTERN-1.
       If new: add entry with occurrences=1.
       Write updated session-learnings.json. -->

</process>

## <telemetry_hooks>
  ON_MILESTONE_START:    "emit(RUN_ID, 'yolo-milestone', 'started', timestamp)"
  ON_WAVE_START:         "emit(RUN_ID, 'wave', 'started', wave_index)"
  ON_PHASE_DISPATCH:     "emit(RUN_ID, 'phase-dispatch', 'spawned', phase_number, model)"
  ON_WAVE_COMPLETE:      "emit(RUN_ID, 'wave', 'complete', wave_index, passed_count, failed_count)"
  ON_MILESTONE_COMPLETE: "emit(RUN_ID, 'yolo-milestone', 'complete', total_phases, total_waves)"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before each phase YOLO agent spawn",
    payload: "{ agent_id: 'yolo-phase-agent', model_tier: 'BALANCED', input_context_tokens, workflow: 'yolo-milestone', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each phase YOLO agent return",
    payload: "{ agent_id: 'yolo-phase-agent', status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, updates wave progress, routes to next phase"
  }

  CHECKPOINT: {
    timing: "after each wave completion",
    payload: "{ workflow: 'yolo-milestone', wave_index, completed_phases, remaining_phases }",
    v3_action: "Orchestrator persists state for crash recovery, enables wave-level resume"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_FAILURE: {
    trigger: "Phase YOLO agent reports failure or gate artifact missing",
    action: "HALT orchestrator. Report failed phase, wave, reason. Provide resume instructions.",
    rollback: "None — completed phases remain shipped. Failed phase artifacts preserved."
  }
  WAVE_FAILURE: {
    trigger: "One or more phases in a wave failed",
    action: "HALT orchestrator after collecting all wave results. Do not start next wave.",
    rollback: "None — completed work preserved."
  }
  USER_ABORT: {
    trigger: "User chooses abort at human checkpoint",
    action: "RETURN MILESTONE_ABORTED. Display completed phases and resume command.",
    rollback: "None — all completed work preserved."
  }
  ROADMAP_STALE: {
    trigger: "Transition step completed but ROADMAP.md Progress table was not updated [H:C3-1]",
    action: "Check STATE.md for SHIPPED status as fallback. If STATE.md shows SHIPPED but ROADMAP.md does not, warn but treat phase as complete. Log: 'Phase {N} SHIPPED in STATE.md but ROADMAP.md Progress table not updated — manual update recommended.'",
    rollback: "None."
  }
</error_protocol>

## <success_criteria>
  - [ ] Each wave's phases spawned as parallel Task agents with isolated context
  - [ ] Wave N+1 did not start until all wave N phases completed
  - [ ] Human checkpoint displayed between each wave (unless --auto-approve)
  - [ ] On phase failure: orchestrator halted with clear error and resume instructions
  - [ ] On user abort: completed work preserved, resume command displayed
  - [ ] Orchestrator context stayed under ~5K tokens between waves
  - [ ] Model assignments logged per phase
  - [ ] [H:C3-1] Gate check uses STATE.md as fallback if ROADMAP.md not updated
  - [ ] [H:C3-2] Parallel agents in same wave do NOT concurrently write to ROADMAP.md
</success_criteria>
