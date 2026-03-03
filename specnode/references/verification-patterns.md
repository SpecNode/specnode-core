---
name: verification-patterns
version: 1.0.0
description: "PASS/WARN/FAIL taxonomy, 5-check red-team framework, and evidence collection for SN verification"
domain: verification
authority: "Output verification strategies, severity classification, and structured evidence collection"
token-estimate: 1400
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "PASS/WARN/FAIL severity taxonomy for verification findings",
    "5-check red-team audit framework for plan assessment",
    "Phase verification and milestone audit evidence patterns",
    "BOM/Manifest compliance diffing"
  ]
  DOES_NOT_COVER: [
    "Test generation or framework detection (see tdd reference)",
    "Git commit verification (see git-integration reference)",
    "Checkpoint state validation (see checkpoints reference)"
  ]
  CONSULT_WHEN: "A command needs to evaluate, score, or audit SN artifacts (plans, phases, milestones) and produce structured findings."
</scope>

## <rules>
  ### VERIFY-1: Every finding MUST be classified as PASS, WARN, or FAIL — no other severities exist
  **Rationale:** A fixed three-level taxonomy eliminates subjective severity debates. Consumers know exactly how to handle each level without interpreting custom labels.

  ### VERIFY-2: FAIL findings are must-address blockers — execution cannot proceed until resolved
  **Rationale:** FAILs represent broken constraints (missing files, violated rules, unmet acceptance criteria). Proceeding past a FAIL creates compounding errors in downstream phases.

  ### VERIFY-3: WARN findings are user-decision items — flag them but do not block
  **Rationale:** WARNs represent quality concerns that may be acceptable in context (e.g., missing optional docs, suboptimal patterns). Only the user can decide if a WARN is worth fixing.

  ### VERIFY-4: Vague or untestable plan instructions are classified as severity MAJOR
  **Rationale:** Instructions like "handle errors appropriately" or "implement auth" produce non-deterministic execution. The Lazy Pass check (VERIFY-PATTERN-1, check 4) catches these during plan assessment.

  ### VERIFY-5: Constraint inheritance violations from PROJECT.md are classified as severity CRITICAL
  **Rationale:** Project-level constraints (tech stack, architecture boundaries, naming conventions) override phase-level decisions. Violating them means the phase contradicts the project's foundational rules.

  ### VERIFY-6: BOM/Manifest diff — missing BOM items with no explanation equals automatic phase FAIL
  **Rationale:** The `<infrastructure_bom>` in PLAN.md is a contract. If the `<delivery_manifest>` in SUMMARY.md doesn't account for every BOM item (delivered or explicitly deferred), the phase broke its contract.

  ### VERIFY-7: BOM/Manifest diff — unplanned additions are flagged for review, not automatic FAIL
  **Rationale:** Extra deliverables aren't inherently wrong (sometimes execution reveals needed additions), but they must be justified. Flag as WARN so the user can approve or reject scope creep.
</rules>

## <patterns>
  ### VERIFY-PATTERN-1: 5-Check Red-Team Framework
  **Trigger:** `sn:phase:assess-plan` is invoked to audit a phase's PLAN.md before execution.
  **Steps:**
  1. **Cross-Reference** — Compare PLAN.md against RESEARCH.md. Flag "Impossible Promises" where the plan assumes capabilities the research proved missing or restricted.
  2. **Fragility Scan** — Identify "Phantom Dependencies": files, endpoints, or state the plan assumes exist but are not defined in the current codebase or prior phases.
  3. **Logic Stress-Test** — Search for race conditions, security vulnerabilities, or performance bottlenecks the plan ignores.
  4. **The Lazy Pass** — Find every vague instruction and force a specific technical decision (e.g., "handle error" → "use Zod schema validation with typed error union").
  5. **Inheritance Check** — Verify the plan does not violate any constraint inherited from PROJECT.md or ROADMAP.md.
  **Outcome:** Audit report with each finding classified per VERIFY-1 through VERIFY-5. Hardened plan produced with specific fixes.

  ### VERIFY-PATTERN-2: Phase Verification Flow
  **Trigger:** `sn:phase:verify` is invoked after phase execution completes.
  **Steps:**
  1. Read PLAN.md acceptance criteria and SUMMARY.md delivery manifest.
  2. For each acceptance criterion, collect evidence (file exists, test passes, behavior confirmed).
  3. Classify each criterion as PASS, WARN, or FAIL per VERIFY-1.
  4. Diff `<infrastructure_bom>` against `<delivery_manifest>` per VERIFY-6 and VERIFY-7.
  5. Produce VERIFICATION.md with findings table and overall phase verdict.
  **Outcome:** Structured verification report with per-criterion evidence and BOM compliance score.

  ### VERIFY-PATTERN-3: Milestone Audit Flow
  **Trigger:** `sn:milestone:audit` is invoked to evaluate milestone completion.
  **Steps:**
  1. Collect all phase VERIFICATION.md files within the milestone.
  2. Aggregate PASS/WARN/FAIL counts across phases.
  3. Check milestone-level success criteria from ROADMAP.md.
  4. Identify cross-phase gaps (phase A promised input for phase B but didn't deliver).
  5. Produce milestone audit report with rollup verdict.
  **Outcome:** Milestone-level audit showing whether original milestone intent was achieved.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/phase/8-verify.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules VERIFY-1 through VERIFY-7, Pattern VERIFY-PATTERN-2 for phase verification"
    },
    {
      file: "commands/sn/phase/5-assess-plan.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules VERIFY-1 through VERIFY-5, Pattern VERIFY-PATTERN-1 for plan red-team audit"
    },
    {
      file: "commands/sn/milestone/2-audit.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules VERIFY-1 through VERIFY-3, Pattern VERIFY-PATTERN-3 for milestone audit"
    }
  ]
</consumers>
