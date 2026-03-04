---
name: sn:models-reset
cli: sn models reset
version: 1.0.0
description: Clear custom model overrides from specnode.config.json
scope: PROJECT
argument-hint: "[tier|agent <name>|all]"
allowed-tools:
  - Read
  - Bash
---

## <intent>
  Remove custom model overrides to restore default behavior. Can target a specific tier
  override, a specific agent override, or clear everything at once.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: CHEAPEST
</capability>

## <logic>
  1. Parse arguments:
     - No args or `all`: clear all custom overrides (tiers_custom + agent_models)
     - `<TIER>`: clear specific tier override (e.g., `sn models reset PREMIUM`)
     - `agent <name>`: clear specific agent override (e.g., `sn models reset agent sn-verifier`)
  2. Execute via ConfigManager:
     - all: `resetAllCustom()`
     - tier: `removeCustomTier(tier)`
     - agent: `removeAgentModel(name)`
  3. Display confirmation:
     ```
     Reset complete:
       Removed: {what was removed}
       Remaining overrides: {count} agents, {count} tiers
     ```
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.90
  VALIDATION: ["Config file updated", "Specified overrides removed", "Other config preserved"]
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
