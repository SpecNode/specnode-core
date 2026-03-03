---
name: phase-argument-parsing
version: 1.0.0
description: "Phase number argument validation, slug generation, and directory resolution for SN phase commands"
domain: parsing
authority: "Phase number argument parsing, validation, and phase directory lookup"
token-estimate: 1000
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Phase number argument validation (integer and decimal)",
    "Phase slug generation from ROADMAP.md titles",
    "Phase directory resolution via glob patterns",
    "Standardized error messages for invalid phase arguments"
  ]
  DOES_NOT_COVER: [
    "Decimal phase number calculation/insertion (see decimal-phase-calculation reference)",
    "ROADMAP.md structure or milestone boundaries",
    "Phase execution logic or state management"
  ]
  CONSULT_WHEN: "A command receives a phase number as its first argument and needs to validate it and locate the phase directory."
</scope>

## <rules>
  ### PARSING-1: The first argument to any phase command MUST be a phase number
  **Rationale:** Phase commands operate on a specific phase. Without a number, the command cannot resolve which phase directory, PLAN.md, or STATE.md to target.

  ### PARSING-2: Both integer (e.g., `5`) and decimal (e.g., `5.1`) phase numbers are valid
  **Rationale:** Decimal phases are inserted via `sn:roadmap:insert` between existing integer phases. All phase commands must handle both formats identically.

  ### PARSING-3: Phase slugs are generated as lowercase, hyphen-separated, max 40 characters
  **Rationale:** Slugs become directory names under `.planning/phases/` (e.g., `5-implement-auth-system`). Lowercase-hyphen ensures filesystem compatibility. The 40-char limit prevents unwieldy paths.

  ### PARSING-4: Phase directory lookup uses the glob pattern `{N}-*` under the active milestone's phase directory
  **Rationale:** Phase directories are named `{number}-{slug}`. Glob matching on the number prefix handles slug variations without requiring exact slug knowledge.

  ### PARSING-5: If the phase number argument is missing, emit: `"Error: Phase number required. Usage: sn:phase:{command} <number>"`
  **Rationale:** Standardized error messages across all phase commands create a predictable user experience and make troubleshooting easier.

  ### PARSING-6: If the phase number exists but no matching directory is found, emit: `"Error: Phase {N} not found in ROADMAP.md. Run sn:project:progress to see available phases."`
  **Rationale:** Directs the user to the correct diagnostic command rather than leaving them to guess why the phase wasn't found.

  ### PARSING-7: Phase number validation must reject non-numeric input (letters, symbols, negative numbers)
  **Rationale:** Passing `"auth"` or `"-1"` as a phase number would produce confusing glob matches or silent failures. Validate early with a clear error.
</rules>

## <examples>
  ### Example: Parse Integer Phase
  **Context:** User runs `sn:phase:plan 5`. ROADMAP.md contains phase 5 titled "Implement Auth System".
  **Action:** Per PARSING-1, extract `5` as phase number. Per PARSING-3, slug is `implement-auth-system`. Per PARSING-4, glob `.planning/phases/5-*` resolves to `5-implement-auth-system/`.
  **Result:** Command operates on `.planning/phases/5-implement-auth-system/`.

  ### Example: Parse Decimal Phase
  **Context:** User runs `sn:phase:verify 5.1`. ROADMAP.md contains phase 5.1 titled "Add OAuth Provider".
  **Action:** Per PARSING-2, `5.1` is valid. Per PARSING-4, glob `.planning/phases/5.1-*` resolves to `5.1-add-oauth-provider/`.
  **Result:** Command operates on `.planning/phases/5.1-add-oauth-provider/`.

  ### Example: Missing Argument
  **Context:** User runs `sn:phase:plan` with no argument.
  **Action:** Per PARSING-5, no phase number detected.
  **Result:** `"Error: Phase number required. Usage: sn:phase:plan <number>"`

  ### Example: Phase Not in Roadmap
  **Context:** User runs `sn:phase:execute 99`. No phase 99 exists in ROADMAP.md.
  **Action:** Per PARSING-6, glob `.planning/phases/99-*` returns no match.
  **Result:** `"Error: Phase 99 not found in ROADMAP.md. Run sn:project:progress to see available phases."`
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/phase/4-plan.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules PARSING-1 through PARSING-7 for phase number validation and directory resolution"
    }
  ]
  <!-- NOTE: All phase commands (discuss, assumptions, research, plan, assess-plan, freeze-plan,
       execute, verify) follow the same parsing pattern, but only sn:phase:plan explicitly loads
       this reference. Other phase commands inherit parsing behavior from their workflow orchestrators. -->
</consumers>
