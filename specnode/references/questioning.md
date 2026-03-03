---
name: questioning
version: 2.0.0
description: "12-round combined questioning framework (6 adaptive + 6 gray area) with YOLO mode for autonomous context gathering"
domain: questioning
authority: "Adaptive + gray area questioning strategy, round structure, YOLO mode, and CONTEXT.md output assembly"
token-estimate: 1800
last-validated-with: "Claude 4.6 Opus"
---

## <scope>
  COVERS: [
    "6-round adaptive framework (outcome → audience → technical → integration → experience → quality)",
    "6-round gray area deep-dive (user-selected topics, 5-7 questions each, loop-back)",
    "YOLO mode: LLM auto-answers from project context, codebase scout, and roadmap",
    "Round continuation, early-stop evaluation, and loop-back mechanics",
    "Minimum and maximum question counts per round and per part",
    "CONTEXT.md output assembly from gathered answers (interactive or YOLO)"
  ]
  DOES_NOT_COVER: [
    "Phase planning or research workflows",
    "Requirements gathering for new projects (see sn:project:new)",
    "Technical interview or assessment patterns"
  ]
  CONSULT_WHEN: "A command needs to gather structured context from the user before producing a plan or specification."
</scope>

## <rules>
  ### QUESTION-1: Part 1 Round 1 (outcome questions) ALWAYS runs — it is never skipped
  **Rationale:** Even if the phase title seems self-explanatory, outcome questions surface hidden assumptions. Skipping round 1 produces plans built on the agent's assumptions rather than user intent.

  ### QUESTION-2: Part 1 has exactly 6 rounds — all 6 run in sequence
  **Rationale:** Each round covers a distinct dimension of the phase. Skipping rounds leaves blind spots that surface as scope creep during execution. The 6 dimensions are: outcome, audience, technical direction, integration, user experience, quality/constraints.

  ### QUESTION-3: Each round asks 5-7 questions — never fewer than 5, never more than 7
  **Rationale:** Fewer than 5 questions cannot meaningfully cover a dimension. More than 7 causes fatigue within a single topic. The sweet spot is 5-7 concrete, option-driven questions per round.

  ### QUESTION-4: Minimum 60 questions total across both parts before CONTEXT.md assembly
  **Rationale:** Part 1 (6 rounds × 5-7) = 30-42 questions. Part 2 (6 areas × 5-7) = 30-42 questions. Total floor: 60. This ensures comprehensive coverage with no shortcuts.

  ### QUESTION-5: Every round MUST include concrete options — never open-ended "how should we do this?"
  **Rationale:** Presenting 2-4 concrete options with trade-offs gives the user a decision framework. Open-ended questions produce vague answers. Every AskUserQuestion call must have labeled options with descriptions.

  ### QUESTION-6: Each round builds on previous answers — never repeat or contradict gathered context
  **Rationale:** Redundant questions signal the agent isn't listening. Each round's questions must reference and build upon what was learned in prior rounds. The decision journal is the running memory.

  ### QUESTION-7: Part 2 gray areas are GENERATED from Part 1 answers — never generic
  **Rationale:** Gray areas must emerge from the specific decisions and ambiguities surfaced in Part 1. Generic categories ("UI", "UX", "Performance") are lazy. Phase-specific gray areas ("Mermaid diagram depth", "Drift hash storage location") drive useful answers.

  ### QUESTION-8: Part 2 supports loop-back — after 6 areas, offer to explore more
  **Rationale:** Some phases have more than 6 gray areas. After completing the initial 6, present newly-discovered areas from the discussion. Continue until the user says "ready for context."

  ### QUESTION-9: YOLO mode uses the same structure — 12 rounds, same questions, LLM answers
  **Rationale:** YOLO mode doesn't reduce depth — it removes user interaction. The LLM must generate the same questions it would ask, then answer them using project context, codebase scout results, roadmap, and phase description. Every auto-decision includes a rationale.

  ### QUESTION-10: YOLO decisions are marked [AUTO] and include confidence + rationale
  **Rationale:** When reviewing YOLO-generated CONTEXT.md, the user needs to see which decisions were auto-made and how confident the LLM was. Low-confidence decisions should be flagged for human review.
</rules>

