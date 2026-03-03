---
name: milestone
version: 1.0.0
description: "Milestone retrospective — planned vs delivered, phase summaries, metrics, and lessons"
type: milestone
output-path: ".planning/milestones/milestone-{version}.md"
produced-by:
  - agent: "sn:milestone:complete"
    when: "When closing a milestone after all phases are verified"
consumed-by:
  - agent: "sn:milestone:new"
    reads: "Lessons learned, carry-forward items — to inform next milestone planning"
  - agent: "sn:milestone:audit"
    reads: "Phase verdicts, coverage data — to validate milestone completeness"
  - agent: "user"
    reads: "Full retrospective — to review what was accomplished and what to improve"
---

## <purpose>
  The permanent record of what a milestone intended to deliver versus what it
  actually delivered. Without this document, completed milestones become opaque —
  lessons are lost, carry-forward items are forgotten, and the same mistakes
  repeat in the next milestone. The retrospective is what makes each milestone
  smarter than the last.
</purpose>

## <scaffold>
  # Milestone {version}: {milestone_name}

  > Shipped: {YYYY-MM-DD}
  > Phases: {start}-{end}
  > Plans executed: {N}
  > Status: COMPLETE
  > Produced by: sn:milestone:complete

  ## Milestone Goal
  <!-- One paragraph restating the milestone goal from ROADMAP.md.
       This is the yardstick for the Planned vs Delivered comparison below. -->

  ## Phase Summary
  <!-- Table summarizing every phase in the milestone.
       Format: | Phase | Name | Plans | Status | Verdict |
       Verdict: PASSED | PASSED_WITH_GAPS | FAILED
       Include gap-closure phases (e.g., 5.1, 12) if any. -->

  ## Planned vs Delivered
  <!-- Two-column comparison.
       Format:

       ### What Was Planned
       - {requirement or feature promised in ROADMAP.md}

       ### What Was Delivered
       - {requirement or feature actually shipped, with evidence}

       ### Delta
       - {anything planned but not delivered — with explanation}
       - {anything delivered but not planned — with justification}

       If delta is empty, write "No delta — all planned items delivered." -->

  ## Requirements Coverage
  <!-- Table mapping requirements to final status.
       Format: | REQ-ID | Requirement | Status | Verified |
       Status: Satisfied | Partial | Not Started
       This is the milestone-level rollup of REQUIREMENTS.md. -->

  ## Key Decisions Made
  <!-- Significant decisions from this milestone that affect future work.
       Format: numbered list.
       Each: "{decision} — Rationale: {why}. Impact: {what this constrains going forward}."
       Only include decisions with ongoing relevance — not ephemeral implementation choices. -->

  ## Metrics
  <!-- Quantitative summary.
       Format:
       - Total plans executed: {N}
       - Total requirements satisfied: {X}/{Y}
       - Phases with gaps: {list or "None"}
       - Average plans per phase: {N}
       - Execution period: {start_date} to {end_date} -->

  ## Lessons Learned
  <!-- What went well, what didn't, what to change.
       Format:

       ### What Worked
       - {practice or approach that should continue}

       ### What Didn't Work
       - {problem encountered and its root cause}

       ### Changes for Next Milestone
       - {specific process change to adopt}

       Minimum: 2 items per subsection. -->

  ## Carry-Forward Items
  <!-- Anything that transfers to the next milestone.
       Format: bulleted list.
       Each: "- [{priority}] {item description}"
       Priority: critical | high | low
       If nothing carries forward, write "None — milestone is self-contained." -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/milestones/milestone-{version}.md`
  - [ ] All 8 section headers are present (Milestone Goal through Carry-Forward Items)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Phase Summary table has one row per phase in the milestone
  - [ ] Requirements Coverage table accounts for every requirement assigned to this milestone
  - [ ] Planned vs Delivered includes a Delta subsection (even if "No delta")
  - [ ] Lessons Learned has at least 2 items per subsection (What Worked, What Didn't, Changes)
  - [ ] Metrics section includes total plans executed and requirements satisfied counts
</completeness>

## <quality_signals>
  ### Planned vs Delivered (Delta)
  GOOD: "### Delta
        - REVIEW-06 (review dashboard real-time updates) was descoped — terminal
          dashboard event rendering already covers this via `review:iteration` events.
          Formally moved to backlog as low priority.
        - Phase 12 (gap closure) and Phase 13 (MCP bootstrap) were unplanned additions —
          identified during milestone audit as integration gaps."
  BAD: "### Delta
        - Everything was delivered as planned."
  WHY: "Honest delta reporting prevents institutional self-deception. If gaps exist
        but aren't documented, the next milestone inherits hidden debt."

  ### Lessons Learned
  GOOD: "### What Didn't Work
        - Phase 10 required 6 plans instead of the estimated 4 because the red-team
          audit surfaced prompt injection and ADR precision gaps not caught in initial
          planning. Root cause: initial plan skipped security threat modeling.
        ### Changes for Next Milestone
        - All phases with LLM-facing interfaces must include a security threat model
          in the research phase before planning begins."
  BAD: "### What Didn't Work
        - Some phases took longer than expected."
  WHY: "Specific lessons with root causes produce actionable changes. Vague observations
        produce no process improvement."
</quality_signals>
