---
name: retrospective
version: 1.0.0
description: "Milestone lessons learned — what went well, what went poorly, process improvements, and metrics"
type: milestone
output-path: ".planning/RETROSPECTIVE-v{version}.md"
produced-by:
  - agent: "sn-milestone-complete command"
    when: "When closing a milestone after all phases are verified and milestone.md is written"
consumed-by:
  - agent: "user"
    reads: "Full document — to review milestone outcomes and approve process changes"
  - agent: "sn-phase-researcher"
    reads: "Process improvements, technical debt — to apply lessons to future milestone planning"
---

## <purpose>
  Captures what the team learned during a milestone so that future milestones
  improve. The milestone.md records WHAT was delivered; the retrospective records
  HOW the delivery went and what to change. Without this artifact, the same process
  mistakes repeat every milestone — slow phases stay slow, debt accumulates
  silently, and improvements are anecdotal instead of tracked.
</purpose>

## <scaffold>
  # Retrospective: Milestone v{version}

  > Milestone: v{version}
  > Date: {YYYY-MM-DD}
  > Status: COMPLETE
  > Produced by: sn-milestone-complete

  ## Milestone Summary
  <!-- What was delivered and over what timeline.
       Format: 1-2 paragraphs covering:
       - Milestone goal (from ROADMAP.md)
       - Number of phases and plans executed
       - Start and end dates
       - One-sentence verdict: did it meet the goal? -->

  ## What Went Well
  <!-- 3-5 practices, decisions, or outcomes that should continue.
       Format: numbered list.
       Each: "{what happened} — Evidence: {specific data or example}"
       Must have concrete evidence — not just "things were good."
       Minimum: 3 items. -->

  ## What Went Poorly
  <!-- 3-5 problems, delays, or failures with root cause analysis.
       Format: numbered list.
       Each: "{what happened} — Root cause: {why it happened}. Impact: {what it cost}"
       Must identify root cause — not just symptoms.
       Minimum: 3 items. -->

  ## Process Improvements
  <!-- Specific changes to make for the next milestone.
       Format: numbered list.
       Each: "{change to implement} — Addresses: {which 'What Went Poorly' item}"
       Every improvement must trace back to a specific problem above.
       These get copied into the next milestone's planning constraints. -->

  ## Technical Debt Incurred
  <!-- Items deferred during this milestone with estimated cost to address.
       Format: numbered list.
       Each: "- [{severity}] {description} — Estimated effort: {hours or phase fraction}"
       Severity: critical (must fix next milestone) | medium (should fix soon) | low (backlog)
       If no debt, write "None — milestone is debt-free." -->

  ## Key Metrics
  <!-- Quantitative summary of milestone execution.
       Format:
       - Phases completed: {N} (planned: {M})
       - Total plans executed: {N}
       - Tests added: {N} (total suite: {M})
       - Execution period: {start_date} to {end_date} ({N} days)
       - Gap-closure phases: {list or "None"}
       - Unplanned additions: {list or "None"} -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/RETROSPECTIVE-v{version}.md`
  - [ ] All 6 section headers are present (Milestone Summary through Key Metrics)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] What Went Well has at least 3 items with evidence
  - [ ] What Went Poorly has at least 3 items with root cause and impact
  - [ ] Process Improvements items trace back to specific What Went Poorly entries
  - [ ] Technical Debt items include severity and estimated effort
  - [ ] Key Metrics includes phases completed, plans executed, and execution period
</completeness>

## <quality_signals>
  ### What Went Poorly
  GOOD: "1. Phase 10 required 6 plans instead of estimated 4 — Root cause: initial research
            skipped security threat modeling, so the red-team audit surfaced prompt injection
            and ADR precision gaps that required 2 additional fix plans. Impact: 2 extra
            execution cycles, ~40 minutes additional wall time.
         2. Phase 12 was entirely unplanned — Root cause: milestone audit revealed integration
            gaps between MCP and execution engine that weren't visible at phase level.
            Impact: 1 full unplanned phase added mid-milestone."
  BAD: "1. Some phases took longer than expected.
        2. We had to add an extra phase."
  WHY: "Root cause analysis produces actionable improvements. 'Took longer' is a symptom,
        not a cause — it produces no process change. 'Skipped threat modeling' produces
        a specific rule: 'All LLM-facing phases must include security review.'"

  ### Process Improvements
  GOOD: "1. Add security threat model to research phase for all phases with LLM-facing
            interfaces — Addresses: item 1 (missing threat modeling caused plan overruns)
         2. Run milestone-level integration audit after every 3 phases, not just at
            milestone close — Addresses: item 2 (late gap discovery caused unplanned phase)"
  BAD: "1. Do better next time.
        2. Plan more carefully."
  WHY: "Improvements must be specific enough to implement. 'Do better' is not an action.
        'Add threat model to research phase' is a concrete process change that can be
        checked for compliance in the next milestone."

  ### Technical Debt Incurred
  GOOD: "1. [medium] ToolAdapter union type collapsing is a heuristic — picks first non-null
            type, may lose information for complex unions. Estimated effort: 2-3 hours to
            implement proper union merging.
         2. [low] No telemetry for MCP connection failures — silent fallback makes debugging
            hard. Estimated effort: 1 hour to add structured logging."
  BAD: "1. Some stuff needs cleanup."
  WHY: "Debt items with severity and effort estimates let the next milestone planner
        decide what to pay down. Vague items get ignored because there's no way to
        prioritize or schedule them."
</quality_signals>
