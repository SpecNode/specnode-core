---
name: requirements
version: 1.0.0
description: "Milestone requirements with traceability to phases and verification status"
type: project
output-path: ".planning/REQUIREMENTS.md"
produced-by:
  - agent: "sn:project:new"
    when: "During project initialization, derived from PROJECT.md problem statement"
  - agent: "sn:milestone:new"
    when: "When starting a new milestone, new requirements appended"
consumed-by:
  - agent: "sn-planner"
    reads: "Requirements assigned to current phase — to ensure plan covers them"
  - agent: "sn-verifier"
    reads: "Requirements with acceptance criteria — to produce pass/fail verdicts"
  - agent: "sn:milestone:audit"
    reads: "Full traceability matrix — to identify coverage gaps"
  - agent: "user"
    reads: "Requirement status — to track what's satisfied and what's pending"
---

## <purpose>
  The single source of truth for what the project must deliver and whether it
  has been delivered. Every requirement links to the phase that implements it
  and the verification that confirms it. Without this document, there is no
  way to know if the project is complete — phases would ship without anyone
  tracking whether they actually satisfied a real need.
</purpose>

## <scaffold>
  # Requirements: {project_name}

  > Milestone: {milestone_version}
  > Last updated: {YYYY-MM-DD}
  > Status: {X}/{Y} satisfied
  > Produced by: sn:project:new

  ## Overview
  <!-- One paragraph summarizing the requirement set for this milestone.
       State total count, how many are satisfied, how many are pending.
       Reference the milestone goal. -->

  ## Requirements
  <!-- One subsection per requirement.
       Format per requirement:

       ### {REQ-ID}: {requirement_name}
       **Description:** What must be true when this requirement is satisfied.
       **Acceptance Criteria:**
       1. {Testable criterion — starts with a verb}
       2. {Testable criterion}
       3. {Testable criterion}
       **Phase:** {N} — {phase_name} | Unassigned
       **Status:** Pending | Satisfied | Partial
       **Verified:** {YYYY-MM-DD} | Not yet

       Rules:
       - REQ-IDs use a namespace prefix (e.g., INTENT-01, VALID-02, MCP-03)
       - Every acceptance criterion must be testable by the verifier agent
       - "Satisfied" means ALL acceptance criteria pass, not just some
       - Partial means some criteria pass — list which ones -->

  ## Traceability Matrix
  <!-- Table mapping requirements to phases and verification status.
       Format: | REQ-ID | Phase | Status | Verified Date |
       Sort by REQ-ID.
       This is the summary view — details are in the Requirements section above. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/REQUIREMENTS.md`
  - [ ] All 3 section headers are present (Overview, Requirements, Traceability Matrix)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Every requirement has a unique REQ-ID with namespace prefix
  - [ ] Every requirement has at least 2 testable acceptance criteria
  - [ ] Traceability Matrix contains one row per requirement
  - [ ] Overview states the satisfied/total count accurately
</completeness>

## <quality_signals>
  ### Requirements (individual entries)
  GOOD: "### VALID-02: Warnings as Failures
        **Description:** The validation pipeline treats ESLint warnings as failures,
        not just errors. Any warning count > 0 fails the pipeline.
        **Acceptance Criteria:**
        1. ESLint output with 0 errors but 3 warnings causes pipeline failure
        2. Pipeline failure message includes warning count
        3. No code path bypasses warning detection
        **Phase:** 7 — Strict Code Tester
        **Status:** Satisfied
        **Verified:** 2026-02-24"
  BAD: "### VALID-02: Warnings
        **Description:** Handle warnings properly.
        **Acceptance Criteria:**
        1. Warnings should be handled
        **Phase:** TBD
        **Status:** Pending"
  WHY: "Specific acceptance criteria let the verifier write deterministic tests.
        Vague criteria produce 'I think it works' verdicts."

  ### Traceability Matrix
  GOOD: "| VALID-02 | Phase 7 | Satisfied | 2026-02-24 |
        | VALID-03 | Phase 7 | Satisfied | 2026-02-24 |
        | MCP-01   | Phase 9 | Satisfied | 2026-02-24 |"
  BAD: "| VALID-02 | Done | Yes |"
  WHY: "Phase assignment enables the milestone auditor to check coverage.
        Without phase links, gaps are invisible."
</quality_signals>
