---
name: spec-before-code
version: 1.0.0
description: "Rules governing specification-first development — every artifact starts with a spec before implementation"
domain: framework
authority: "Specification-first development approach, artifact ordering, and the relationship between specs and implementations"
token-estimate: 1200
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Specification-first development mandate",
    "Artifact ordering (CONTEXT before PLAN before code)",
    "Spec-to-implementation traceability",
    "Template usage requirements"
  ]
  DOES_NOT_COVER: [
    "Verification of spec compliance (see verify-dont-trust.md)",
    "Scope management (see phase-locked-scope.md)",
    "AI agent behavior during spec creation (see ai-as-participant.md)"
  ]
  CONSULT_WHEN: "A command or agent is about to create an implementation artifact and needs to verify that the prerequisite specification exists."
</scope>

## <rules>
  ### SPEC-1: Every phase MUST have a CONTEXT.md before PLAN.md generation begins
  **Rationale:** CONTEXT.md captures user decisions from the discussion phase. Without it, the planner invents requirements, producing plans that don't match user intent.

  ### SPEC-2: Every phase MUST have a PLAN.md before any implementation code is written
  **Rationale:** Plans decompose work into unambiguous tasks with acceptance criteria. Code written without a plan lacks traceability and cannot be verified against intent.

  ### SPEC-3: Templates are the single source of truth for artifact structure — agents MUST NOT invent custom formats
  **Rationale:** Templates ensure every artifact has consistent sections that downstream consumers can parse reliably. Custom formats break the verification pipeline.

  ### SPEC-4: All SN templates are version-locked — changes MUST go through explicit versioning, never silent edits
  **Rationale:** Locked templates prevent regression where a "quick fix" to a template silently changes the structure of all future artifacts, breaking existing tooling.

  ### SPEC-5: Implementation MUST NOT precede specification — if code exists without a spec, the code is the defect, not the missing spec
  **Rationale:** In a spec-first system, unspecified code is untraceable. It cannot be verified, cannot be audited against a BOM, and creates invisible scope creep.

  ### SPEC-6: Research SHOULD precede planning for any phase with external dependencies or unfamiliar domains
  **Rationale:** Research grounds the plan in codebase reality. Skipping research for complex phases leads to phantom dependencies and impossible promises in the plan.
</rules>

## <patterns>
  ### SPEC-PATTERN-1: Specification Chain
  **Trigger:** Starting a new phase from scratch.
  **Steps:**
  1. Run `sn phase discuss {N}` to create CONTEXT.md (captures user decisions)
  2. Run `sn phase research {N}` to create RESEARCH.md (grounds plan in reality)
  3. Run `sn phase plan {N}` to create PLAN.md (decomposes into executable tasks)
  4. Only after PLAN.md exists: begin implementation via `sn phase execute {N}`
  **Outcome:** Every implementation step traces back through plan -> research -> context -> user intent.
</patterns>

## <examples>
  ### Example: Correct Specification Chain
  **Context:** Phase 25 needs framework documentation. No code has been written yet.
  **Action:** Per SPEC-1 and SPEC-2, discuss phase creates 25-CONTEXT.md, then research creates 25-RESEARCH.md, then planning creates 25-PLAN.md. Only then does execution begin.
  **Result:** Every task in the plan traces to a must-have, which traces to a decision in CONTEXT.md.

  ### Example: Anti-Pattern — Code Before Spec
  **Context:** A developer starts writing a new feature directly in src/ without creating CONTEXT.md or PLAN.md first.
  **Action:** The verifier cannot trace the code to any plan acceptance criteria. BOM/Manifest diff shows unplanned additions.
  **Result:** Per SPEC-5, the code is flagged as a defect. The developer must retroactively create the spec chain or remove the code.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "FRAMEWORK.md",
      via: "inline reference link",
      uses: "Narrative description of Spec Before Code principle"
    },
    {
      file: "sn doctor --framework",
      via: "validation check",
      uses: "Verifies this reference file exists and conforms to template"
    }
  ]
</consumers>