---
name: sn:phase-discuss
cli: sn phase discuss
version: 2.0.0
description: Gather implementation context through combined adaptive + gray area questioning with YOLO mode
scope: PHASE
argument-hint: "<phase-number> [--yolo]"
allowed-tools:
  - Read
  - Glob
  - Grep
  - AskUserQuestion
---

## <intent>
  Have a comprehensive conversation about a phase before committing to research or
  planning. Surface the user's hidden assumptions, preferences, and constraints
  through 12 rounds of structured questioning (6 adaptive + 6 gray area) so the
  plan reflects what they actually want — not what the AI guesses.

  YOLO mode runs the same 12 rounds autonomously, with the LLM selecting answers
  based on project context, codebase analysis, and roadmap goals.
</intent>

## <capability>
  ROLE: STRATEGIC_PLANNER
  SUITABILITY: BEST_REASONING
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/discuss-phase.md"
  ]
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/questioning.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: ["--yolo"]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Setup

  1. Parse $ARGUMENTS to extract phase number and flags.
     If no phase number provided: "Usage: `/sn:phase-discuss <number> [--yolo]`" — exit.
     Detect `--yolo` flag if present.

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/ROADMAP.md` and verify phase number exists.
     If not found: "Phase {N} not in roadmap." — exit.

  4. Extract phase description and success criteria from ROADMAP.md.

  5. Read project context:
     - `.planning/PROJECT.md` — project description and constraints
     - `.planning/REQUIREMENTS.md` — milestone requirements (if exists)
     - Dependency phase summaries (if any predecessor phases are complete)

  6. Codebase scout (≤10% context budget, ~5-10 targeted queries):
     - Check if `.planning/codebase/*.md` maps exist (from `/sn:project-map`).
       - IF YES: Read ARCHITECTURE.md and STRUCTURE.md for existing patterns.
       - IF NO: Targeted Grep/Glob for terms from the phase description.
     - Read 2-5 most relevant files to understand current implementation state.
     - Structure findings as:
       - **Reusable Assets**: existing components, utilities, modules this phase can use
       - **Established Patterns**: naming, error handling, file organization conventions
       - **Integration Points**: specific files/functions where new code connects

  7. Display mode banner:
     ```
     ## Phase {N}: {Name}
     Mode: {INTERACTIVE | YOLO}
     Scope: {phase description from roadmap}
     ```

  ### Workflow Delegation

  8. DELEGATE: @specnode/workflows/discuss-phase.md
     <!-- Workflow runs the combined 12-round questioning framework:

          MODE: INTERACTIVE (default)
          ═══════════════════════════

          PART 1 — ADAPTIVE FRAMEWORK (6 rounds × 5-7 questions)
          Each round builds on previous answers. No early stopping.

            Round 1 — Outcome & Vision:
              5-7 questions: what does done look like, priority ranking,
              out of scope, reference products, minimum viable vs ideal.

            Round 2 — Audience & Stakeholders:
              5-7 questions: who uses this, skill level, what they need
              to understand, different audience views, first experience.

            Round 3 — Technical Direction:
              5-7 questions: approach options with pros/cons, reuse vs new,
              data flow, sync/async, performance envelope.

            Round 4 — Integration & Dependencies:
              5-7 questions: module connections, replace vs extend,
              cross-phase deps, standalone vs framework, state layer.

            Round 5 — User Experience & Interaction:
              5-7 questions: CLI interface, output format, progress feedback,
              error messages, dry-run/preview mode.

            Round 6 — Quality & Constraints:
              5-7 questions: performance targets, error handling, backward
              compat, testing approach, security considerations.

          PART 2 — GRAY AREA DEEP-DIVE (6+ rounds × 5-7 questions)
          Gray areas generated from Part 1 answers. User multi-selects.

            Identify 6-8 phase-specific gray areas from Part 1.
            User selects at least 6 to deep-dive.
            5-7 questions per area with concrete options.
            After 6 areas: loop-back check for additional areas.
            Continue until user says "ready for context."

          ASSEMBLY:
            Write CONTEXT.md with all decisions from both parts.

          ═══════════════════════════
          MODE: YOLO (--yolo flag)
          ═══════════════════════════

          Same 12-round structure. LLM auto-answers every question.
          Decisions based on: project context, codebase scout,
          roadmap goals, phase dependencies, technical stack.
          Each decision tagged [AUTO | confidence: HIGH/MEDIUM/LOW].
          Low-confidence decisions flagged for human review.

          Returns: CONTEXT_GATHERED or CONTEXT_GATHERED_YOLO -->

  ### Frozen Steps — Output

  9. Write `{N}-CONTEXT.md` to phase directory:
     ```bash
     mkdir -p ".planning/phases/{N}-{slug}"
     ```

     ### Interactive Mode Output
     ```markdown
     # Discussion Context: Phase {N} — {slug}
     > Discussed: {ISO timestamp}
     > Mode: Interactive
     > Questions: {total count}
     > Decisions: {total count}

     ## Code Context
     {codebase scout findings: reusable assets, patterns, integration points}

     ## Part 1 — Adaptive Framework Decisions

     ### Outcome & Vision
     {Round 1 decisions}

     ### Audience & Stakeholders
     {Round 2 decisions}

     ### Technical Direction
     {Round 3 decisions}

     ### Integration & Dependencies
     {Round 4 decisions}

     ### User Experience & Interaction
     {Round 5 decisions}

     ### Quality & Constraints
     {Round 6 decisions}

     ## Part 2 — Gray Area Decisions

     ### {Gray Area 1 Name}
     {decisions from deep-dive}

     ### {Gray Area 2 Name}
     {decisions from deep-dive}

     {... one section per discussed gray area}

     ## User Preferences
     {aggregated themes across all rounds}

     ## Deferred Ideas
     {scope creep captured but not acted on}

     ## Open Questions
     {unresolved items for research/planning}
     ```

     ### YOLO Mode Output
     ```markdown
     # Discussion Context: Phase {N} — {slug}
     > Discussed: {ISO timestamp}
     > Mode: YOLO (autonomous)
     > Decisions: {total count}
     > Confidence: {HIGH count} high, {MEDIUM count} medium, {LOW count} low

     ## Confidence Summary
     {percentage breakdown, overall confidence rating}

     ## Needs Human Review
     {LOW confidence decisions with rationale — review these before planning}

     {... same sections as Interactive, with [AUTO | confidence: X] tags on each decision}
     ```

  10. Commit:
      ```
      git add .planning/phases/{N}-{slug}/{N}-CONTEXT.md
      git commit -m "discuss(phase-{N}): gather context — {slug} [{mode}]"
      ```

  11. Display summary:
      ```
      ## Discussion Complete: Phase {N} — {slug}

      Mode: {Interactive | YOLO}
      Part 1 (Adaptive): {N} rounds, {N} decisions
      Part 2 (Gray Areas): {N} areas, {N} decisions
      Total questions: {N}
      Total decisions: {N}

      {YOLO only:}
      Confidence: {HIGH}H / {MEDIUM}M / {LOW}L
      Human review needed: {LOW count} decisions

      Context saved to .planning/phases/{N}-{slug}/{N}-CONTEXT.md

      → Run `/sn:phase-plan {N}` to create a plan using this context.
      → Run `/sn:phase-research {N}` to investigate first.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} has comprehensive user-validated context for planning"
  ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-CONTEXT.md"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase-plan or sn:phase-research reads CONTEXT.md for user preferences and locked decisions"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "CONTEXT.md exists with decisions from both Part 1 and Part 2",
    "Interactive: minimum 60 questions asked across 12+ rounds",
    "Interactive: all 6 adaptive rounds completed",
    "Interactive: minimum 6 gray areas deep-dived",
    "YOLO: all decisions tagged [AUTO] with confidence and rationale",
    "YOLO: LOW confidence decisions collected in review section",
    "No critical ambiguities left unaddressed"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.30"
  COST_MODEL: "BEST_REASONING"
</budget>
