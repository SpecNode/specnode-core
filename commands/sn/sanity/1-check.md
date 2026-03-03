---
name: sn:sanity-check
cli: sn sanity check
version: 1.0.0
description: Run 4-phase sanity check pipeline on a feature proposal
scope: PROJECT
argument-hint: "<feature-description>"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Evaluate a feature proposal through a 4-phase sequential sanity check pipeline (StripTest, Linchpin, ROI, Executioner) and produce a tracking file with the final verdict.
</intent>

## <capability>
  ROLE: FEATURE_EVALUATOR
  SUITABILITY: BEST_REASONING
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: ["@specnode/workflows/sanity-check.md"]
  TEMPLATES: ["@.planning/features/FEATURE-TEMPLATE.md"]
  REFERENCES: ["@specnode/references/anti-pattern-catalog.md"]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: []
</context>

## <logic>
  1. Parse $ARGUMENTS to extract the feature description. The full text after the command name is treated as the feature description. No quoting required for multi-word descriptions. Example: `/sn:sanity-check Add fractal pipeline for recursive code generation`.
     If empty: "Usage: `/sn:sanity-check <feature-description>`" — exit.

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Create feature tracking directories if they do not exist:
     ```bash
     mkdir -p .planning/features/approved .planning/features/rejected
     ```

  4. Load project constraints from `.planning/PROJECT.md` and `.planning/REQUIREMENTS.md`. Skip `.specnode/config.json` inheritance loading if the file does not exist — fall back to PROJECT.md constraints only.

  5. DELEGATE: @specnode/workflows/sanity-check.md
     Pass: feature_description = $ARGUMENTS

  6. If workflow returns FAILED: display error message and exit.

  7. If workflow returns VERDICT or PARTIAL:
     - Display the feature tracking file path
     - Display the verdict summary

  8. Stage and commit:
     ```
     git add .planning/features/
     git commit -m "sanity(feature): {verdict} — {feature-slug}"
     ```

  9. Display completion message:
     ```
     ## Sanity Check Complete

     Feature: {feature_name}
     Verdict: {verdict}
     Tracking: .planning/features/{dir}/{date}-{slug}.md

     → Feature file preserved for retrospective learning.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Feature evaluated with tracking file in .planning/features/"
  ARTIFACTS: [
    ".planning/features/{approved|rejected}/{date}-{slug}.md"
  ]
  NEXT_PHASE_EXPECTATION: "Feature tracking file available for retrospective learning and future sanity checks"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "Feature tracking file exists and is non-empty",
    "Feature file contains all 5 sections (Mirror, StripTest, Linchpin, ROI, Verdict) — or completed sections plus NOT REACHED markers for short-circuited pipelines",
    "Verdict is one of: SHIP NOW, SIMPLIFY, LATER, KILLED, INCOMPLETE",
    "Anti-pattern flags section exists",
    "File is in correct directory (approved for SHIP NOW/SIMPLIFY, rejected for LATER/KILLED/INCOMPLETE)"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.60"
  COST_MODEL: "BEST_REASONING"
</budget>