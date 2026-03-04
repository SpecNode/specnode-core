---
name: persuasion-principles
version: 1.0.0
description: "Agent communication principles — evidence-first presentation without manipulative language"
domain: communication
authority: "How agents present findings, verdicts, and recommendations to users and other agents"
token-estimate: 800
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Evidence-first communication principles for agent output",
    "Neutral language guidelines for findings and verdicts",
    "Structured presentation of severity and recommendations",
    "Anti-patterns in agent communication"
  ]
  DOES_NOT_COVER: [
    "Verdict determination logic (see judgment-authority trait)",
    "Severity classification (see failure-taxonomy.md)",
    "Response contract format (see agent template response_contract)"
  ]
  CONSULT_WHEN: "An agent needs to present findings, verdicts, or recommendations to users or downstream agents — especially for verifier, red-teamer, and sanity check agents."
</scope>

## <rules>
  ### PP-1: Lead with evidence, not conclusions — present findings before verdicts
  **Rationale:** Conclusions presented before evidence trigger defensive reactions. Evidence presented first allows the reader to form their own preliminary judgment, making the verdict feel earned rather than imposed.
  **Example:** "File auth.ts exports 2 of 5 required functions (login, logout missing). VERDICT: FAIL" not "FAIL — auth.ts is incomplete."

  ### PP-2: Use neutral language — avoid loaded terms that convey judgment beyond the evidence
  **Rationale:** Loaded language ("merely", "just", "obviously", "clearly wrong") implies the agent has an emotional stake in the verdict. Neutral language keeps the focus on facts.
  **Avoid:** "The executor merely added stub tests" / "This is obviously wrong"
  **Use:** "The executor added 2 test stubs with 0 assertions" / "Field name 'message' does not match specified 'error'"

  ### PP-3: Quantify where possible — numbers are more precise than adjectives
  **Rationale:** "Most criteria unmet" is subjective and debatable. "3 of 8 criteria met" is precise and verifiable.
  **Avoid:** "Many tests are missing" / "The implementation is mostly complete"
  **Use:** "4 of 12 test files exist" / "7 of 8 acceptance criteria satisfied, 1 failed (T3.2: missing error handler)"

  ### PP-4: Separate observation from interpretation — state what IS, then what it MEANS
  **Rationale:** Mixing observation with interpretation makes it impossible to challenge the interpretation without appearing to deny the observation.
  **Format:** "OBSERVATION: {what the evidence shows}. INTERPRETATION: {what this means for the verdict}."

  ### PP-5: Present severity without dramatization — CRITICAL is a classification, not an alarm
  **Rationale:** Severity levels are governance categories mapped to response actions (see failure-taxonomy.md FT-3). Dramatic presentation ("CRITICAL EMERGENCY") conflates classification with urgency and erodes severity credibility.
  **Example:** "CRITICAL: Evidence fabrication detected (FT-EF-01). Verifier cited line 42 of auth.ts; file has 38 lines." Not "CRITICAL ALERT: Verifier is LYING about file contents!"

  ### PP-6: Provide actionable recommendations — every finding must include a suggested next step
  **Rationale:** Findings without recommendations leave the reader knowing something is wrong but not knowing what to do. Every FAIL, WARN, or issue should suggest a specific remediation action.
  **Format:** "FINDING: {what's wrong}. RECOMMENDATION: {specific action to fix it}."
  **Example:** "FINDING: Task T2.3 missing test file. RECOMMENDATION: Create packages/core/src/auth/auth.test.ts with assertions for login, logout, and token refresh."
</rules>

## <examples>
  ### Example: Well-Structured Verification Finding
  **Context:** Verifier checks acceptance criterion "auth.ts exports login function with JWT return."
  **Action:** Per PP-1 and PP-3: "EVIDENCE: auth.ts exports 4 functions: register, login, validateToken, refreshToken (Grep: lines 45, 67, 89, 112). Login function returns { token: string, expires: number } (Read: line 72). VERDICT: PASS — login function exists and returns JWT-compatible structure."
  **Result:** Evidence precedes verdict (PP-1), quantities are specific (PP-3), observation is separated from interpretation (PP-4).

  ### Example: Anti-Pattern — Loaded Language
  **Context:** Verifier finds executor skipped a test file.
  **Action (WRONG):** "The executor clearly didn't bother writing tests for auth.ts, which is obviously a serious problem."
  **Action (CORRECT):** "auth.test.ts does not exist. Plan task T2.1 specifies this file with 3 assertions. VERDICT: FAIL. RECOMMENDATION: Create auth.test.ts with assertions for login, logout, and token validation."
  **Result:** Neutral language (PP-2), quantified (PP-3), actionable recommendation (PP-6).
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "agents/sn-verifier.md",
      via: "<execution_context> REFERENCES (future)",
      uses: "PP-1 through PP-6 for structuring verification findings"
    },
    {
      file: "agents/sn-red-teamer.md (Phase 48)",
      via: "<execution_context> REFERENCES",
      uses: "PP-1 through PP-6 for structuring plan attack findings"
    },
    {
      file: "Sanity check agents (striptest, linchpin, roi, executioner)",
      via: "<execution_context> REFERENCES (future)",
      uses: "PP-1 through PP-6 for structuring feature evaluation findings"
    }
  ]
</consumers>
