---
name: model-profiles
version: 1.0.0
description: "Three-tier model profile system mapping SUITABILITY values to quality/balanced/budget tiers"
domain: models
authority: "Model tier selection, profile definitions, and SUITABILITY-to-profile mapping"
token-estimate: 800
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Model profile definitions (quality, balanced, budget)",
    "SUITABILITY value mapping to profile tiers",
    "Project-wide profile scope and override behavior"
  ]
  DOES_NOT_COVER: [
    "Specific model IDs or API endpoints (determined at runtime)",
    "Token pricing or cost estimation",
    "Model capability benchmarks"
  ]
  CONSULT_WHEN: "A command needs to select which model tier to use for agent delegation or direct execution."
</scope>

## <rules>
  ### MODELS-1: SpecNode defines exactly three model profiles — quality, balanced, budget
  **Rationale:** A fixed tier count keeps profile logic simple and prevents fragmentation. Every SN command maps to exactly one of these three tiers via its SUITABILITY field.

  ### MODELS-2: The project-wide default profile is `balanced` unless explicitly changed via `sn:project:settings`
  **Rationale:** Balanced provides the best cost-to-quality tradeoff for most workflows. Users must opt in to quality (expensive) or budget (lossy) explicitly through `.specnode/config.json`.

  ### MODELS-3: A command's SUITABILITY field determines which profile tier it maps to
  **Rationale:** SUITABILITY values (`quality-only`, `quality-preferred`, `balanced`, `budget-capable`, `budget-preferred`) are set per-command and express the minimum model capability needed. The active profile filters which commands can run on cheaper models.

  ### MODELS-4: Profile scope is project-wide — all SN commands in a session use the same active profile
  **Rationale:** Per-command profile switching creates unpredictable cost behavior. A single active profile stored in `.specnode/config.json` ensures consistent tier selection across the entire workflow.

  ### MODELS-5: The CHEAPEST override forces budget tier regardless of SUITABILITY
  **Rationale:** Users running bulk operations (e.g., auditing 20 phases) need a hard cost ceiling. CHEAPEST bypasses SUITABILITY checks and routes all commands to budget-tier models, accepting quality loss.

  ### MODELS-6: Profile changes take effect immediately for subsequent commands in the same session
  **Rationale:** No restart or re-initialization needed. The profile is read from `.specnode/config.json` at command invocation time, not cached at session start.
</rules>

## <examples>
  ### Example: SUITABILITY Mapping
  **Context:** Project profile is set to `balanced` in `.specnode/config.json`. User runs `sn:phase:plan` which has `SUITABILITY: quality-preferred`.
  **Action:** Per MODELS-3, `quality-preferred` under a `balanced` profile maps to the balanced-tier model. The command runs on balanced, not quality.
  **Result:** Plan is generated using the balanced-tier model. To force quality, user must run `sn:project:settings` and switch to the `quality` profile.

  ### Example: CHEAPEST Override
  **Context:** User sets profile to `budget` with CHEAPEST flag via `sn:project:settings`. They then run `sn:phase:verify` which has `SUITABILITY: quality-only`.
  **Action:** Per MODELS-5, CHEAPEST bypasses SUITABILITY. The verify command runs on the budget-tier model.
  **Result:** Verification runs on budget model. Output quality may be degraded — user accepted this tradeoff by enabling CHEAPEST.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/util/2-profile.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules MODELS-1 through MODELS-6 for displaying and switching active profile"
    },
    {
      file: "commands/sn/project/3-settings.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules MODELS-2, MODELS-4, MODELS-6 for persisting profile changes to config"
    }
  ]
</consumers>
