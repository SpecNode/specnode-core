---
name: verify-dont-trust
version: 1.0.0
description: "Rules governing automated verification, BOM/Manifest compliance, and evidence-based quality gates"
domain: framework
authority: "Automated verification philosophy, BOM/Manifest accountability mechanism, and trust-replacement patterns"
token-estimate: 1400
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Automated verification mandate at every gate",
    "BOM/Manifest compliance mechanism",
    "Evidence-based quality gates",
    "Trust-replacement philosophy"
  ]
  DOES_NOT_COVER: [
    "Specific PASS/WARN/FAIL severity taxonomy (see verification-patterns.md)",
    "Test generation strategies (see tdd.md)",
    "Specification ordering (see spec-before-code.md)"
  ]
  CONSULT_WHEN: "A command or workflow needs to decide whether to trust an artifact or verify it, or when implementing BOM/Manifest compliance checks."
</scope>

## <rules>
  ### TRUST-1: Every phase plan MUST include an `<infrastructure_bom>` section listing all components the phase uses and creates
  **Rationale:** The BOM is the contract between planner and verifier. Without it, the verifier has no baseline to diff against, and unplanned additions go undetected.

  ### TRUST-2: Every phase summary MUST include a `<delivery_manifest>` section listing all components actually built or modified
  **Rationale:** The manifest is the evidence that the plan was executed. Without it, BOM compliance cannot be calculated and the phase cannot be verified.

  ### TRUST-3: BOM items missing from the manifest with no explanation MUST cause automatic phase FAIL
  **Rationale:** A missing BOM item means the phase broke its contract. Proceeding creates downstream gaps where a later phase depends on something that was promised but not delivered.

  ### TRUST-4: Manifest items not in the BOM SHOULD be flagged as WARN (unplanned additions), not automatic FAIL
  **Rationale:** Execution sometimes reveals needed additions the planner did not foresee. These are not inherently wrong but must be justified to prevent invisible scope creep.

  ### TRUST-5: Every acceptance criterion in a PLAN.md MUST be mechanically verifiable — "works correctly" is never acceptable
  **Rationale:** The executor follows instructions literally. Vague criteria produce verification that is subjective and inconsistent. Testable criteria produce binary PASS/FAIL results.

  ### TRUST-6: Phase transition (shipping) MUST NOT proceed without a completed VERIFICATION.md with per-criterion evidence
  **Rationale:** Shipping without verification means trusting that execution was correct. The framework's core premise is that trust is replaced by evidence. Skipping verification undermines the entire accountability system.

  ### TRUST-7: Verification findings MUST use the three-level taxonomy (PASS/WARN/FAIL) with no custom severity levels
  **Rationale:** A fixed taxonomy eliminates severity debates and ensures consumers handle findings consistently. See verification-patterns.md for the detailed taxonomy.
</rules>

## <patterns>
  ### TRUST-PATTERN-1: BOM/Manifest Compliance Check
  **Trigger:** Phase verification is running and needs to diff plan against delivery.
  **Steps:**
  1. Extract all items from `<infrastructure_bom>` in PLAN.md (both Required and Production Targets)
  2. Extract all items from `<delivery_manifest>` in SUMMARY.md
  3. For each BOM item: check if it appears in the manifest. Missing = FAIL per TRUST-3.
  4. For each manifest item: check if it appears in the BOM. Extra = WARN per TRUST-4.
  5. Calculate BOM_COMPLIANCE percentage: (matched items / total BOM items) * 100.
  **Outcome:** Structured compliance report with percentage, missing items, and unplanned additions.
</patterns>

## <examples>
  ### Example: BOM/Manifest Alignment
  **Context:** Plan 01 BOM lists NEW_SOURCE_FILES: ["src/core/feature.ts", "src/core/feature.test.ts"]. Summary manifest lists the same two files plus "src/cli/commands/feature.ts" (unplanned).
  **Action:** Per TRUST-3, both BOM items are matched (no FAIL). Per TRUST-4, the extra CLI file is flagged as WARN.
  **Result:** BOM_COMPLIANCE: 100%. UNPLANNED_ADDITIONS: 1 (flagged for review).

  ### Example: Anti-Pattern — Shipping Without Verification
  **Context:** Phase execution completes successfully. The developer runs `sn phase transition` without first running `sn phase verify`.
  **Action:** Per TRUST-6, the transition gate blocks (VERIFIED mode not reached). The developer must run verification first.
  **Result:** Gate enforcement prevents unverified shipping. Evidence must be collected before the phase can transition.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "FRAMEWORK.md",
      via: "inline reference link",
      uses: "Narrative description of Verify Don't Trust principle and BOM/Manifest mechanism"
    },
    {
      file: "sn doctor --framework",
      via: "validation check",
      uses: "Verifies this reference file exists and conforms to template"
    }
  ]
</consumers>