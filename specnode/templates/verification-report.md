---
name: verification-report
version: 1.0.0
description: "Phase verification report — requirement verdicts, evidence, gaps, and recommendations"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-VERIFICATION.md"
produced-by:
  - agent: "sn-verifier"
    when: "During verify-work workflow after phase execution completes"
consumed-by:
  - agent: "sn:milestone:audit"
    reads: "Requirement verdicts — to assess milestone-level coverage"
  - agent: "sn:milestone:plan-gaps"
    reads: "Gaps identified — to generate gap-closure phases"
  - agent: "user"
    reads: "Full report — to review verification quality and approve/reject phase"
---

## <purpose>
  The independent audit of whether a phase actually delivered what it promised.
  The verifier reads the phase's success criteria and requirements, then produces
  a pass/fail verdict for each with supporting evidence. Without this document,
  phase completion is self-reported by the executor — there's no independent check,
  and gaps slip through to the milestone level where they're harder to fix.
</purpose>

## <scaffold>
  # Phase {N} Verification: {phase_name}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: COMPLETE
  > Verifier: sn-verifier

  ## Verification Summary
  <!-- High-level verdict.
       Format:
       **Overall Verdict:** PASSED | PASSED_WITH_GAPS | FAILED
       **Requirements Verified:** {X}/{Y}
       **Success Criteria Met:** {X}/{Y}
       **BOM Compliance:** {percent}% (from delivery_manifest)

       One paragraph explaining the overall result. -->

  ## Requirement Verdicts
  <!-- One subsection per requirement assigned to this phase.
       Format:

       ### {REQ-ID}: {requirement_name}
       **Verdict:** PASS | FAIL | PARTIAL
       **Acceptance Criteria:**
       1. {criterion text} — **PASS** | **FAIL**: {evidence or explanation}
       2. {criterion text} — **PASS** | **FAIL**: {evidence or explanation}

       Rules:
       - Every acceptance criterion from REQUIREMENTS.md gets a verdict
       - PASS requires specific evidence (file path, test name, behavior observed)
       - FAIL requires specific explanation of what's missing
       - PARTIAL means some criteria pass and others fail — list which -->

  ## Success Criteria Verdicts
  <!-- One entry per success criterion from ROADMAP.md phase details.
       Format:
       1. "{criterion text}" — **PASS** | **FAIL**: {evidence}

       These are distinct from requirement acceptance criteria —
       success criteria come from the roadmap, not requirements. -->

  ## BOM vs Manifest Diff
  <!-- Compare the plan's infrastructure_bom against the summary's delivery_manifest.
       Format:
       | BOM Item | Manifest Status | Verdict |
       Status: Delivered | Missing | Modified
       Verdict: MATCH | MISMATCH | UNPLANNED

       Also list any manifest items NOT in the BOM (unplanned additions).
       If no BOM exists (older plans), write "N/A — plan predates BOM requirement." -->

  ## Evidence
  <!-- Concrete proof supporting the verdicts above.
       Format per evidence item:
       ### {Evidence Title}
       - **Source:** {file path, test output, or command output}
       - **Finding:** {what was observed}
       - **Supports:** {REQ-ID or SC-N}

       Minimum: one evidence item per requirement.
       Evidence must be reproducible — "I ran the tests" is not evidence,
       "vitest run src/core/execution/NodeExecutor.test.ts: 20/20 passed" is. -->

  ## Gaps
  <!-- Anything that failed verification or was not fully covered.
       Format:
       | Gap | Severity | REQ-ID | Recommended Fix |
       Severity: critical | warning | info
       If no gaps, write "No gaps identified — phase fully verified." -->

  ## Recommendations
  <!-- Actions for the next phase or milestone based on verification findings.
       Format: numbered list.
       Each: "{recommendation} — Triggered by: {gap or observation}."
       If no recommendations, write "None — phase is clean." -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-VERIFICATION.md`
  - [ ] All 7 section headers are present (Verification Summary through Recommendations)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Every requirement assigned to this phase has a verdict (PASS/FAIL/PARTIAL)
  - [ ] Every acceptance criterion has individual PASS/FAIL with evidence
  - [ ] Every success criterion from ROADMAP.md has a verdict
  - [ ] Evidence section has at least one item per requirement with reproducible proof
  - [ ] Gaps table is present (even if "No gaps identified")
</completeness>

## <quality_signals>
  ### Requirement Verdicts (Evidence)
  GOOD: "### VALID-02: Warnings as Failures
        **Verdict:** PASS
        **Acceptance Criteria:**
        1. ESLint output with 0 errors but 3 warnings causes pipeline failure —
           **PASS**: ValidationPipeline.test.ts 'warnings treated as errors' test
           (line 45) asserts pipeline.passed === false when warningCount > 0.
        2. Pipeline failure message includes warning count —
           **PASS**: Error payload contains 'N warnings detected' string (verified
           in test assertion line 52)."
  BAD: "### VALID-02: Warnings as Failures
        **Verdict:** PASS
        I checked and it works."
  WHY: "The milestone auditor reads verdicts to determine coverage. Without
        specific evidence, the auditor can't distinguish a thorough verification
        from a rubber stamp."

  ### Gaps
  GOOD: "| REVIEW-06 dashboard events | warning | REVIEW-06 | Add review:iteration
          event rendering to terminal dashboard in next milestone |"
  BAD: "| Some stuff might be missing | low | - | Fix it later |"
  WHY: "Gaps with specific REQ-IDs and recommended fixes feed directly into
        sn:milestone:plan-gaps, which generates gap-closure phases. Vague gaps
        produce vague closure phases."
</quality_signals>
