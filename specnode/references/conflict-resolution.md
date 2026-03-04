---
name: conflict-resolution
version: 1.1.0
description: "Formal priority hierarchy for resolving inter-agent disagreements in multi-agent verification and execution pipelines"
domain: pipeline
authority: "Conflict resolution between agents, severity override rules, escalation protocol, AUTO_FIXABLE classification"
token-estimate: 1000
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "5-level agent priority hierarchy",
    "Conflict resolution procedure for disagreeing agents",
    "Appeal rules and escalation triggers",
    "Security veto authority"
  ]
  DOES_NOT_COVER: [
    "Individual agent scope boundaries (see agent files)",
    "Iron Law definitions (see iron-laws.md)",
    "Verification swarm coordination mechanics (see Phase 50 workflow)"
  ]
  CONSULT_WHEN: "Two agents produce conflicting verdicts about the same artifact, or a verification swarm coordinator needs to synthesize disagreeing worker outputs, or the revision loop needs to classify issues as AUTO_FIXABLE vs MANUAL."
</scope>

## <rules>
  ### CR-1: Priority hierarchy (highest to lowest) — security-auditor > verifier > plan-checker > planner > executor
  **Rationale:** The hierarchy reflects accountability distance from the artifact. The security auditor protects the system. The verifier validates objectively. The plan-checker audits the plan. The planner designs the plan. The executor implements it. Higher-priority agents have broader perspective and less incentive to approve their own work.

  ### CR-2: When two agents disagree, the higher-priority agent's verdict prevails
  **Rationale:** Clear precedence eliminates debate loops. Without a defined hierarchy, conflicting verdicts create deadlocks that require human intervention for every disagreement.
  **Example:** Verifier says FAIL on criterion T3.2. Executor says the implementation satisfies the criterion. Per CR-1, verifier's FAIL prevails. Executor must revise.

  ### CR-3: A lower-priority agent may appeal with NEW evidence only — re-argument of existing evidence is not an appeal
  **Rationale:** Appeals without new evidence are re-litigation, not resolution. New evidence means information the higher-priority agent did not have when making its verdict — a file it didn't read, a test it didn't run, a constraint it wasn't aware of.
  **Valid appeal:** "Verifier did not check line 42 where the error handler exists — here is the evidence: [Read output]."
  **Invalid appeal:** "The implementation is close enough to pass — verifier should reconsider."

  ### CR-4: Ties at the same priority level escalate to human decision
  **Rationale:** Agents at the same priority level have equal authority. Neither can override the other. The human (project owner) is the tiebreaker for same-level conflicts.
  **Example:** Two verification workers (criteria-checker and bom-auditor) produce conflicting assessments of the same artifact. The swarm coordinator logs both and escalates.

  ### CR-5: Security veto is absolute — a CRITICAL or HIGH security finding halts the pipeline regardless of other verdicts
  **Rationale:** Security supersedes all other concerns. A functionally correct, well-tested artifact with a credential leak is still a security failure. The security auditor's BLOCKED verdict cannot be overridden by any other agent.
  **Scope:** Only applies when security_gate is enabled (Phase 59, Pro feature).

  ### CR-6: Every conflict resolution must be logged with both verdicts and the resolution rationale
  **Rationale:** Conflict logs provide audit trails for retrospectives and enable detection of systematic disagreement patterns between agents. If the same two agents conflict repeatedly, the underlying rules need refinement.
  **Log format:**
  ```
  CONFLICT: {agent_a} says {verdict_a} | {agent_b} says {verdict_b}
  RESOLUTION: {winning_verdict} per CR-{N}
  RATIONALE: {why the winning verdict prevails — cite evidence or hierarchy}
  ```
</rules>

