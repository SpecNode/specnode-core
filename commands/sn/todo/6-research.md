---
name: sn:todo-research
cli: sn todo research
version: 1.0.0
description: Research feasibility and impact of a todo before planning
scope: PROJECT
argument-hint: "<todo-number>"
allowed-tools:
  - Read
  - Bash
  - Grep
  - Glob
  - WebSearch
  - AskUserQuestion
---

## <intent>
  Before graduating a todo to a phase, research whether it's actually feasible
  given the current codebase, what it would break, and what the realistic scope is.
  Produces a RESEARCH.md that feeds into `sn:todo:plan`.
</intent>

## <capability>
  ROLE: TECHNICAL_RESEARCHER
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
  TEMPLATES: []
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
  ### Frozen Steps — Gather Context

  1. Parse $ARGUMENTS to extract todo number (first positional argument).
     If no todo number provided: "Usage: `/sn:todo-research <todo-number>`" — exit.
     Verify TODOS.md exists and the specified todo number is valid.
     If missing or invalid: "Todo not found." — exit.

  2. Read the todo description and any assessment data from `.planning/TODO-ASSESSMENT.md`.

  3. Read project context:
     - `.planning/PROJECT.md` — architecture, tech stack, constraints
     - `.planning/ROADMAP.md` — existing phases and dependencies
     - `.planning/STATE.md` — accumulated decisions

  ### Frozen Steps — Research

  4. **Codebase Impact Analysis:**
     - Identify files and modules the todo would touch
     - Map dependencies that could be affected
     - Flag breaking changes to existing interfaces

  5. **Feasibility Check:**
     - Can this be built with the current tech stack?
     - Are there missing dependencies or prerequisites?
     - Does it conflict with any existing phase or constraint?

  6. **Scope Estimation:**
     - Estimate number of files to create/modify
     - Estimate complexity (simple CRUD vs architectural change)
     - Flag if the todo should be split into multiple phases

  7. **Risk Assessment:**
     - What could go wrong?
     - What are the unknowns?
     - What external dependencies exist?

  8. Write research output to `.planning/TODO-RESEARCH-{id}.md`.

  9. Commit:
     ```
     git add .planning/TODO-RESEARCH-{id}.md
     git commit -m "research(todo-{id}): feasibility and impact analysis"
     ```

  10. Display summary:
     ```
     ## Research Complete — Todo #{id}

     Feasibility: {HIGH|MEDIUM|LOW}
     Impact: {files_count} files, {modules_count} modules
     Risk: {HIGH|MEDIUM|LOW}
     Recommendation: {READY_TO_PLAN|NEEDS_SPLIT|NEEDS_MORE_INFO|NOT_FEASIBLE}

     → Run `sn todo plan {id}` to graduate to a phase.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Todo researched with feasibility, impact, and risk analysis"
  ARTIFACTS: [
    ".planning/TODO-RESEARCH-{id}.md"
  ]
  NEXT_PHASE_EXPECTATION: "Research feeds into sn:todo:plan for phase graduation."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "Research file exists with all 4 analysis sections",
    "Feasibility rating is provided",
    "Risk assessment is provided"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.15"
  COST_MODEL: "BEST_REASONING"
</budget>
