---
name: execute-phase
version: 1.1.0
description: "Orchestrates wave-by-wave phase execution with checkpoints, deviation handling, and atomic commits"
triggered-by: sn:phase:execute
pulse: true
budget-sensitivity: high
agents:
  - sn-executor
---

## <purpose>
  Execute a planned phase by implementing each wave sequentially, with tasks within waves running in parallel. Checkpoint after every wave so that crashes or failures can recover from the last completed wave boundary. Without this workflow, execution would be a single monolithic operation with no rollback capability.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: ["--dry-run: show execution plan without making changes"],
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
    partial: "CHECKPOINT(wave, status)"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-SUMMARY.md",
    "All files specified in {N}-PLAN.md tasks"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-PLAN.md"]
  REFERENCES: ["@specnode/references/git-integration.md", "@specnode/references/checkpoints.md"]
  AGENTS:     ["@agents/sn-executor.md"]
</context_load>

## <process>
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

  ### Phase C — Finalization
  <!-- Condition: all waves complete -->
  <context_filter>
    CARRY_FORWARD: "Cumulative file change list, PLAN.md summary, wave commit history"
    DISCARD: "All executor agent logs, per-wave intermediate state"
  </context_filter>

  5. WRITE: {N}-SUMMARY.md with:
     - Wave commit history
     - Files created/modified per wave
     - Delivery manifest
     - Total task/wave counts

  6. COMMIT: {N}-SUMMARY.md + final STATE.md update
     MESSAGE: "feat(phase-{N}): execution complete — {total_tasks} tasks across {total_waves} waves"

  7. RETURN COMPLETED
</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', drift_score)"
</telemetry_hooks>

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
</success_criteria>
