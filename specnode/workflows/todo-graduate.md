---
name: todo-graduate
version: 1.0.1
description: "Evaluates pending todos for graduation readiness using sn-brainstorm-evaluator — produces ranked verdicts for phase promotion"
triggered-by: sn:milestone-retro (optional step) OR standalone invocation
pulse: true
budget-sensitivity: standard
agents:
  - sn-brainstorm-evaluator
---

## <purpose>
  Evaluate all pending todos against graduation criteria to determine which are ready for promotion to phase-level work. The workflow collects pending todo files, dispatches sn-brainstorm-evaluator with graduation-specific criteria (problem clarity, solution readiness, dependency satisfaction, priority alignment, effort feasibility), and returns ranked verdicts for the caller to act on. Without this workflow, todo graduation is a manual review process with no structured evaluation framework.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (optional filter criteria, validated by caller)",
    flags: ["--area=<area>: filter todos by area", "--priority=<priority>: filter by minimum priority"],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/ROADMAP.md",
      "@.planning/todos/pending/"
    ],
    inheritance: "Project constraints from calling command or workflow"
  }

  RETURNS: {
    success: "GRADUATION_COMPLETE(recommend_count, consider_count, defer_count, reject_count)",
    failure: "GRADUATION_FAILED(reason)",
    blocked: "BLOCKED(reason)"
  }

  PRODUCES: []
  <!-- Workflow returns structured graduation verdicts to the caller.
       The caller decides how to act on verdicts:
       - RECOMMEND: create phase entries or flag for roadmap addition
       - CONSIDER: flag for refinement
       - DEFER: leave in pending/ with annotation
       - REJECT: archive or move to done/ with REJECT status
       This workflow does NOT modify todo files. -->
</contract>

## <context_load>
  PROJECT:    ["@.planning/ROADMAP.md", "@.planning/STATE.md"]
  PHASE:      ["@.planning/todos/pending/*.md"]
  REFERENCES: []
  AGENTS:     ["@agents/sn-brainstorm-evaluator.md"]
</context_load>

## <preflight>
  REQUIRED_ARTIFACTS: [
    ".planning/todos/pending/ — directory must exist with at least 1 .md file"
  ]
  REQUIRED_CONTEXT: [
    ".planning/ROADMAP.md — current milestone goals for priority alignment criterion",
    ".planning/STATE.md — completed phases for dependency satisfaction criterion"
  ]
  PHASE_STATUS_CHECK: {
    expected: "N/A — todo graduation is not phase-gated",
    halt_on_mismatch: false
  }
  HANDOFF_VALIDATION: []