## <patterns>
  ### CR-PATTERN-1: Verification Swarm Conflict Resolution
  **Trigger:** Two or more verification workers produce different verdicts for the same criterion.
  **Steps:**
  1. Swarm coordinator collects all worker verdicts
  2. If workers are at different priority levels: apply CR-2, higher priority prevails
  3. If workers are at the same level: check if either has stronger evidence (more specific, first-hand)
  4. If evidence strength is equal: escalate to human per CR-4
  5. Log the conflict per CR-6
  **Outcome:** Single synthesized verdict with documented conflict resolution trail.

  ### CR-PATTERN-2: Executor-Verifier Disagreement
  **Trigger:** Executor claims task is complete; verifier says it fails a criterion.
  **Steps:**
  1. Verifier's FAIL prevails per CR-1 (verifier > executor)
  2. Executor may appeal with new evidence per CR-3 (e.g., "check line 42 which was added after your initial review")
  3. If appeal has new evidence: verifier re-examines the specific criterion with new evidence
  4. If no new evidence: executor must revise and resubmit
  **Outcome:** Either executor fixes the issue or provides evidence that changes the verdict.

  ### CR-PATTERN-3: Revision Loop AUTO_FIXABLE Classification
  **Trigger:** execute-phase revision loop receives NEEDS_REVISION from verify-work workflow.
  **Steps:**
  1. For each FAIL/WARN item, classify as AUTO_FIXABLE or MANUAL.
  2. AUTO_FIXABLE criteria (deterministic fix exists):
     - Missing file that should exist (create it from plan spec)
     - Wrong export name (rename it)
     - Missing import statement (add it)
     - Empty function body (fill from plan specification)
     - Missing test assertion (add specific assertion)
  3. MANUAL criteria (requires human judgment):
     - Design flaw or wrong approach
     - Missing functionality (not just missing file)
     - Architecture issue requiring redesign
     - HUMAN_DECISION items from verification
     - Security concerns (per CR-5, always requires human review)
  4. Apply CR-1 hierarchy: if a security agent flagged the issue, it is always MANUAL regardless of fix simplicity.
  **Outcome:** Classified issue list ready for revision loop execution.

  ### CR-PATTERN-4: Severity Disagreement Pessimistic Default
  **Trigger:** Two verification workers assign different severity to the same finding.
  **Steps:**
  1. If either worker says FAIL: the finding is FAIL (pessimistic default per VERIFY-2)
  2. If one says PASS and the other WARN: the finding is WARN (precautionary principle per VERIFY-3)
  3. The higher-priority worker's evidence is cited as primary justification
  4. Both workers' evidence is preserved in the merged report
  **Outcome:** Single finding with the more severe classification, both evidence sets preserved.
</patterns>

## <examples>
  ### Example: Verifier Overrides Executor
  **Context:** Executor completes Task T3.2 and claims COMPLETE. Verifier checks acceptance criterion "error handler covers 3 error types" and finds only 2 error types handled.
  **Action:** Per CR-1, verifier's FAIL prevails. Executor receives revision feedback: "Missing error handler for TokenExpiredError. Add to auth.ts error switch."
  **Result:** Executor adds the missing error handler, verifier re-checks and confirms PASS.

  ### Example: Security Veto
  **Context:** Verifier says PASS on all criteria. Security auditor detects API key hardcoded in test fixture.
  **Action:** Per CR-5, security auditor's BLOCKED verdict halts the pipeline. Even though functional verification passed, the security finding takes absolute precedence.
  **Result:** Pipeline halted. Executor must remove the hardcoded key and use CredentialStore.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "agents/sn-verifier.md",
      via: "<swarm_strategy> CONFLICT_RESOLUTION",
      uses: "CR-1 through CR-6, CR-PATTERN-1 and CR-PATTERN-4 for synthesizing worker verdicts"
    },
    {
      file: "specnode/workflows/execute-phase.md",
      via: "<context_load> REFERENCES",
      uses: "CR-PATTERN-2 for executor-verifier disagreements, CR-PATTERN-3 for AUTO_FIXABLE classification in revision loop"
    },
    {
      file: "specnode/workflows/verify-work.md",
      via: "<context_load> REFERENCES",
      uses: "CR-1 through CR-3 for severity resolution context"
    },
    {
      file: "specnode/references/iron-laws.md",
      via: "IL-12 cross-reference",
      uses: "CR-1 hierarchy implements the authority chain referenced by IL-12"
    }
  ]
</consumers>
