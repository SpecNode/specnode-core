---
name: uat
version: 1.0.0
description: "User acceptance testing — test scenarios, acceptance criteria, results, and verdict"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-UAT.md"
produced-by:
  - agent: "verify-work workflow"
    when: "During Phase B of verification — after automated checks pass, before final verdict"
consumed-by:
  - agent: "user"
    reads: "Test scenarios, acceptance criteria — to perform manual testing"
  - agent: "sn-verifier"
    reads: "Test results, verdict — to determine phase pass/fail"
---

## <purpose>
  Structures user acceptance testing so that verification is not just "does it
  compile" but "does it work as the user expects." UAT.md translates plan
  acceptance criteria into testable scenarios the user can run manually. Without
  this artifact, verification relies entirely on automated checks, which cannot
  catch UX issues, workflow gaps, or misunderstood requirements.
</purpose>

## <scaffold>
  # Phase {N} UAT: {phase_name}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: DRAFT | COMPLETE
  > Produced by: verify-work workflow

  ## Test Scenarios
  <!-- Numbered user stories with concrete steps and expected behavior.
       Format per scenario:
       ### Scenario {N}: {short_title}
       **As a** {user role}
       **I want to** {action}
       **So that** {outcome}

       **Steps:**
       1. {action to take}
       2. {next action}
       3. {verify result}

       **Expected:** {what should happen}

       Minimum: 3 scenarios. Cover the happy path, one edge case, and one error case. -->

  ## Acceptance Criteria
  <!-- Restated from PLAN.md for user testing convenience.
       Format: numbered checklist.
       Each: "- [ ] {criterion from plan} — Test: {which scenario above covers this}"
       Every criterion must map to at least one test scenario.
       If a criterion cannot be manually tested, note "Automated only — covered by {test file}". -->

  ## Test Results
  <!-- Filled in by the user or verifier after testing.
       Format per scenario:
       | Scenario | Result | Notes |
       |----------|--------|-------|
       | {N}: {title} | PASS / FAIL | {observations, screenshots, or "clean"} |

       All scenarios must have results before verdict can be issued.
       FAIL results must include enough detail to reproduce the issue. -->

  ## User Feedback
  <!-- Freeform notes from the user during testing.
       Format: prose or bulleted list.
       Captures things that technically pass but feel wrong, UX concerns,
       suggestions for improvement, or positive observations.
       If no feedback, write "No additional feedback — acceptance criteria met cleanly." -->

  ## Verdict
  <!-- Final acceptance decision.
       Format: **{ACCEPTED | NEEDS_CHANGES | REJECTED}**
       followed by a one-sentence justification.

       ACCEPTED = all scenarios PASS, all criteria met, no blocking feedback.
       NEEDS_CHANGES = some scenarios FAIL or feedback identifies issues that must be fixed.
       REJECTED = fundamental misalignment with requirements — phase needs re-planning.

       If NEEDS_CHANGES, list the specific changes required as a numbered list below. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-UAT.md`
  - [ ] All 5 section headers are present (Test Scenarios through Verdict)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Test Scenarios has at least 3 scenarios (happy path, edge case, error case)
  - [ ] Every Acceptance Criteria item maps to at least one test scenario
  - [ ] Test Results table has one row per scenario
  - [ ] Verdict is one of ACCEPTED, NEEDS_CHANGES, or REJECTED with justification
</completeness>

## <quality_signals>
  ### Test Scenarios
  GOOD: "### Scenario 1: Assess todos with mixed priorities
        **As a** developer using SpecNode
        **I want to** run `sn todo assess` on a project with 5 pending todos of varying priority
        **So that** I see a ranked table showing which todo to tackle first

        **Steps:**
        1. Ensure `.planning/todos/pending/` has 5 todos (2 high, 2 medium, 1 low priority)
        2. Run `sn todo assess`
        3. Verify output is a table sorted by assessment score (highest first)

        **Expected:** Table with 5 rows, high-priority todos scored highest, no errors."
  BAD: "### Scenario 1: Test the feature
        **Steps:**
        1. Run the command
        **Expected:** It works."
  WHY: "The user follows these scenarios step-by-step. Vague scenarios produce
        incomplete testing — the user doesn't know what to check, misses edge
        cases, and 'it works' provides no evidence for the verifier."

  ### Acceptance Criteria
  GOOD: "- [ ] `sn todo assess` exits 0 and prints a scored table — Test: Scenario 1
        - [ ] Empty todo directory produces a helpful error, not a crash — Test: Scenario 3
        - [ ] Assessment scores are deterministic (same input = same output) — Test: Scenario 2"
  BAD: "- [ ] Feature works as expected
        - [ ] No bugs"
  WHY: "Acceptance criteria must be specific enough to produce a PASS/FAIL verdict.
        'Works as expected' is unfalsifiable. Specific behaviors tied to scenarios
        create a clear audit trail from criterion to evidence."
</quality_signals>
