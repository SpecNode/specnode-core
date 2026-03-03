---
name: context
version: 1.0.0
description: "Phase decision capture — locked decisions, domain context, scope boundaries, and open questions"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-CONTEXT.md"
produced-by:
  - agent: "sn-phase-discuss command"
    when: "During the questioning workflow — after user discussion produces locked decisions"
consumed-by:
  - agent: "sn-planner"
    reads: "Locked decisions, scope boundaries — to constrain plan generation (planner cannot override these)"
  - agent: "sn-phase-researcher"
    reads: "Domain context, open questions — to focus research on the right areas"
---

## <purpose>
  Captures the decisions and constraints established during the phase discussion
  before research or planning begins. CONTEXT.md is the contract between the user
  and the planner — locked decisions here are NON-NEGOTIABLE and cannot be
  overridden by research findings or planner preferences. Without this artifact,
  the planner has no guardrails and may contradict explicit user decisions.
</purpose>

## <scaffold>
  # Phase {N} Context: {phase_name}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: COMPLETE
  > Produced by: sn-phase-discuss

  ## Phase Goal
  <!-- One sentence describing what this phase delivers.
       This is the success criteria in its simplest form.
       Format: "Deliver {what} so that {why}."
       Must be specific enough that verification can confirm it. -->

  ## Domain Context
  <!-- What area of the codebase this phase affects.
       Include: directories, modules, key files, existing patterns.
       Format: prose paragraph with inline code references.
       Answer: "If someone unfamiliar with this area read only this section,
       would they know where to look?" -->

  ## Code Context
  <!-- Populated by the codebase scout (Phase 0 of the discuss workflow).
       If no scout was performed, write "No codebase scan performed."
       This section is consumed by the researcher and planner
       to avoid reinventing existing patterns. -->

  ### Reusable Assets
  <!-- Existing components, utilities, hooks, or modules that this phase
       can use instead of building from scratch. Format: bulleted list
       with file paths. -->

  ### Established Patterns
  <!-- Naming conventions, error handling patterns, file organization
       that this phase should follow for consistency. Format: bulleted
       list with examples from existing code. -->

  ### Integration Points
  <!-- Specific files, functions, or APIs where new code connects
       to existing code. Include file paths and brief description
       of the connection. -->

  ## Locked Decisions
  <!-- Decisions made during discussion that are NON-NEGOTIABLE.
       The planner cannot override these — they are constraints, not suggestions.
       Format: numbered list.
       Each: "{decision statement} — Reason: {why the user chose this}"
       If no decisions were locked, write "None — phase is open to planner discretion."
       Minimum: state explicitly even if empty. -->

  ## User Preferences
  <!-- Style, approach, or priority preferences expressed during discussion.
       These are softer than locked decisions — the planner SHOULD follow them
       but MAY deviate with justification.
       Format: bulleted list.
       Examples: "Prefer small files over monoliths", "Tests before implementation",
       "Minimize new dependencies". -->

  ## Scope Boundaries
  <!-- What is explicitly IN scope and OUT of scope for this phase.
       Format:
       ### In Scope
       - {feature, file, behavior that this phase MUST address}

       ### Out of Scope
       - {feature, file, behavior that this phase MUST NOT touch}

       Out of scope items prevent scope creep during execution.
       If the executor encounters something out-of-scope, it creates a todo instead. -->

  ## Open Questions
  <!-- Unresolved questions to investigate during the research phase.
       Format: numbered list with suggested default answer if available.
       Each: "{question} — Default: {suggested answer or 'needs research'}"
       These feed directly into the researcher's investigation agenda.
       If no open questions, write "None — discussion resolved all unknowns." -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-CONTEXT.md`
  - [ ] All 7 section headers are present (Phase Goal through Open Questions, including Code Context)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Phase Goal is a single sentence (not a paragraph, not a bullet list)
  - [ ] Locked Decisions either lists numbered items or explicitly states "None"
  - [ ] Scope Boundaries includes both "In Scope" and "Out of Scope" subsections
  - [ ] Open Questions either lists numbered items or explicitly states "None"
</completeness>

## <quality_signals>
  ### Locked Decisions
  GOOD: "1. Use Vitest, not Jest — Reason: project already uses Vitest for all 90 test files;
            switching frameworks mid-project adds unnecessary migration burden.
         2. No new npm dependencies — Reason: user wants to keep the dependency tree minimal;
            implement with stdlib and existing packages only."
  BAD: "1. Use a good testing framework.
        2. Keep things simple."
  WHY: "The planner reads locked decisions as hard constraints. Vague preferences are
        ignored; specific decisions with rationale are respected. Without specificity,
        the planner may choose Jest and add 5 new packages."

  ### Scope Boundaries
  GOOD: "### In Scope
        - `src/core/planner/PlanEngine.ts` — add validation for wave ordering
        - `src/core/planner/review/` — all peer review modules need updated scoring
        ### Out of Scope
        - `src/cli/` — CLI changes are phase 16, not this phase
        - Test infrastructure — existing test setup is sufficient"
  BAD: "### In Scope
        - The planner stuff
        ### Out of Scope
        - Other stuff"
  WHY: "The executor uses scope boundaries to decide what to touch and what to skip.
        Vague boundaries produce scope creep — the executor fixes 'nearby' issues
        that belong in a different phase."

  ### Open Questions
  GOOD: "1. Should the validation error messages be user-facing or developer-facing?
            — Default: developer-facing (internal tool, not end-user CLI)
         2. Is there an existing error type we should extend, or create a new one?
            — Default: needs research (check src/core/errors/)"
  BAD: "1. What should we do?
        2. How should it work?"
  WHY: "Open questions become the researcher's investigation agenda. Vague questions
        produce vague research. Specific questions with defaults let the researcher
        confirm or override efficiently."
</quality_signals>
