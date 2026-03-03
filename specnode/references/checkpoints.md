---
name: checkpoints
version: 1.0.0
description: "Execution state persistence, wave checkpoint protocol, and failure recovery for SN phase execution"
domain: checkpoints
authority: "Execution state persistence, checkpoint timing, and recovery strategies"
token-estimate: 1100
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Wave checkpoint persistence protocol",
    "Failure handling and stop-on-FAIL behavior",
    "Deviation detection and user approval flow",
    "Partial execution recovery (resume vs restart)",
    "Task parallelism vs wave sequentiality"
  ]
  DOES_NOT_COVER: [
    "Git commit mechanics during checkpoints (see git-integration reference)",
    "Verification of completed phases (see verification-patterns reference)",
    "STATE.md file format or schema"
  ]
  CONSULT_WHEN: "Phase execution needs to persist progress, recover from interruption, or handle task failure."
</scope>

## <rules>
  ### CHECKPOINT-1: A checkpoint MUST be written to STATE.md after EVERY completed wave
  **Rationale:** Waves are the atomic unit of execution. If the session crashes mid-phase, the last checkpoint tells `sn:session:resume` exactly which wave to restart from. Missing checkpoints mean lost progress.

  ### CHECKPOINT-2: A FAILED task stops execution immediately — do not proceed to the next wave
  **Rationale:** Waves are sequential because later waves depend on earlier outputs. A failed task in wave 2 means wave 3's inputs may be invalid. Continuing creates compounding errors.

  ### CHECKPOINT-3: Deviation from PLAN.md requires explicit user approval before continuing
  **Rationale:** Plans are contracts. If execution discovers the plan is wrong (missing dependency, incorrect assumption), the executor must surface the deviation and let the user decide: adjust plan, skip task, or abort.

  ### CHECKPOINT-4: Tasks within a wave MAY execute in parallel; waves MUST execute sequentially
  **Rationale:** Tasks in the same wave are defined as independent (no intra-wave dependencies). Waves are ordered by dependency. Parallel tasks speed execution; sequential waves preserve correctness.

  ### CHECKPOINT-5: Checkpoint data includes wave number, task statuses, and timestamp
  **Rationale:** Wave number enables resume. Task statuses (DONE/FAILED/SKIPPED) enable partial-wave recovery. Timestamp enables session duration tracking and stale-checkpoint detection.

  ### CHECKPOINT-6: On resume, present the user with recovery options — never auto-resume silently
  **Rationale:** The user may want to restart from scratch (if context changed), resume from last checkpoint (normal case), or abort entirely. Silent auto-resume removes user agency.
</rules>

## <patterns>
  ### CHECKPOINT-PATTERN-1: Wave Checkpoint Flow
  **Trigger:** A wave completes (all tasks in the wave are DONE or SKIPPED).
  **Steps:**
  1. Update STATE.md with completed wave number, per-task statuses, and current timestamp.
  2. Stage STATE.md and all wave output files via specific `git add`.
  3. Commit with wave-atomic message per git-integration conventions.
  4. Proceed to next wave, or finalize if this was the last wave.
  **Outcome:** Persistent checkpoint that enables exact resume from this wave boundary.

  ### CHECKPOINT-PATTERN-2: Partial Execution Recovery
  **Trigger:** `sn:session:resume` detects a STATE.md with incomplete execution (not all waves done).
  **Steps:**
  1. Read STATE.md to determine last completed wave and task statuses.
  2. Present recovery options to user: resume from next wave, restart from wave 1, or abort.
  3. If resume: load PLAN.md, skip completed waves, begin from next wave.
  4. If restart: reset STATE.md, begin from wave 1 (prior wave commits remain in git history).
  **Outcome:** Execution continues from user-chosen recovery point with full context restored.

  ### CHECKPOINT-PATTERN-3: Failure Recovery Options
  **Trigger:** A task within a wave fails (per CHECKPOINT-2, execution stops).
  **Steps:**
  1. Record FAILED status for the task in STATE.md.
  2. Present failure recovery options to user:
     - **Retry**: Re-attempt the failed task with same inputs.
     - **Debug**: Enter `sn:session:debug` to investigate the failure.
     - **Manual**: User fixes the issue manually, then marks task DONE.
     - **Abort**: Stop execution entirely, preserve current checkpoint.
  3. On successful recovery, update task status and continue wave.
  **Outcome:** User-directed recovery with no silent failures or skipped work.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/phase/7-execute.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules CHECKPOINT-1 through CHECKPOINT-6, all patterns for execution state management"
    }
  ]
</consumers>