## <patterns>
  ### QUESTION-PATTERN-1: 6-Round Adaptive Framework (Part 1)
  **Trigger:** `sn:phase-discuss` is invoked for a phase.
  **Steps:**
  1. **Round 1 — Outcome & Vision**: 5-7 questions about what the phase should accomplish, what "done" looks like, priority ranking of success criteria, and what's explicitly out of scope.
  2. **Round 2 — Audience & Stakeholders**: 5-7 questions about who uses the output, their skill level, what they need to understand, and how they'll interact with the result.
  3. **Round 3 — Technical Direction**: 5-7 questions presenting concrete approach options with pros/cons. Architecture patterns, data flow, and technology choices.
  4. **Round 4 — Integration & Dependencies**: 5-7 questions about how new code connects to existing code, what it reuses, what it replaces, and cross-phase dependencies.
  5. **Round 5 — User Experience & Interaction**: 5-7 questions about CLI interface, output format, error messages, progress feedback, and user-facing behavior.
  6. **Round 6 — Quality & Constraints**: 5-7 questions about performance targets, error handling strategy, testing approach, backward compatibility, and hard limits.
  **Outcome:** Decision journal with 30-42 structured decisions feeding into Part 2.

  ### QUESTION-PATTERN-2: 6-Round Gray Area Deep-Dive (Part 2)
  **Trigger:** Part 1 complete.
  **Steps:**
  1. **Identify gray areas**: Analyze Part 1 answers for ambiguities, trade-offs mentioned but not resolved, "all of the above" answers, and unstated assumptions. Generate 6-8 phase-specific gray areas.
  2. **Present gray areas**: User multi-selects which to discuss (minimum 6, may select all).
  3. **Deep-dive each area**: 5-7 questions per area, building on Part 1 decisions.
  4. **After 6 areas complete**: Summarize findings, present any newly-discovered gray areas.
  5. **Loop-back**: "Explore more gray areas, or ready for context?" If more: identify 2-4 additional areas, repeat.
  6. **Assemble**: When user is ready, compile all answers into CONTEXT.md.
  **Outcome:** CONTEXT.md containing 60+ structured decisions ready for planning consumption.

  ### QUESTION-PATTERN-3: YOLO Mode (Autonomous)
  **Trigger:** `--yolo` flag passed to `sn:phase-discuss`.
  **Steps:**
  1. **Load context**: Read PROJECT.md, ROADMAP.md, REQUIREMENTS.md, STATE.md, predecessor phase summaries.
  2. **Codebase scout**: Full scout (same as interactive mode).
  3. **Generate Part 1 questions**: Same 6 rounds, same 5-7 questions per round.
  4. **Auto-answer**: For each question, select the best option based on:
     - Project constraints and technical stack
     - Codebase patterns discovered by scout
     - Phase dependencies and predecessor decisions
     - Success criteria from ROADMAP.md
     - Milestone goals and overall project direction
  5. **Generate Part 2 gray areas**: Same analysis of auto-answered Part 1.
  6. **Auto-answer gray areas**: Same depth, same rationale requirement.
  7. **Mark decisions**: Every auto-decision tagged `[AUTO]` with confidence (HIGH/MEDIUM/LOW) and rationale.
  8. **Flag low-confidence**: Decisions with LOW confidence collected in "Needs Human Review" section.
  9. **Assemble CONTEXT.md**: Same structure as interactive, with `Mode: YOLO` header and confidence summary.
  **Outcome:** Complete CONTEXT.md generated without user interaction, with transparency on auto-decisions.

  ### QUESTION-PATTERN-4: Stopping Evaluation (Emergency Only)
  **Trigger:** User explicitly requests to stop early during interactive mode.
  **Steps:**
  1. Count total questions asked — warn if below QUESTION-4 minimum (60).
  2. Write partial CONTEXT.md with what was gathered.
  3. Mark incomplete sections with `[INCOMPLETE — stopped early by user]`.
  4. Flag in CONTEXT.md header: `Status: Partial (N/60+ questions answered)`.
  **Outcome:** Partial CONTEXT.md that downstream agents can use but will produce lower-confidence plans.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/phase/1-discuss.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules QUESTION-1 through QUESTION-10, Patterns QUESTION-PATTERN-1 through QUESTION-PATTERN-4"
    }
  ]
</consumers>
