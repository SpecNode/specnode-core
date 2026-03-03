---
name: sn:phase-yolo
cli: sn phase yolo
version: 1.0.0
description: Fire-and-forget phase pipeline — runs discuss through execute with Task agent isolation
scope: PHASE
argument-hint: "<phase-number> [--from=<step>] [--dry-run] [--full-pipeline]"
argument-instructions: |
  First argument is the phase number (integer or decimal like 5.1).
  --from=<step> resumes pipeline from a specific step (discuss/research/plan/assess/freeze/execute).
  --dry-run displays the pipeline table without executing any steps.
  --full-pipeline extends the pipeline to 8 steps (adds verify and transition after execute). Used by milestone orchestrator.
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
---

## <intent>
  Run the full phase pipeline (discuss → research → plan → assess → freeze → execute)
  automatically in one invocation. Each step runs in its own Task agent with a fresh
  context window, preventing context exhaustion. The orchestrator carries only ~3K tokens
  between steps (phase number, slug, step status). All substance transfers via disk
  artifacts — the orchestrator never reads CONTEXT.md, RESEARCH.md, etc. It only
  verifies they exist.

  This is YOLO mode for the entire pipeline: no user confirmations, no approval gates,
  no AskUserQuestion. Every step auto-proceeds with sensible defaults.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: FASTEST
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: [
    "@.specnode/project/constraints.json"
  ]
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/yolo-phase.md"
  ]
  TEMPLATES: []
  REFERENCES: []
  <!-- No additional templates or references needed.
       Each spawned Task agent reads its own command spec directly. -->
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--from", description: "Resume pipeline from a specific step (discuss/research/plan/assess/freeze/execute)" },
    { flag: "--dry-run", description: "Display pipeline table without executing any steps" },
    { flag: "--full-pipeline", description: "Extend pipeline to include verify (step 6) and transition (step 7) after execute" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Validation

  1. Parse $ARGUMENTS to extract phase number and flags.
     If no phase number provided: "Usage: `/sn:phase-yolo <number> [--from=<step>] [--dry-run]`" — exit.
     Parse `--from=<step>` if present (valid values: discuss, research, plan, assess, freeze, execute).
     Parse `--dry-run` if present.

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/ROADMAP.md` and verify phase number exists.
     If not found: "Phase {N} not in roadmap." — exit.

  4. Extract phase slug from ROADMAP.md (e.g., `user-manual-basic`).

  5. Define the pipeline — 6 steps in execution order:

     | # | Step | Command Spec | Gate Artifact | YOLO Overrides |
     |---|------|-------------|---------------|----------------|
     | 0 | discuss | `commands/sn/phase/1-discuss.md` | `{N}-CONTEXT.md` | `--yolo` flag (auto-answer all rounds) |
     | 1 | research | `commands/sn/phase/3-research.md` | `{N}-RESEARCH.md` | Overwrite existing without asking |
     | 2 | plan | `commands/sn/phase/4-plan.md` | `{N}-*-PLAN.md` or `{N}-PLAN.md` | `--skip-research` flag not used (research exists), auto-approve plan, auto-iterate on checker |
     | 3 | assess | `commands/sn/phase/5-assess-plan.md` | `{N}-HARDENED-PLAN.md` | Already fully autonomous (no user interaction in spec) |
     | 4 | freeze | `commands/sn/phase/6-freeze-plan.md` | `{N}-PLAN-FROZEN.md` | Already fully autonomous (no user interaction in spec) |
     | 5 | execute | `commands/sn/phase/7-execute.md` | `{N}-SUMMARY.md` | Auto-restart partial, auto-approve deviations, skip-on-fail for tasks |

     If `--full-pipeline` flag is set, append 2 additional steps:

     | # | Step | Command Spec | Gate Artifact | YOLO Overrides |
     |---|------|-------------|---------------|----------------|
     | 6 | verify | `commands/sn/phase/8-verify.md` | `{N}-VERIFICATION.md` | Auto-approve if all criteria pass. Fail the phase if any hard criteria fail. Do NOT use AskUserQuestion. |
     | 7 | transition | `commands/sn/phase/9-transition.md` | Updated ROADMAP.md status | Auto-approve transition. Do NOT use AskUserQuestion. Mark phase SHIPPED in ROADMAP.md and STATE.md. |

  6. If `--from` is set:
     - Map step name to index (discuss=0, research=1, plan=2, assess=3, freeze=4, execute=5, verify=6, transition=7).
       Note: verify and transition indices only valid when `--full-pipeline` is set.
     - For each step BEFORE the `--from` step, verify its gate artifact exists:
       ```bash
       ls .planning/phases/{N}-*/{gate_artifact} 2>/dev/null
       ```
       If any prerequisite artifact is missing:
       "Cannot resume from '{step}' — missing prerequisite: {artifact}. Run without `--from` or fix the gap."
       — exit.
     - Set start_index to the `--from` step index.
     Otherwise: start_index = 0.

  7. If `--dry-run`:
     Display pipeline table:
     ```
     ## YOLO Pipeline: Phase {N} — {slug}

     | # | Step     | Command                | Artifact              | Status    |
     |---|----------|------------------------|-----------------------|-----------|
     | 0 | discuss  | sn:phase-discuss --yolo | {N}-CONTEXT.md       | {status}  |
     | 1 | research | sn:phase-research      | {N}-RESEARCH.md      | {status}  |
     | 2 | plan     | sn:phase-plan          | {N}-*-PLAN.md        | {status}  |
     | 3 | assess   | sn:phase-assess-plan   | {N}-HARDENED-PLAN.md | {status}  |
     | 4 | freeze   | sn:phase-freeze-plan   | {N}-PLAN-FROZEN.md   | {status}  |
     | 5 | execute  | sn:phase-execute       | {N}-SUMMARY.md       | {status}  |

     If --full-pipeline:
     | 6 | verify     | sn:phase-verify    | {N}-VERIFICATION.md  | {status}  |
     | 7 | transition | sn:phase-transition | ROADMAP.md updated   | {status}  |

     Status: {PENDING | EXISTING (artifact found) | SKIP (before --from)}
     Budget: $4.90 (6-step) or $6.50 (8-step with --full-pipeline)

     Dry run complete. Run without `--dry-run` to execute.
     ```
     — exit.

  ### Workflow Delegation

  8. DELEGATE: @specnode/workflows/yolo-phase.md
     <!-- Workflow handles sequential step execution with Task agent isolation:

          For each step S (from start_index through 5, sequential):

            SPAWN: One general-purpose Task agent with:
              - Direct path to command spec (not skill file)
              - Phase number and slug
              - YOLO override instructions per step
              - List of prior artifacts on disk (for context, not to read)

            GATE CHECK: After agent returns:
              - ls {gate_pattern} — artifact exists? PASS.
              - Missing? FAIL → retry once → ask user (retry/skip/abort)

            CONTEXT FILTER between steps:
              - Carry forward: phase number, slug, completed steps list
              - Discard: agent return messages, command spec contents

          Returns: PIPELINE_COMPLETE | PIPELINE_FAILED(step, reason) | PIPELINE_ABORTED -->

  ### Frozen Steps — Post-Pipeline

  9. If `PIPELINE_COMPLETE`:
     Display completion summary:
     ```
     ## YOLO Pipeline Complete: Phase {N} — {slug}

     | # | Step     | Duration | Artifact              | Status |
     |---|----------|----------|-----------------------|--------|
     | 0 | discuss  | {time}   | {N}-CONTEXT.md       | DONE   |
     | 1 | research | {time}   | {N}-RESEARCH.md      | DONE   |
     | 2 | plan     | {time}   | {N}-*-PLAN.md        | DONE   |
     | 3 | assess   | {time}   | {N}-HARDENED-PLAN.md | DONE   |
     | 4 | freeze   | {time}   | {N}-PLAN-FROZEN.md   | DONE   |
     | 5 | execute  | {time}   | {N}-SUMMARY.md       | DONE   |

     If --full-pipeline:
     | 6 | verify     | {time}   | {N}-VERIFICATION.md  | DONE   |
     | 7 | transition | {time}   | ROADMAP.md updated   | DONE   |

     If --full-pipeline:
       All 8 steps completed. Phase {N} is fully executed and SHIPPED.
     Else:
       All 6 steps completed. Phase {N} is fully executed.
       → Run `/sn:phase-verify {N}` to validate the implementation.
       → Run `/sn:phase-transition {N}` to mark as SHIPPED.
     ```

  10. If `PIPELINE_FAILED(step, reason)`:
      Display failure with resume instructions:
      ```
      ## YOLO Pipeline Failed: Phase {N} — {slug}

      Failed at step: {step} ({step_name})
      Reason: {reason}

      Completed steps: {list of completed step names}
      Resume command: `/sn:phase-yolo {N} --from={failed_step_name}`
      ```

  11. If `PIPELINE_ABORTED`:
      Display abort summary with completed work:
      ```
      ## YOLO Pipeline Aborted: Phase {N} — {slug}

      Aborted by user at step: {step_name}
      Completed steps: {list}
      Artifacts on disk: {list of existing artifacts}

      Resume: `/sn:phase-yolo {N} --from={next_step_name}`
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} fully executed through automated pipeline"
  ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-CONTEXT.md",
    ".planning/phases/{N}-{slug}/{N}-RESEARCH.md",
    ".planning/phases/{N}-{slug}/{N}-*-PLAN.md",
    ".planning/phases/{N}-{slug}/{N}-HARDENED-PLAN.md",
    ".planning/phases/{N}-{slug}/{N}-PLAN-FROZEN.md",
    ".planning/phases/{N}-{slug}/{N}-SUMMARY.md",
    ".planning/phases/{N}-{slug}/{N}-VERIFICATION.md (if --full-pipeline)"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase-verify validates the implementation, then sn:phase-transition marks SHIPPED"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.80
  VALIDATION: [
    "All 6 gate artifacts exist on disk (or --from subset). If --full-pipeline: 8 gate artifacts exist (6 standard + VERIFICATION.md + ROADMAP.md status)",
    "Each step ran in its own Task agent with isolated context",
    "Orchestrator context stayed under ~5K tokens between steps",
    "No AskUserQuestion calls during pipeline (except step failure recovery)",
    "Pipeline completion or failure summary displayed to user"
  ]
  ALTERNATIVES: []
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER with --from resume instruction"
</gate>

## <budget>
  ESTIMATED_COST: "$4.90 (standard) / $6.50 (--full-pipeline)"
  COST_MODEL: "FASTEST"
</budget>
</output>
