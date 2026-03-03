---
name: sn:todo-plan
cli: sn todo plan
version: 2.0.0
description: Graduate a todo into a phase — exits todo domain, enters phase domain
scope: PROJECT
argument-hint: "<feature-number or slug>"
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  The one-way door. Takes a todo that has been assessed (and optionally researched)
  and graduates it into a proper phase on the roadmap. After this, the todo is no
  longer a todo — it lives in phase domain under `sn plan` / `sn run` / `sn status`.
  The todo file moves from `pending/` to `done/` with a completion stamp.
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
  CONSTRAINTS: [
    "@.specnode/project/constraints.json"
  ]
</inheritance>

## <execution_context>
  WORKFLOWS: []
  TEMPLATES: ["specnode/templates/todo.md"]
  REFERENCES: []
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
  ### Frozen Steps — Validate Readiness

  1. Parse $ARGUMENTS to extract identifier (feature number or slug).
     If no identifier provided: "Usage: `/sn:todo-plan <feature-number or slug>`" — exit.

  2. Find the todo file in `.planning/todos/pending/`:
     - If identifier is a number: match files starting with `{number}-`.
     - If identifier is a string: match files containing the slug.
     If no match: "No pending todo matching '{identifier}'." — exit.

  3. Read the todo file. Parse YAML frontmatter and body sections.
     Extract: title, area, tier, priority, feature, slug, depends_on, files.

  4. Check todo has been assessed:
     - Look for assessment report in `.planning/assessments/` matching the
       feature number or slug.
     - If not assessed: "Todo should be assessed first. Run `/sn:todo-assess` first." — continue with warning (not a hard block).

  5. Check assessment recommendation (if assessment exists):
     - If recommendation is DROP: "This todo was recommended for dropping. Override? (y/n)"
     - If recommendation is DEFER: "This todo was deferred. Promote anyway? (y/n)"

  6. Check for research (optional but recommended):
     - If `.planning/TODO-RESEARCH-{feature or slug}.md` exists, load it for context.
     - If not: warn "No research found. Consider `/sn:todo-research {id}` first." — continue.

  ### Frozen Steps — Graduate to Phase

  7. Determine phase number:
     - Read ROADMAP.md, find the last phase number.
     - New phase = last phase + 1.

  8. Ask user for phase details via AskUserQuestion:
     - Phase name (suggest from todo title)
     - Feature slug (use todo slug if available)
     - Feature number (use todo feature if available, else next available)
     - Milestone assignment (current or next)

  9. Create phase entry in ROADMAP.md:
     ```markdown
     ### Phase {N}: {name}
     **Goal**: {from todo Problem + Solution sections}
     **Depends on**: {from todo depends_on field + research, if available}
     **Requirements**: TBD
     **Feature**: #{number} `{slug}`
     **Success Criteria** (what must be TRUE):
       {derived from todo Problem + Solution + assessment}
     **Plans**: 0/TBD
     ```

  10. Create phase directory:
      ```bash
      mkdir -p .planning/phases/{N}-{slug}
      ```

  11. Add completion stamp to todo frontmatter and move to done/:
      - Add `completed: {ISO-8601 timestamp}` to frontmatter.
      - Add `delivered_by:` block with `phase: {N}`, `commit: TBD`, `verified: false`.
      ```bash
      mv .planning/todos/pending/{filename} .planning/todos/done/{filename}
      ```

  12. Update STATE.md with the graduation decision.

  13. Commit:
      ```bash
      git add .planning/todos/ .planning/ROADMAP.md .planning/STATE.md .planning/phases/{N}-{slug}
      git commit -m "todo: graduate #{feature} to Phase {N} ({slug})"
      ```

  14. Display summary:
      ```
      ## Todo Graduated to Phase

      Todo: #{feature} — {title}
      Phase: {N} — {name}
      Slug: {slug}
      Milestone: {milestone}

      → Run `/sn:phase-plan {N}` to start planning the phase.
      → The todo domain is done. Phase domain takes over.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Todo graduated to phase. Todo file moved to done/ with completion stamp."
  ARTIFACTS: [
    ".planning/ROADMAP.md (modified — new phase added)",
    ".planning/todos/done/{filename} (moved from pending/ with completion stamp)",
    ".planning/STATE.md (modified — graduation recorded)",
    ".planning/phases/{N}-{slug}/ (created)"
  ]
  NEXT_PHASE_EXPECTATION: "User runs sn:phase-research or sn:phase-plan on the new phase."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "New phase exists in ROADMAP.md with Goal and Success Criteria",
    "Phase directory created",
    "Todo file moved from pending/ to done/ with completion stamp",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.10"
  COST_MODEL: "BEST_REASONING"
</budget>
