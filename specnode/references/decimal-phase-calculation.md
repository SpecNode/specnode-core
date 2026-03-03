---
name: decimal-phase-calculation
version: 1.0.0
description: "Decimal phase numbering rules for inserting urgent work between existing phases"
domain: parsing
authority: "Decimal phase number calculation, anchor validation, and ROADMAP.md insertion positioning"
token-estimate: 900
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Decimal phase number calculation algorithm",
    "Anchor phase validation for insertions",
    "ROADMAP.md insertion positioning rules",
    "Default values for inserted phase metadata"
  ]
  DOES_NOT_COVER: [
    "Phase argument parsing or validation (see phase-argument-parsing reference)",
    "Phase execution or planning logic",
    "Milestone boundary management"
  ]
  CONSULT_WHEN: "A new phase needs to be inserted between existing phases via sn:roadmap:insert."
</scope>

## <rules>
  ### DECIMAL-1: Existing phase numbers are immutable — never renumber phases after assignment
  **Rationale:** Phase numbers appear in commit messages (`feat(phase-5):`), directory names, STATE.md history, and cross-phase references. Renumbering would break all of these linkages retroactively.

  ### DECIMAL-2: New decimal phase number = anchor + 0.{highest_existing + 1}
  **Rationale:** Sequential decimal suffixes (5.1, 5.2, 5.3) preserve insertion order without gaps. The algorithm finds the highest existing decimal under the anchor and increments by one.

  ### DECIMAL-3: The anchor phase must already exist in ROADMAP.md
  **Rationale:** Inserting after a non-existent anchor creates orphaned phases with no logical position. Validate anchor existence before calculating the decimal number.

  ### DECIMAL-4: Inserted phases default to complexity `M` (medium) unless user specifies otherwise
  **Rationale:** Inserted phases are typically urgent patches or additions. Medium complexity is a safe default — the user can adjust during `sn:phase:discuss` if the scope turns out to be larger or smaller.

  ### DECIMAL-5: Inserted phase dependency defaults to its anchor phase
  **Rationale:** A phase inserted after phase 5 logically depends on phase 5's output. This default can be overridden during planning if the insertion is actually independent.

  ### DECIMAL-6: Decimal phases are positioned immediately after their anchor in ROADMAP.md
  **Rationale:** ROADMAP.md ordering reflects execution order. A phase 5.1 must appear between phase 5 and phase 6, not appended to the end.
</rules>

## <examples>
  ### Example: First Insert After Phase 5
  **Context:** ROADMAP.md has phases 1–10. No decimal phases exist under phase 5. User runs `sn:roadmap:insert 5`.
  **Action:** Per DECIMAL-3, phase 5 exists — anchor is valid. Per DECIMAL-2, no existing decimals under 5, so highest = 0, new number = 5.1. Per DECIMAL-6, insert between phase 5 and phase 6 in ROADMAP.md.
  **Result:** Phase 5.1 created. ROADMAP.md order: `...5, 5.1, 6...`. Directory: `.planning/phases/5.1-{slug}/`.

  ### Example: Second Insert After Phase 5
  **Context:** ROADMAP.md has phases 1–10 plus 5.1. User runs `sn:roadmap:insert 5`.
  **Action:** Per DECIMAL-2, highest existing decimal under 5 is 1, so new number = 5.2. Per DECIMAL-6, insert after 5.1 in ROADMAP.md.
  **Result:** Phase 5.2 created. ROADMAP.md order: `...5, 5.1, 5.2, 6...`.

  ### Example: Invalid Anchor
  **Context:** ROADMAP.md has phases 1–10. User runs `sn:roadmap:insert 15`.
  **Action:** Per DECIMAL-3, phase 15 does not exist in ROADMAP.md.
  **Result:** `"Error: Anchor phase 15 not found in ROADMAP.md. Cannot insert decimal phase."`
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/roadmap/2-insert.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules DECIMAL-1 through DECIMAL-6 for calculating and positioning decimal phases"
    }
  ]
</consumers>
