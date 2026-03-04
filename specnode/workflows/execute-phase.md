---
name: execute-phase
version: 2.1.0
description: "Orchestrates wave-by-wave phase execution with checkpoints, deviation handling, atomic commits, and v2.0.0 revision loop (verify -> auto-fix -> re-verify, max 2 cycles)"
triggered-by: sn:phase:execute
pulse: true
budget-sensitivity: high
agents:
  - sn-executor
  - sn-verifier
---

## <purpose>
  Execute a planned phase by implementing each wave sequentially, with tasks within waves running in parallel. Checkpoint after every wave so that crashes or failures can recover from the last completed wave boundary. Without this workflow, execution would be a single monolithic operation with no rollback capability.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: [
      "--dry-run: show execution plan without making changes",
      "--revision-loop: enable post-execution revision loop (default: true)",
      "--yolo: pass yolo_mode=true to verify-work.md for autonomous revision"
    ],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/PROJECT.md",
      "@.planning/ROADMAP.md",
      "@.planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md (preferred)",
      "@.planning/phases/{N}-{slug}/{N}-HARDENED-PLAN.md (fallback)",
      "@.planning/phases/{N}-{slug}/{N}-*-PLAN.md (mini plans fallback)",
      "@.planning/phases/{N}-{slug}/{N}-PLAN.md (single plan fallback)"
    ],
    inheritance: "Project constraints + phase-specific constraints from PLAN.md"
  }

  RETURNS: {
    success: "COMPLETED",
    failure: "FAILED(wave, task, reason)",
    drift: "DEVIATION(details)",
    partial: "CHECKPOINT(wave, status)",
    revision_failed: "FAILED(revision, reason)"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-SUMMARY.md",
    "All files specified in {N}-PLAN.md tasks",
    "Git commits for each revision cycle fix (if revision loop triggers)"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-PLAN.md"]
  REFERENCES: ["@specnode/references/git-integration.md", "@specnode/references/checkpoints.md", "@specnode/references/conflict-resolution.md"]
  AGENTS:     ["@agents/sn-executor.md", "@agents/sn-verifier.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Pre-Flight
  <!-- Condition: always -->

  1. READ: Source plan using priority cascade from command spec (frozen → hardened → mini plans → single).
     For multi-plan sources, parse wave assignments from `wave:` frontmatter or `## Wave N:` headings.
     Build a wave map: `Map<waveNumber, miniPlan[]>` grouping plans that share a wave value.

  2. VALIDATE: Working tree is clean (per GIT-4).
     - IF dirty: ASK_USER "Stash uncommitted changes?" per GIT-7
     - IF user declines: RETURN FAILED(pre-flight, "Dirty working tree")

  3. BRANCH:
     - IF --dry-run: display wave/task breakdown, RETURN COMPLETED (no execution)
     - IF resuming: READ STATE.md for last completed wave, skip to that wave + 1
     - ELSE: start from wave 1

  ### Phase B — Wave Execution
  <!-- Condition: always -->
  <!-- Iteration: one iteration per wave (sequential) -->

  4. FOR EACH wave W (sequential — wave 1 must complete before wave 2 starts):
     <context_filter>
       CARRY_FORWARD: "Wave {W} mini plan tasks, PROJECT.md constraints, cumulative file list"
       DISCARD: "Previous wave executor logs, intermediate build output"
     </context_filter>

     a. IDENTIFY: All mini plans assigned to wave W from the wave map.

     b. SPAWN: ONE @agents/sn-executor.md PER mini plan in wave W, ALL CONCURRENTLY.
        Use Task tool with multiple parallel calls in a single message.
        For waves with multiple mini plans, use `isolation: "worktree"` per agent
        to prevent file conflicts between parallel agents.

        PER AGENT:
          MODEL: balanced
          INPUT: {
            objective: "Execute mini plan {P} tasks for phase {N} wave {W}",
            files_to_read: ["{source plan or frozen spec section}", ".planning/PROJECT.md"],
            constraints: "from inheritance",
            tasks: "{mini plan P task list}"
          }

        Examples:
          Wave 1 with Plan 01 + Plan 02 → 2 agents spawned simultaneously
          Wave 2 with Plan 03 only → 1 agent spawned
          Wave 3 with Plan 04 only → 1 agent spawned

        AWAIT: ALL agents complete → WAVE_COMPLETE | ANY agent fails → TASK_FAILED

     c. IF worktrees used: merge all worktree branches into main working tree.

     b. BRANCH:
        - IF TASK_FAILED:
          ASK_USER: "Task T{id} failed: {reason}. How to proceed?"
          OPTIONS: [
            "Retry" → re-spawn executor for failed task,
            "Debug" → RETURN FAILED(wave W, T{id}, reason),
            "Skip" → mark task SKIPPED, continue,
            "Abort" → RETURN FAILED(wave W, T{id}, "User aborted")
          ]
        - IF WAVE_COMPLETE: continue to checkpoint

     c. COMMIT: Wave {W} files + STATE.md
        MESSAGE: "feat(phase-{N}): wave {W} — {wave_summary}"

     d. WRITE: Update STATE.md with wave {W} checkpoint (wave number, task statuses, timestamp).

  ### Phase D — Revision Loop
  <!-- Condition: revision_loop flag is true (default: true) -->
  <!-- Iteration: max 2 cycles (revision_cycle counter) -->
  <context_filter>
    CARRY_FORWARD: "Phase number, slug, completed wave list, PLAN.md reference, yolo_mode flag"
    DISCARD: "Wave execution logs, intermediate build output"
  </context_filter>

  5. SET: revision_cycle = 0

  6. ITERATION: (max 2 cycles)
     a. INVOKE: @specnode/workflows/verify-work.md
        INPUT: {
          arguments: "phase {N}",
          flags: { yolo: yolo_mode },
          state: "@.planning/STATE.md",
          context: ["{N}-PLAN.md", "{N}-SUMMARY.md (preliminary)", ".planning/REQUIREMENTS.md"]
        }
        AWAIT: VERIFIED | NEEDS_REVISION | NEEDS_FIXES | FAILED

     b. BRANCH:
        - IF VERIFIED:
          BREAK — proceed to Phase E (finalization)

        - IF NEEDS_REVISION(auto_fixable_list, manual_list):
          IF revision_cycle >= 2:
            — Max cycles reached. Merge remaining auto_fixable into manual_list.
            — Record all manual items as known issues in SUMMARY.md.
            — BREAK — proceed to Phase E.

          revision_cycle += 1

          c. SPAWN: @agents/sn-executor.md
             MODEL: balanced
             INPUT: {
               objective: "Targeted fixes for phase {N} — revision cycle {revision_cycle}",
               files_to_read: ["{N}-PLAN.md", ".planning/PROJECT.md"],
               feedback: "Fix the following specific issues. Each has a file path, issue description, and fix type. Only fix the listed issues — do not modify anything else.",
               constraints: "Revision scope: only the listed files. No architectural changes. No new features.",
               tasks: [
                 {
                   id: "fix-{i}",
                   file_path: "{from auto_fixable_list[i].file_path}",
                   issue: "{from auto_fixable_list[i].issue_description}",
                   fix_type: "{from auto_fixable_list[i].fix_type}",
                   evidence: "{from auto_fixable_list[i].evidence}"
                 }
               ]
             }
             AWAIT: WAVE_COMPLETE | TASK_FAILED

          d. IF WAVE_COMPLETE:
             COMMIT: "fix(phase-{N}): revision cycle {revision_cycle} — {fix_count} issues fixed"
             CONTINUE to step 6.a (re-verify)

          e. IF TASK_FAILED:
             Record failure. Move failed items from auto_fixable to manual_list.
             IF remaining auto_fixable items exist and revision_cycle < 2:
               CONTINUE to step 6.a (re-verify remaining)
             ELSE:
               BREAK — proceed to Phase E with manual_list as known issues

        - IF NEEDS_FIXES (legacy — interactive mode):
          — Treat as manual_list. In YOLO mode: record as known issues. BREAK.

        - IF FAILED:
          — RETURN FAILED(revision, "Verification failed: {reason}")

  ### Phase D.5 — Security Gate (Optional, Pro)
  <!-- Condition: security_gate flag is true AND packages/pro is available -->
  <!-- This is a Pro-only feature. Core has no dependency on packages/pro.
       When security_gate is enabled:

       1. INVOKE: @packages/pro/workflows/security-gate.md
          INPUT: {
            arguments: "phase {N}",
            state: "@.planning/STATE.md",
            context: ["{N}-PLAN.md", "{N}-SUMMARY.md (preliminary)", "modified file list from git diff"]
          }
          AWAIT: SECURITY_PASS | SECURITY_BLOCKED | SECURITY_FAILED

       2. BRANCH:
          - IF SECURITY_PASS: Continue to Phase E (finalization)
          - IF SECURITY_BLOCKED:
            Record security findings in SUMMARY.md under ## Security Audit section.
            RETURN FAILED(security-gate, "Security audit BLOCKED — {finding_count} CRITICAL/HIGH findings")
          - IF SECURITY_FAILED:
            Log warning. Continue to Phase E (security gate failure is non-fatal to pipeline).

       When security_gate is NOT enabled or Pro is not available:
       Skip silently. No warning, no error. This is the default behavior.

       Activation: Set security_gate: true in workflow invocation flags.
       Pro detection: Check if packages/pro/workflows/security-gate.md exists.
  -->

  ### Phase E — Finalization
  <!-- Condition: all waves complete (and revision loop complete or skipped) -->
  <context_filter>
    CARRY_FORWARD: "Cumulative file change list, PLAN.md summary, wave commit history, revision history (if applicable)"
    DISCARD: "All executor agent logs, per-wave intermediate state, revision loop logs"
  </context_filter>

  7. WRITE: {N}-SUMMARY.md with:
     - Wave commit history
     - Files created/modified per wave
     - Delivery manifest
     - Total task/wave counts
     - Revision History (if revision_cycle > 0):
       ```markdown
       ## Revision History
       | Cycle | Issues Found | Issues Fixed | Remaining |
       |-------|-------------|-------------|-----------|
       | 1 | {count} | {count} | {count} |
       | 2 | {count} | {count} | {count} |
       ```

  8. COMMIT: {N}-SUMMARY.md + final STATE.md update
     MESSAGE: "feat(phase-{N}): execution complete — {total_tasks} tasks across {total_waves} waves"

  9. RETURN COMPLETED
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
    timing: "before Phase B step 4b SPAWN sn-executor per wave, before Phase D step 6a INVOKE verify-work, before Phase D step 6c SPAWN sn-executor (revision)",
    payload: "{ agent_id, model_tier: 'BALANCED', input_context_tokens, workflow: 'execute-phase', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each SPAWN/INVOKE AWAIT resolution",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step or revision, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after each wave completion (Phase B step 4d), after Phase D verification",
    payload: "{ workflow: 'execute-phase', phase_step: 'wave-{W}', completed_steps, wave_count }",
    v3_action: "Orchestrator persists state for crash recovery"
  }

  REVISION_TRIGGER: {
    timing: "Phase D step 6b BRANCH on NEEDS_REVISION",
    payload: "{ workflow: 'execute-phase', revision_cycle, max_cycles: 2, trigger_reason: 'NEEDS_REVISION', auto_fixable_count, manual_count }",
    v3_action: "Orchestrator may override revision decision based on budget/quality policy"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Dirty tree and user declines stash",
    action: "RETURN FAILED(pre-flight, 'Dirty working tree')",
    rollback: "None — nothing started"
  }

  PHASE_B_FAILURE: {
    trigger: "Task fails and user chooses Debug or Abort",
    action: "RETURN FAILED(wave, task, reason) — include completed waves in STATE.md",
    rollback: "Completed wave commits preserved. In-progress wave changes discarded."
  }

  PHASE_B_DEVIATION: {
    trigger: "Executor detects plan assumption is wrong",
    action: "ASK_USER for guidance. If unresolvable: RETURN DEVIATION(details)",
    rollback: "Completed waves preserved. Current wave discarded."
  }

  PHASE_D_FAILURE: {
    trigger: "Revision cycle executor fails or verification fails after max cycles",
    action: "Record remaining issues as known. Proceed to finalization with issues documented in SUMMARY.md. RETURN COMPLETED (with warnings) unless verification returned FAILED.",
    rollback: "All revision cycle commits preserved. No rollback of successful fixes."
  }

  GLOBAL_TIMEOUT: {
    trigger: "Execution exceeds time limit",
    action: "Checkpoint current wave. RETURN CHECKPOINT(wave, 'timeout')",
    rollback: "Preserve all completed wave commits. Resume from checkpoint."
  }
</error_protocol>

## <success_criteria>
  - [ ] All waves executed with atomic commits
  - [ ] STATE.md updated with checkpoint after every wave
  - [ ] {N}-SUMMARY.md exists with delivery manifest
  - [ ] All PLAN.md tasks accounted for (DONE, SKIPPED, or FAILED)
  - [ ] No unplanned files created outside of plan scope
  - [ ] Return value matches declared RETURNS
  - [ ] If revision_loop enabled: at least 1 verification pass completed
  - [ ] If revision cycles occurred: SUMMARY.md includes ## Revision History
  - [ ] Max 2 revision cycles enforced (no infinite loops)
</success_criteria>
