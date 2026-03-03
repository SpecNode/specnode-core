---
name: roadmap
version: 1.0.0
description: "Milestone and phase roadmap with dependency tracking and progress status"
type: project
output-path: ".planning/ROADMAP.md"
produced-by:
  - agent: "sn:project:new"
    when: "During project initialization after research synthesis"
  - agent: "sn:milestone:new"
    when: "When starting a new milestone, new phases appended"
  - agent: "sn-roadmapper"
    when: "During new-project or new-milestone workflow"
consumed-by:
  - agent: "sn:project:progress"
    reads: "Phase list and completion status — to render progress bar and route next action"
  - agent: "sn:phase:plan"
    reads: "Phase goal, dependencies, requirements, success criteria — to scope planning"
  - agent: "sn:roadmap:add"
    reads: "Current phase list — to determine next phase number"
  - agent: "sn:roadmap:insert"
    reads: "Existing phases — to calculate decimal insertion point"
  - agent: "user"
    reads: "Full roadmap — to understand project trajectory and current position"
---

## <purpose>
  The execution plan for the entire project — what gets built, in what order,
  and what depends on what. Without the roadmap, there is no sequencing — phases
  would be planned and executed in arbitrary order, dependencies would be missed,
  and progress tracking would be impossible. The roadmap is what makes `sn:progress`
  work and what prevents phase 10 from starting before phase 6 finishes.
</purpose>

## <scaffold>
  # Roadmap: {project_name}

  > Last updated: {YYYY-MM-DD}
  > Produced by: sn-roadmapper

  ## Milestones
  <!-- One-line summary per milestone.
       Format: - {status_emoji} **{version} {name}** — Phases {start}-{end} ({status})
       Status: (shipped {date}) | (in progress) | (planned)
       Use checkmark for shipped, rocket for in-progress, empty for planned. -->

  ## Phase Details
  <!-- One subsection per phase.
       Format:

       ### Phase {N}: {phase_name}
       **Goal:** {one sentence — what must be TRUE when this phase completes}
       **Depends on:** {Phase N} | None
       **Requirements:** {REQ-ID-1}, {REQ-ID-2}, ...
       **Success Criteria** (what must be TRUE):
         1. {Testable assertion — starts with a verb or "A/The"}
         2. {Testable assertion}
         3. {Testable assertion}
       **Plans:** {X} plans ({status})

       Rules:
       - Goal is one sentence, testable, written as "what must be TRUE"
       - Dependencies reference specific phase numbers
       - Requirements reference IDs from REQUIREMENTS.md
       - Success criteria are the verifier's checklist — every item is mechanically testable
       - Plan count updated as plans are created/completed -->

  ## Progress
  <!-- Table summarizing all phases.
       Format: | Phase | Milestone | Plans Complete | Status | Completed |
       Status: Complete | In Progress | Not started
       Completed: date or dash -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/ROADMAP.md`
  - [ ] All 3 section headers are present (Milestones, Phase Details, Progress)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Every phase has a Goal written as a testable assertion
  - [ ] Every phase has at least 2 success criteria
  - [ ] Every phase lists its dependencies (or "None")
  - [ ] Every phase links to at least one requirement ID
  - [ ] Progress table has one row per phase
</completeness>

## <quality_signals>
  ### Phase Details (Goal)
  GOOD: "**Goal:** NodeExecutor's post-execution validation becomes a zero-tolerance
        serial pipeline that catches type errors, lint violations, and test failures
        as a unified gate."
  BAD: "**Goal:** Improve validation."
  WHY: "The goal is the verifier's anchor. If it's vague, the verifier can't produce
        a meaningful pass/fail verdict. Specific goals enable specific verification."

  ### Phase Details (Success Criteria)
  GOOD: "1. After a node executes, `spn run` automatically runs linter → tsc → vitest
           in sequence; any stage failure halts the pipeline and marks the node failed.
        2. A node that produces only TypeScript warnings (no errors) is still marked
           failed — warnings are never silently passed."
  BAD: "1. Validation should work correctly.
        2. Errors should be caught."
  WHY: "Success criteria are the contract between the phase builder and the verifier.
        Vague criteria let broken implementations pass verification."
</quality_signals>