</preflight>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Collect Todos
  <!-- Condition: always -->

  1. DISCOVER: Glob for pending todos:
     ```bash
     ls .planning/todos/pending/*.md 2>/dev/null
     ```

  2. VALIDATE: At least 1 todo file found.
     - IF count == 0: RETURN BLOCKED("No pending todos found in .planning/todos/pending/ — nothing to graduate")

  3. FILTER: If --area or --priority flags set, filter todo list by frontmatter fields.
     - Read each todo's YAML frontmatter
     - Apply area filter (exact match)
     - Apply priority filter (minimum threshold: critical > high > medium > low)

  4. READ: Each filtered todo file. Extract for evaluation input:
     ```
     {
       id: "{filename without .md extension}",
       title: "{frontmatter.title}",
       description: "{## Problem section text (first 500 chars)} | {## Solution section text (first 500 chars)}",
       source: ".planning/todos/pending/{filename}"
     }
     ```

  5. READ: .planning/ROADMAP.md and .planning/STATE.md for context:
     - Current milestone version and goals
     - Completed phases list
     - Pending phases list
     - Available capacity estimate

  ### Phase B — Evaluate
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Todo item list (id, title, description, source), milestone context, todo file paths"
    DISCARD: "Full todo file contents — evaluator will re-read via files_to_read"
  </context_filter>

  6. SPAWN: @agents/sn-brainstorm-evaluator.md
     MODEL: quality
     INPUT: {
       objective: "Evaluate pending todos for graduation readiness — which are ready for phase promotion in the current or next milestone?",
       files_to_read: ["{list of todo file paths}"],
       items: ["{mapped todo items from Phase A step 4}"],
       criteria: [
         { name: "Problem Clarity", description: "Is the problem well-defined with enough context for a future agent to understand without session history? Minimum 2 substantive sentences in ## Problem, no placeholders.", weight: 5 },
         { name: "Solution Readiness", description: "Is the solution concrete enough to create a phase plan? Does ## Solution contain specific approach hints, not just 'TBD — needs research'?", weight: 4 },
         { name: "Dependency Satisfaction", description: "Are hard dependencies (depends_on field) met or actively unblocked? Are prerequisite features/modules available?", weight: 3 },
         { name: "Priority Alignment", description: "Does the todo's priority align with current or next milestone goals? High/critical priority todos that match milestone themes score higher.", weight: 4 },
         { name: "Effort Feasibility", description: "Is the estimated effort reasonable for a single phase (S/M/L)? Can it be decomposed into 3-14 tasks across 1-3 waves?", weight: 3 }
       ],
       context: "Current milestone: {version}. Goal: {milestone description}. Completed phases: {list}. Pending phases: {list}. Available capacity: {estimate}."
     }
     AWAIT: EVALUATION_COMPLETE | EVALUATION_PARTIAL | EVALUATION_FAILED

  7. BRANCH:
     - IF EVALUATION_FAILED: RETURN GRADUATION_FAILED(agent_reason)
     - IF EVALUATION_PARTIAL: RETURN GRADUATION_FAILED("Evaluator produced partial results: " + agent_reason)
     - IF EVALUATION_COMPLETE: continue to Phase C

  ### Phase C — Return
  <!-- Condition: EVALUATION_COMPLETE received -->
  <context_filter>
    CARRY_FORWARD: "Evaluator return message with ranked verdicts"
    DISCARD: "Evaluator internal reasoning, per-criterion scoring details"
  </context_filter>

  8. EXTRACT: Parse evaluator return message for verdict lists:
     - recommend_list: items with RECOMMEND verdict (ready for phase promotion)
     - consider_list: items with CONSIDER verdict (needs minor refinement)
     - defer_list: items with DEFER verdict (blocked or low priority)
     - reject_list: items with REJECT verdict (stale or irrelevant)

  9. RETURN: GRADUATION_COMPLETE with structured payload:
     ```
     {
       total_evaluated: {count},
       recommend_count: {count},
       consider_count: {count},
       defer_count: {count},
       reject_count: {count},
       recommend_list: [{id, title, score, confidence, evidence_summary}],
       consider_list: [{id, title, score, confidence, evidence_summary}],
       defer_list: [{id, title, score, confidence, reason}],
       reject_list: [{id, title, score, confidence, reason, would_change_if}],
       raw_evaluation: "{full evaluator return message}"
     }
     ```
     Note: The caller (command or parent workflow) decides how to act on verdicts.
     This workflow does NOT modify todo files or create roadmap entries.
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
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', {verdict_counts})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before SPAWN sn-brainstorm-evaluator",
    payload: "{ agent_id: 'sn-brainstorm-evaluator', model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'todo-graduate', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after evaluator AWAIT resolution",
    payload: "{ agent_id: 'sn-brainstorm-evaluator', status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after todo collection, after evaluation",
    payload: "{ workflow: 'todo-graduate', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "No pending todos found or todos directory missing",
    action: "RETURN BLOCKED('No pending todos available for graduation evaluation')",
    rollback: "None — no artifacts created by this workflow"
  }

  PHASE_B_FAILURE: {
    trigger: "Evaluator agent fails or returns EVALUATION_FAILED",
    action: "RETURN GRADUATION_FAILED(reason) — include evaluator's partial work if available",
    rollback: "None — evaluator produces no disk artifacts"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Workflow exceeds reasonable time limit (50+ todos to evaluate)",
    action: "RETURN GRADUATION_FAILED('Evaluation timed out — too many todos for single-pass evaluation. Use --area or --priority filters.')",
    rollback: "None — no disk artifacts to clean up"
  }

  CONTEXT_OVERFLOW: {
    trigger: "Evaluator context approaching limit with 30+ todo files",
    action: "Evaluator should read todo Problem and Solution sections only (skip Dependencies, Integration Points). Truncate descriptions to 500 chars.",
    rollback: "None — prevention strategy"
  }
</error_protocol>

## <success_criteria>
  - [ ] Return value matches one of declared RETURNS (GRADUATION_COMPLETE, GRADUATION_FAILED, BLOCKED)
  - [ ] If GRADUATION_COMPLETE: all 4 verdict lists present in payload (recommend, consider, defer, reject)
  - [ ] Preflight validated pending todos exist before spawning evaluator
  - [ ] Evaluator spawned with correct INPUT matching its upstream INPUT_SCHEMA (generic items/criteria/context)
  - [ ] No disk artifacts created or modified by workflow (todo files untouched)
</success_criteria>
