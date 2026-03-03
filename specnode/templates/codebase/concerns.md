---
name: codebase-concerns
version: 1.0.0
description: "Technical debt, risks, fragile areas, and security concerns in the codebase"
type: codebase
output-path: ".planning/codebase/concerns.md"
produced-by:
  - agent: "sn-mapper-worker"
    when: "During map-codebase workflow, concerns variant"
consumed-by:
  - agent: "sn-plan-checker"
    reads: "Known fragile areas — to flag plans that touch high-risk code"
  - agent: "sn-phase-researcher"
    reads: "Technical debt — to factor into approach risk assessment"
  - agent: "sn:phase:assess-plan"
    reads: "Security concerns — to include in red-team audit"
---

## <purpose>
  The honest inventory of what's wrong, fragile, or risky in the codebase.
  Without this, agents treat every file as equally safe to modify, plans
  ignore known fragile areas, and security vulnerabilities go unaddressed.
  The concerns map is the plan-checker's primary input for flagging risky
  changes and the assessor's input for red-team audits.
</purpose>

## <scaffold>
  # Codebase Concerns

  > Scanned: {YYYY-MM-DD}
  > Status: COMPLETE
  > Mapper: sn-mapper-worker (concerns)

  ## Technical Debt
  <!-- Known shortcuts, workarounds, or suboptimal implementations.
       Format per item:
       ### {Debt Title}
       - **Location:** {file path(s)}
       - **Description:** {what's wrong and why it exists}
       - **Impact:** {what breaks or degrades if this isn't fixed}
       - **Severity:** low | medium | high
       - **Fix complexity:** trivial | small | medium | large

       Only include debt with real impact — not stylistic preferences. -->

  ## Fragile Areas
  <!-- Code that's disproportionately risky to modify.
       Format per area:
       ### {Area Name}
       - **Location:** {file path(s)}
       - **Why fragile:** {what makes this code risky to change}
       - **Symptoms when broken:** {what goes wrong}
       - **Safe modification guidance:** {how to change this code safely}

       Examples: tightly coupled modules, code with no tests, implicit contracts. -->

  ## Security Concerns
  <!-- Potential security vulnerabilities or weak points.
       Format per concern:
       ### {Concern Title}
       - **Location:** {file path(s)}
       - **Risk:** {what could go wrong}
       - **Current mitigation:** {what's in place now, if anything}
       - **Severity:** low | medium | high | critical

       Include: input validation gaps, dependency vulnerabilities,
       secret handling, privilege boundaries. -->

  ## Dependency Risks
  <!-- Dependencies that pose maintenance or security risk.
       Format: table | Package | Version | Risk | Notes |
       Risk types: outdated, vulnerability, unmaintained, large surface area.
       Only flag dependencies with actual known issues. -->

  ## Performance Bottlenecks
  <!-- Known or suspected performance problems.
       Format per bottleneck:
       ### {Bottleneck Title}
       - **Location:** {file path(s)}
       - **Symptom:** {observable performance impact}
       - **Cause:** {root cause if known, or "suspected: {hypothesis}"}
       - **Severity:** low | medium | high

       Only include measured or reproducibly observed issues. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/codebase/concerns.md`
  - [ ] All 5 section headers are present (Technical Debt through Performance Bottlenecks)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Every concern includes specific file path(s)
  - [ ] Every concern has a severity rating
  - [ ] Security Concerns section is populated (or explicitly states "No known security concerns — {justification}")
  - [ ] Fragile Areas includes modification guidance for each area
</completeness>

## <quality_signals>
  ### Fragile Areas
  GOOD: "### StateManager Migration
        - **Location:** src/core/StateManager.ts:_migrateExistingDb()
        - **Why fragile:** Migration runs on every startup. New columns must use
          ALTER TABLE with DEFAULT values to avoid breaking existing databases.
          Column order matters for the INSERT statements in other methods.
        - **Symptoms when broken:** Database corruption, silent data loss, app crash on startup.
        - **Safe modification guidance:** Always add new columns via ALTER TABLE ADD COLUMN
          with a DEFAULT. Never modify existing columns. Test with a real state.db from
          a previous version."
  BAD: "### Database
        - The database code is complex and could break."
  WHY: "Specific fragility descriptions with modification guidance prevent agents from
        introducing breaking changes. Generic warnings are ignored because they're
        not actionable."

  ### Security Concerns
  GOOD: "### MCP Prompt Injection
        - **Location:** src/core/connectivity/mcp/ToolAdapter.ts
        - **Risk:** MCP tool responses are injected into LLM prompts. A malicious MCP
          server could craft responses that hijack the planner's output.
        - **Current mitigation:** ToolAdapter sanitizes JSON schema keywords but does
          not sanitize response content. PeerReviewOrchestrator checks for injection
          in Critic prompts (added Phase 10-06).
        - **Severity:** medium"
  BAD: "### Security
        - There might be security issues with external tools."
  WHY: "The assessor's red-team audit uses this section. Vague security notes produce
        vague audits. Specific threat descriptions enable specific countermeasures."
</quality_signals>
