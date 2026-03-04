---
name: brainstorm-session
version: 1.0.1
description: "Orchestrates brainstorm ideation pipeline — Facilitator generates ideas, Evaluator ranks them, Synthesizer condenses into actionable output"
triggered-by: sn:brainstorm-new, sn:brainstorm-analyze, sn:brainstorm-decide
pulse: true
budget-sensitivity: standard
agents:
  - sn-brainstorm-facilitator
  - sn-brainstorm-evaluator
  - sn-brainstorm-synthesizer
---

## <purpose>
  Orchestrate the full brainstorm pipeline: idea generation, structured evaluation,
  user checkpoint, and actionable synthesis. Three specialized agents collaborate
  through a linear pipeline with an optional iteration loop when evaluation finds
  no RECOMMEND-worthy ideas.

  Without this workflow, brainstorm commands operate as isolated tools — the user
  must manually coordinate idea generation (facilitator), ranking (evaluator), and
  condensation (synthesizer). This workflow turns a brainstorm session into a
  single-invocation pipeline that produces ranked, actionable recommendations.

  If this workflow were deleted, the Facilitator-Evaluator-Synthesizer pipeline
  would not exist. Users could still use individual brainstorm commands, but would
  lose the automated idea-to-recommendation pipeline.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (session name, validated by calling command)",
    flags: [
      "--yolo: auto-proceed through all checkpoints without user interaction",
      "--mode: broad|deep|lateral — exploration mode for facilitator (default: broad)"
    ],
    state: "@.specnode/brainstorms/{name}/SESSION.yaml",
    context: [
      "@.specnode/brainstorms/{name}/PROBLEM.md",
      "@.specnode/brainstorms/{name}/PROGRESS.md"
    ],
    inheritance: "Project constraints from calling command's <inheritance>"
  }
  <!-- The calling command has already:
       - Validated session name and session existence
       - Created workspace directories (if sn:brainstorm-new)
       - Written PROBLEM.md with problem framing
       The workflow can assume these preconditions are met. -->

  RETURNS: {
    success: "SESSION_COMPLETE(recommend_count, theme_count)",
    failure: "SESSION_FAILED(phase, reason)",
    partial: "SESSION_PARTIAL(completed_phases, reason)",
    cancelled: "SESSION_CANCELLED(completed_phases)"
  }

  PRODUCES: [
    ".specnode/brainstorms/{name}/notes/{NN}-{slug}.md (multiple — created by facilitator)",
    ".specnode/brainstorms/{name}/analysis/evaluation.md",
    ".specnode/brainstorms/{name}/analysis/synthesis.md"
  ]
</contract>

## <context_load>
  SESSION:    ["@.specnode/brainstorms/{name}/SESSION.yaml", "@.specnode/brainstorms/{name}/PROBLEM.md"]
  NOTES:      ["@.specnode/brainstorms/{name}/notes/* (if exists — for re-facilitation context)"]
  REFERENCES: ["@specnode/references/brainstorm-workspace-spec.md"]
  AGENTS:     ["@agents/sn-brainstorm-facilitator.md", "@agents/sn-brainstorm-evaluator.md", "@agents/sn-brainstorm-synthesizer.md"]
</context_load>

## <preflight>
  REQUIRED_ARTIFACTS: [
    ".specnode/brainstorms/{name}/SESSION.yaml — session must exist and be parseable",
    ".specnode/brainstorms/{name}/PROBLEM.md — problem framing must exist for facilitator objective"
  ]
  REQUIRED_CONTEXT: [
    ".specnode/brainstorms/{name}/PROBLEM.md — provides brainstorm objective and constraints for all agents"
  ]
  PHASE_STATUS_CHECK: {
    expected: "active",
    halt_on_mismatch: true
  }
  HANDOFF_VALIDATION: [
    ".specnode/brainstorms/{name}/notes/ — verify at least 1 note exists before evaluator dispatch (Phase B only)",
    ".specnode/brainstorms/{name}/analysis/evaluation.md — verify evaluation exists before synthesizer dispatch (Phase D only)"
  ]
