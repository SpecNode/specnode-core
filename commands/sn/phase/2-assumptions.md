---
name: sn:phase-assumptions
cli: sn phase assumptions
version: 1.0.0
description: Surface assumptions about a phase approach before planning
scope: PHASE
argument-hint: "<phase-number>"
allowed-tools:
  - Read
  - Glob
  - Grep
  - AskUserQuestion
---

## <intent>
  Make the AI's implicit assumptions explicit before they get baked into a plan.
  The user should see every assumption and either confirm or correct it — preventing
  the "I didn't mean that" moment after execution is complete.
</intent>

## <capability>
  ROLE: AUDITOR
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
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: []
  <!-- Fully conversational. No workflow delegation needed. -->
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: []
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS to extract phase number.
     If no phase number provided: "Usage: `/sn:phase-assumptions <number>`" — exit.

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/ROADMAP.md` and verify phase number exists.
     If not found: "Phase {N} not in roadmap." — exit.

  4. Extract phase description and dependencies from ROADMAP.md.

  5. Read available context:
     - `.planning/PROJECT.md` — project description, tech stack
     - `.planning/REQUIREMENTS.md` — milestone requirements
     - `.planning/phases/{N}-{slug}/{N}-CONTEXT.md` (if exists — from discuss-phase)
     - `.planning/phases/{N}-{slug}/{N}-RESEARCH.md` (if exists — from research-phase)
     - Dependency phase summaries (if predecessor phases are complete)

  6. Scan codebase for indicators related to phase description:
     - Search for relevant file names, function names, patterns.
     - Read 2-3 most relevant files to understand current state.

  7. Generate assumptions list. For each assumption, categorize as:
     - **TECH** — technology choice, library, framework assumption
     - **ARCH** — architecture pattern, file structure, code organization
     - **SCOPE** — what's included vs excluded in this phase
     - **DEP** — dependency on other phases, services, or infrastructure
     - **UX** — user experience, behavior, or interface assumption

  8. Display assumptions to user:
     ```
     ## Assumptions for Phase {N}: {slug}

     I would approach this phase with these assumptions.
     Please confirm or correct each one.

     ### Technology
     1. [TECH] {assumption} — {why I assume this}
     2. [TECH] {assumption} — {why I assume this}

     ### Architecture
     3. [ARCH] {assumption} — {why I assume this}

     ### Scope
     4. [SCOPE] {assumption} — {why I assume this}
     5. [SCOPE] {assumption} — {why I assume this}

     ### Dependencies
     6. [DEP] {assumption} — {why I assume this}

     ### User Experience
     7. [UX] {assumption} — {why I assume this}

     ---
     Which assumptions need correcting?
     ```

  9. Ask user via AskUserQuestion:
     - "Which assumptions are wrong or need adjustment?" (free text)
     - Allow user to reference by number.

  10. If user provides corrections:
      - Acknowledge each correction.
      - Display corrected assumptions list.
      - Ask: "Anything else to adjust, or are these correct now?"

  11. Once user confirms:
      - No artifacts written (this is conversational only).
      - Display next steps:
        ```
        Assumptions confirmed. These will inform planning.

        → Run `/sn:phase-plan {N}` to create a plan with these assumptions.
        → Run `/sn:phase-discuss {N}` for deeper context gathering.
        → Run `/sn:phase-research {N}` to investigate unknowns.
        ```
</logic>

## <contract_out>
  PRODUCED_STATE: "AI assumptions surfaced and user-validated"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "sn:phase:plan incorporates validated assumptions into its planning context"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "At least 5 assumptions were surfaced across multiple categories",
    "User was given opportunity to correct assumptions",
    "Final assumption set was confirmed by user"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.08"
  COST_MODEL: "BEST_REASONING"
</budget>
