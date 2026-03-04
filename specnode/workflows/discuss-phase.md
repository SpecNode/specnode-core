---
name: discuss-phase
version: 2.1.0
description: "Combined 12-round questioning (6 adaptive + 6 gray area) with YOLO mode for autonomous context gathering"
triggered-by: sn:phase-discuss
pulse: true
budget-sensitivity: low
agents: []
---

## <purpose>
  Gather comprehensive structured context from the user about a phase through two complementary questioning methods. Part 1 (Adaptive Framework) covers 6 fixed dimensions systematically. Part 2 (Gray Areas) deep-dives into phase-specific ambiguities discovered in Part 1. YOLO mode runs the same structure with LLM auto-answers for zero-interaction context gathering.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: ["--yolo"],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/PROJECT.md",
      "@.planning/ROADMAP.md"
    ],
    inheritance: "Project constraints"
  }

  RETURNS: {
    success: "CONTEXT_GATHERED",
    success_yolo: "CONTEXT_GATHERED_YOLO",
    failure: "CANCELLED",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "NEEDS_INPUT(question)"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-CONTEXT.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md", "@.planning/ROADMAP.md"]
  PHASE:      []
  REFERENCES: ["@specnode/references/questioning.md"]
  AGENTS:     []
</context_load>

## <process>
  ### Phase 0 — Codebase Scout
  <!-- Condition: always. Budget: ≤10% context. -->

  0a. CHECK: Do `.planning/codebase/*.md` maps exist?
      - IF YES: Read ARCHITECTURE.md and STRUCTURE.md (from sn-codebase-mapper output)
      - IF NO: Targeted Grep/Glob for terms from phase description (~5 queries max)

  0b. BUILD internal `<codebase_context>`:
      - Reusable Assets: existing components, utilities, patterns that relate to this phase
      - Established Patterns: conventions the phase should follow (naming, error handling, etc.)
      - Integration Points: where new code connects to existing code

  0c. CARRY_FORWARD: `<codebase_context>` feeds into all subsequent rounds and YOLO decisions.

  ### Mode Check
  <!-- Condition: always -->

  0d. CHECK: Is `--yolo` flag present in $ARGUMENTS?
      - IF YES: Jump to **YOLO Path** (Phase Y)
      - IF NO: Continue to **Interactive Path** (Part 1)

  ---

  ## INTERACTIVE PATH

  ### Part 1 — Adaptive Framework (6 rounds × 5-7 questions)
  <!-- All 6 rounds run in sequence per QUESTION-2. No early stopping. -->
  <!-- Each round: 5-7 questions per QUESTION-3. All use AskUserQuestion with concrete options per QUESTION-5. -->

  #### Round 1 — Outcome & Vision
  <!-- Condition: always (per QUESTION-1) -->

  1. READ: Phase description and success criteria from ROADMAP.md.

  2. ASK_USER: 5-7 outcome questions. Examples:
     - "What's the single most important outcome for this phase?"
     - "How do you rank the success criteria?" (present as options)
     - "What does 'done' look like — minimum viable vs ideal?"
     - "What is explicitly OUT of scope for this phase?"
     - "Is there a reference product or project that does something similar?"
     DECISION_JOURNAL: Record outcome decisions.

  #### Round 2 — Audience & Stakeholders

  3. ASK_USER: 5-7 audience questions building on Round 1. Examples:
     - "Who is the primary user of this feature?"
     - "What's their technical skill level?"
     - "What do they need to understand without reading source code?"
     - "Should this serve different audiences with different views?"
     - "What's the first thing a new user should see/do?"
     DECISION_JOURNAL: Record audience decisions.

  #### Round 3 — Technical Direction

  4. ASK_USER: 5-7 technical questions building on Rounds 1-2. Examples:
     - "Approach A vs B vs C?" (present concrete options with pros/cons per QUESTION-5)
     - "Which existing infrastructure should this reuse vs build new?"
     - "What's the data flow — where does input come from, where does output go?"
     - "Sync or async? Streaming or batch?"
     - "What's the performance envelope — fast-and-rough or slow-and-precise?"
     DECISION_JOURNAL: Record technical decisions.

  #### Round 4 — Integration & Dependencies

  5. ASK_USER: 5-7 integration questions building on Rounds 1-3. Examples:
     - "Which existing modules does this connect to?" (present discovered from scout)
     - "Does this replace or extend existing functionality?"
     - "What cross-phase dependencies exist?"
     - "Should this be usable standalone or only within the framework?"
     - "How should this interact with the database/state layer?"
     DECISION_JOURNAL: Record integration decisions.

  #### Round 5 — User Experience & Interaction

  6. ASK_USER: 5-7 UX questions building on Rounds 1-4. Examples:
     - "What's the CLI interface — subcommand, flags, positional args?"
     - "What output format — terminal table, Markdown, JSON, or multi-format?"
     - "How should progress be communicated for long operations?"
     - "What should error messages look like — terse or explanatory?"
     - "Should there be a dry-run or preview mode?"
     DECISION_JOURNAL: Record UX decisions.

  #### Round 6 — Quality & Constraints

  7. ASK_USER: 5-7 quality questions building on Rounds 1-5. Examples:
     - "What are hard performance targets? (time, memory, token budget)"
     - "Error handling strategy — fail fast, retry, skip + report?"
     - "Backward compatibility requirements?"
     - "Testing approach — unit, integration, snapshot, or E2E?"
     - "Any security or access control considerations?"
     DECISION_JOURNAL: Record quality decisions.

  ### Part 1 Summary

  8. SUMMARIZE: Present a concise summary of all Part 1 decisions (6 rounds).
     Display: "[N] decisions captured across 6 dimensions."

  ---

  ### Part 2 — Gray Area Deep-Dive (6+ rounds × 5-7 questions)
  <!-- Gray areas generated from Part 1 answers per QUESTION-7. -->
  <!-- User multi-selects which to discuss. Loop-back per QUESTION-8. -->

  #### Gray Area Identification

  9. ANALYZE Part 1 answers to identify gray areas:
     - Answers where user chose "all of the above" or "both" — need prioritization
     - Trade-offs mentioned but not resolved
     - Areas where codebase scout reveals complexity not yet discussed
     - Implicit assumptions that weren't explicitly confirmed
     - Dependencies between decisions that could conflict

  10. GENERATE 6-8 phase-specific gray areas (per QUESTION-7). Each with:
      - Specific label (not generic — "Mermaid trace depth" not "Diagrams")
      - 1-2 sentence description of what's ambiguous
      - Why it matters for planning

  #### Gray Area Selection

  11. ASK_USER (multiSelect: true):
      - "Which gray areas do you want to deep-dive? Select at least 6."
      - Present all 6-8 generated gray areas with descriptions.
      - No "skip" option — user must select at least 6.

  #### Gray Area Deep-Dive Loop

  12. FOR EACH selected gray area:
      a. ANNOUNCE: "Deep-diving: [Area Name]"
      b. ASK_USER: 5-7 questions specific to this gray area (per QUESTION-3).
         - Each question has concrete options per QUESTION-5.
         - Questions build on Part 1 decisions per QUESTION-6.
         - Include "Claude's discretion" as an option where reasonable.
      c. DECISION_JOURNAL: Record decisions for this area.

  #### Loop-Back Check

  13. AFTER 6 gray areas complete:
      a. SUMMARIZE: Present decisions from all completed gray areas.
      b. IDENTIFY: 2-4 additional gray areas that emerged during discussion.
      c. ASK_USER:
         - "We've covered [N] gray areas. [M] new areas emerged:"
         - "[List new areas with descriptions]"
         - Options: "Explore [specific area]" / "Explore all new areas" / "Ready for context"
      d. IF explore: Return to step 12 with new areas. Then check again at step 13.
      e. IF ready: Continue to Assembly.

  ---

  ### Assembly — Write CONTEXT.md
  <!-- Condition: always (after Part 1 + Part 2 complete) -->

  14. WRITE: {N}-CONTEXT.md with structured sections:
      - **Header**: Phase info, date, mode (Interactive), question count, decision count
      - **Code Context**: From Phase 0 scout (reusable assets, patterns, integration points)
      - **Part 1 — Adaptive Framework Decisions**:
        - Outcome & Vision (Round 1 decisions)
        - Audience & Stakeholders (Round 2 decisions)
        - Technical Direction (Round 3 decisions)
        - Integration & Dependencies (Round 4 decisions)
        - User Experience & Interaction (Round 5 decisions)
        - Quality & Constraints (Round 6 decisions)
      - **Part 2 — Gray Area Decisions**:
        - One subsection per discussed gray area with decisions
      - **User Preferences**: Aggregated themes across all rounds
      - **Deferred Ideas**: Scope creep captured but not acted on
      - **Open Questions**: Unresolved items for research/planning

  15. RETURN CONTEXT_GATHERED

  ---

  ## YOLO PATH
  <!-- Condition: --yolo flag present. Same structure, LLM auto-answers. Per QUESTION-9. -->

  #### Phase Y1 — Auto-Answer Part 1

  Y1. FOR EACH of the 6 adaptive rounds:
      a. GENERATE the same 5-7 questions that would be asked interactively.
      b. AUTO-SELECT the best answer for each question based on:
         - Project constraints from PROJECT.md
         - Technical stack and established patterns
         - Codebase scout results (reusable assets, integration points)
         - Phase dependencies and predecessor phase decisions
         - Success criteria from ROADMAP.md
         - Milestone goals and overall project direction
      c. TAG each decision: `[AUTO | confidence: HIGH/MEDIUM/LOW]`
      d. INCLUDE rationale: 1-2 sentences explaining why this option was chosen.
      e. DECISION_JOURNAL: Record as normal.

  #### Phase Y2 — Auto-Answer Part 2

  Y2. ANALYZE auto-answered Part 1 to identify gray areas (same as interactive step 9).

  Y3. GENERATE 6-8 gray areas (same as interactive step 10).

  Y4. FOR EACH gray area (all of them — no selection needed in YOLO):
      a. GENERATE 5-7 questions.
      b. AUTO-SELECT answers with same criteria as Y1b.
      c. TAG and INCLUDE rationale for each.

  #### Phase Y3 — YOLO Assembly

  Y5. WRITE {N}-CONTEXT.md with same structure as interactive, plus:
      - **Header**: `Mode: YOLO (autonomous)`, confidence summary
      - **Confidence Summary**: Count of HIGH/MEDIUM/LOW decisions
      - **Needs Human Review**: Section collecting all LOW confidence decisions with rationale
      - All decisions tagged `[AUTO | confidence: X]` inline

  Y6. RETURN CONTEXT_GATHERED_YOLO

</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', {question_count, decision_count, mode})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant. v3.0: Orchestrator intercepts. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->
  <!-- No agent dispatch in this workflow. Orchestrator hooks limited to checkpoint. -->

  CHECKPOINT: {
    timing: "after Part 1 completion, after Part 2 completion",
    payload: "{ workflow: 'discuss-phase', phase_step: 'part1|part2|assembly', completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PART_1_CANCEL: {
    trigger: "User cancels during adaptive framework rounds",
    action: "Write partial CONTEXT.md per QUESTION-PATTERN-4. RETURN NEEDS_INPUT",
    rollback: "Preserve partial CONTEXT.md with [INCOMPLETE] markers"
  }

  PART_2_CANCEL: {
    trigger: "User cancels during gray area deep-dive",
    action: "Write CONTEXT.md with complete Part 1 + partial Part 2. RETURN CONTEXT_GATHERED",
    rollback: "Part 1 decisions are complete — usable even without Part 2"
  }

  YOLO_LOW_CONFIDENCE: {
    trigger: "More than 30% of YOLO decisions are LOW confidence",
    action: "Add WARNING banner to CONTEXT.md header. Recommend interactive re-discuss.",
    rollback: "None — YOLO CONTEXT.md is still written"
  }

  GLOBAL_TIMEOUT: {
    trigger: "User disengages mid-conversation",
    action: "Write partial CONTEXT.md with gathered answers. RETURN NEEDS_INPUT('Conversation incomplete')",
    rollback: "Preserve partial CONTEXT.md (better than nothing)"
  }
</error_protocol>

## <success_criteria>
  ### Interactive Mode
  - [ ] {N}-CONTEXT.md exists with structured decisions from both parts
  - [ ] Part 1: All 6 rounds completed with 5-7 questions each (30-42 questions)
  - [ ] Part 2: Minimum 6 gray areas deep-dived with 5-7 questions each (30-42 questions)
  - [ ] Total questions asked >= 60 (per QUESTION-4)
  - [ ] Every question used concrete options (per QUESTION-5)
  - [ ] Each round built on previous answers (per QUESTION-6)
  - [ ] Gray areas were phase-specific, not generic (per QUESTION-7)
  - [ ] Decision Journal populated for all rounds
  - [ ] Return value matches declared RETURNS

  ### YOLO Mode
  - [ ] {N}-CONTEXT.md exists with same section structure as interactive
  - [ ] All 12 rounds auto-answered (6 adaptive + 6+ gray area)
  - [ ] Every decision tagged [AUTO] with confidence and rationale (per QUESTION-10)
  - [ ] LOW confidence decisions collected in "Needs Human Review" section
  - [ ] Confidence summary in header
  - [ ] Return value is CONTEXT_GATHERED_YOLO
</success_criteria>