</preflight>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Facilitation
  <!-- Condition: always -->

  1. READ: SESSION.yaml for session state (status, phase, note_count).

  2. READ: PROBLEM.md for brainstorm objective and constraints.

  3. READ: Existing notes in notes/ directory (if any — for context on re-facilitation).
     ```bash
     ls .specnode/brainstorms/{name}/notes/*.md 2>/dev/null
     ```

  4. SPAWN: @agents/sn-brainstorm-facilitator.md
     MODEL: quality
     INPUT: {
       objective: "{problem description from PROBLEM.md}",
       files_to_read: [
         ".specnode/brainstorms/{name}/SESSION.yaml",
         ".specnode/brainstorms/{name}/PROBLEM.md",
         "{existing note paths from step 3}"
       ],
       session_path: ".specnode/brainstorms/{name}/",
       constraints: "from inheritance — project constraints",
       exploration_mode: "{from --mode flag, default: broad}",
       feedback: "{null on first pass, evaluator feedback on re-facilitation}"
     }
     AWAIT: FACILITATION_COMPLETE | FACILITATION_PARTIAL | FACILITATION_FAILED

  5. BRANCH:
     - IF FACILITATION_FAILED: RETURN SESSION_FAILED(facilitation, agent_reason)
     - IF FACILITATION_COMPLETE or FACILITATION_PARTIAL: continue to step 6

  6. VALIDATE: At least 1 note file exists in notes/ directory.
     ```bash
     ls .specnode/brainstorms/{name}/notes/*.md 2>/dev/null | wc -l
     ```
     - IF 0 notes: RETURN SESSION_FAILED(facilitation, "Facilitator returned success but no notes were created")
     - IF >= 1 note: continue to Phase B

  ### Phase B — Evaluation
  <!-- Condition: always (after Phase A) -->
  <!-- Iteration: max 2 (re-enter via Phase A on evaluator feedback) -->
  <context_filter>
    CARRY_FORWARD: "Session path, note file paths list, PROBLEM.md path, iteration count, mode (yolo/interactive)"
    DISCARD: "Facilitator's internal reasoning, web search results, raw exploration data"
  </context_filter>

  7. READ: All note files from notes/ directory.
     For each note: parse YAML frontmatter and content.

  8. BUILD: Items list for evaluator.
     For each note file:
     - id: note number (from filename, e.g., "01", "02", "02.1")
     - title: from frontmatter field or first H1 heading
     - description: note content (truncated to 500 chars if longer)
     - source: full file path

  9. BUILD: Default evaluation criteria from PROBLEM.md constraints.
     - Feasibility (weight: 5): "How implementable is this idea given current project constraints and tech stack?"
     - Alignment (weight: 4): "How directly does this idea address the stated problem in PROBLEM.md?"
     - Novelty (weight: 3): "Does this offer a meaningfully different approach from obvious solutions?"
     - Impact (weight: 3): "What is the potential value if this idea is implemented?"

  10. SPAWN: @agents/sn-brainstorm-evaluator.md
      MODEL: quality
      INPUT: {
        objective: "Evaluate brainstorm ideas for session '{name}' against feasibility, alignment, novelty, and impact criteria",
        files_to_read: ["{all note file paths}", ".specnode/brainstorms/{name}/PROBLEM.md"],
        items: "{constructed items list from step 8}",
        criteria: "{constructed criteria list from step 9}",
        context: "Brainstorm session '{name}' — {problem description from PROBLEM.md}. Evaluate ideas generated by the facilitator agent.",
        max_recommend: null,
        feedback: "{null on first pass, revision notes on iteration}"
      }
      AWAIT: EVALUATION_COMPLETE | EVALUATION_PARTIAL | EVALUATION_FAILED

  11. BRANCH:
      - IF EVALUATION_FAILED:
        RETURN SESSION_FAILED(evaluation, agent_reason)

      - IF EVALUATION_COMPLETE with 0 RECOMMEND items AND iteration_count < 2:
        iteration_count++
        HANDOFF: from=@agents/sn-brainstorm-evaluator.md to=@agents/sn-brainstorm-facilitator.md
          CONTEXT_TYPE: revision_feedback
          PAYLOAD: "Evaluator found 0 RECOMMEND-worthy ideas. Re-facilitate with 'deep' exploration mode focusing on areas evaluator identified as closest to CONSIDER threshold."
          ARTIFACTS: ["{evaluator return message — contains per-item verdicts and improvement suggestions}"]
          CONSTRAINTS: "Generate 3-5 new ideas targeting gaps identified by evaluator. Use exploration_mode: deep."
        GOTO: Step 4 (Phase A — re-facilitate with feedback and deep mode)

      - IF EVALUATION_COMPLETE (any RECOMMEND count, or iteration_count >= 2):
        continue to step 12

  12. WRITE: Evaluation results to analysis/evaluation.md:
      ```bash
      mkdir -p .specnode/brainstorms/{name}/analysis
      ```
      Content: evaluator's structured return message formatted as markdown.
      Include: timestamp, criteria used, item count, verdict distribution (R/C/D/J counts),
      ranked shortlist, per-item evaluations.

  ### Phase C — User Checkpoint
  <!-- Condition: always (after Phase B) -->
  <context_filter>
    CARRY_FORWARD: "Session path, evaluation summary (verdict counts, top 3 recommendations), mode (yolo/interactive)"
    DISCARD: "Individual note contents, evaluator's per-item scoring details, iteration history"
  </context_filter>

  13. BRANCH on mode:

      - IF YOLO mode (--yolo flag):
        Log: "YOLO: Auto-approving evaluation results — {R} RECOMMEND, {C} CONSIDER."
        Continue to Phase D.

      - IF Interactive mode:
        ASK_USER: Present evaluation summary:
        ```
        ## Brainstorm Evaluation: {name}

        Verdicts: {R} RECOMMEND, {C} CONSIDER, {D} DEFER, {J} REJECT

        Top recommendations:
        {ranked shortlist — top 3-5 items with scores}

        Proceed to synthesis?
        ```
        OPTIONS: [
          "Approve"  -> continue to Phase D,
          "Revise"   -> gather feedback text, set facilitator INPUT.feedback, GOTO Step 4 (Phase A),
          "Cancel"   -> RETURN SESSION_CANCELLED([facilitation, evaluation])
        ]
        DECISION_JOURNAL: Record user's choice and any revision feedback provided.

  ### Phase D — Synthesis
  <!-- Condition: always (after Phase C approval or YOLO auto-proceed) -->
  <context_filter>
    CARRY_FORWARD: "Session path, evaluation.md path, evaluation summary, mode"
    DISCARD: "User checkpoint interaction details, iteration history, raw note contents"
  </context_filter>

  14. SPAWN: @agents/sn-brainstorm-synthesizer.md
      MODEL: quality
      INPUT: {
        objective: "Synthesize brainstorm session '{name}' results into actionable summary document",
        files_to_read: [
          ".specnode/brainstorms/{name}/SESSION.yaml",
          ".specnode/brainstorms/{name}/PROBLEM.md",
          "{all note file paths}",
          ".specnode/brainstorms/{name}/analysis/evaluation.md"
        ],
        session_path: ".specnode/brainstorms/{name}/",
        evaluation_results: "{evaluator's structured return message content}",
        constraints: "from inheritance — project constraints",
        feedback: null
      }
      AWAIT: SYNTHESIS_COMPLETE | SYNTHESIS_PARTIAL | SYNTHESIS_FAILED

  15. BRANCH:
      - IF SYNTHESIS_FAILED:
        RETURN SESSION_PARTIAL([facilitation, evaluation], "Synthesis failed: {agent_reason}")
      - IF SYNTHESIS_COMPLETE or SYNTHESIS_PARTIAL:
        continue to step 16

  16. VALIDATE: synthesis.md exists at analysis/synthesis.md.
      ```bash
      test -f .specnode/brainstorms/{name}/analysis/synthesis.md && echo PASS || echo FAIL
      ```
      - IF FAIL: RETURN SESSION_PARTIAL([facilitation, evaluation], "Synthesizer returned success but synthesis.md not created")
      - IF PASS: continue to step 17

  17. UPDATE: SESSION.yaml
      - Set phase: "synthesize"
      - Update last_activity to current timestamp
      - Append "brainstorm-session-pipeline" to tools_used

  18. UPDATE: PROGRESS.md
      - Add activity entry: "{timestamp}: Full brainstorm pipeline completed — {N} notes, {R} recommended, {T} themes"
      - Update counts for notes, analysis files

  19. RETURN: SESSION_COMPLETE(recommend_count, theme_count)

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
  ON_ITERATION:      "emit(RUN_ID, 'evaluate-iterate', iteration_count, recommend_count)"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before step 4 SPAWN sn-brainstorm-facilitator, step 10 SPAWN sn-brainstorm-evaluator, step 14 SPAWN sn-brainstorm-synthesizer",
    payload: "{ agent_id, model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'brainstorm-session', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each SPAWN AWAIT resolution",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after Phase A facilitation, after Phase B evaluation, after Phase D synthesis",
    payload: "{ workflow: 'brainstorm-session', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }

  REVISION_TRIGGER: {
    timing: "step 11 BRANCH on 0 RECOMMEND items",
    payload: "{ workflow: 'brainstorm-session', revision_cycle: iteration_count, max_cycles: 2, trigger_reason: 'NO_RECOMMEND_ITEMS' }",
    v3_action: "Orchestrator may override re-facilitation decision based on budget/quality policy"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Facilitator fails or returns FACILITATION_FAILED",
    action: "RETURN SESSION_FAILED(facilitation, reason)",
    rollback: "None — facilitator may have partially written notes; keep them for manual recovery"
  }

  PHASE_A_EMPTY: {
    trigger: "Facilitator returns success but 0 notes exist on disk",
    action: "RETURN SESSION_FAILED(facilitation, 'No notes created despite success return')",
    rollback: "None — nothing to clean up"
  }

  PHASE_B_FAILURE: {
    trigger: "Evaluator fails or returns EVALUATION_FAILED",
    action: "RETURN SESSION_PARTIAL([facilitation], reason). Notes on disk are still valuable.",
    rollback: "None — notes are valuable standalone"
  }

  PHASE_B_ITERATION_EXHAUSTION: {
    trigger: "0 RECOMMEND items after 2 evaluation passes",
    action: "Proceed with whatever evaluation exists — some sessions produce only CONSIDER items. Do NOT fail.",
    rollback: "None"
  }

  PHASE_C_CANCEL: {
    trigger: "User cancels at checkpoint (interactive mode only)",
    action: "RETURN SESSION_CANCELLED([facilitation, evaluation])",
    rollback: "Keep all artifacts — notes, evaluation.md. User may resume or re-run."
  }

  PHASE_D_FAILURE: {
    trigger: "Synthesizer fails or returns SYNTHESIS_FAILED",
    action: "RETURN SESSION_PARTIAL([facilitation, evaluation], reason). Evaluation is still valuable without synthesis.",
    rollback: "None — keep all produced artifacts"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Workflow exceeds reasonable time limit",
    action: "RETURN SESSION_FAILED(timeout, 'Workflow exceeded time limit')",
    rollback: "Keep all completed artifacts. Partial work is recoverable."
  }

  CONTEXT_OVERFLOW: {
    trigger: "Context approaching limit between phases",
    action: "Apply context_filter aggressively. Write intermediate results to file. Read file references instead of holding raw data.",
    rollback: "None — prevention strategy"
  }
</error_protocol>

## <success_criteria>
  - [ ] At least 1 note file created by facilitator in notes/ directory
  - [ ] Evaluator ran and produced verdicts (RECOMMEND/CONSIDER/DEFER/REJECT distribution)
  - [ ] analysis/evaluation.md exists with evaluator results and ranked shortlist
  - [ ] analysis/synthesis.md exists with synthesizer output (themes, recommendations, next steps)
  - [ ] SESSION.yaml phase advanced to "synthesize"
  - [ ] PROGRESS.md updated with pipeline completion activity entry
  - [ ] Return value matches one of declared RETURNS (SESSION_COMPLETE, SESSION_PARTIAL, SESSION_FAILED, SESSION_CANCELLED)
  - [ ] No partial/orphaned artifacts from failed iterations
  - [ ] User checkpoint respected in interactive mode; auto-proceed in YOLO mode
</success_criteria>
