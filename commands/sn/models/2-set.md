---
name: sn:models-set
cli: sn models set
version: 1.0.0
description: Set a custom tier-to-model mapping in specnode.config.json
scope: PROJECT
argument-hint: "<tier> <provider:model>"
allowed-tools:
  - Read
  - Bash
---

## <intent>
  Override the default model for a specific capability tier (PREMIUM/STRONG/FAST/CHEAPEST).
  The override persists in specnode.config.json under tiers_custom and takes effect immediately
  for all agents assigned to that tier.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: CHEAPEST
</capability>

## <logic>
  1. Parse arguments: `<tier>` and `<provider:model>`
  2. Validate tier is one of: PREMIUM, STRONG, FAST, CHEAPEST
  3. Parse provider:model format (split on first colon)
  4. Validate provider is known (openai, anthropic, google, ollama)
  5. Write to specnode.config.json via ConfigManager.setCustomTier()
  6. Display confirmation:
     ```
     Custom tier mapping set:
       {TIER} -> {provider}:{model}

     Affected agents: {count} ({list of agent names})
     ```
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.90
  VALIDATION: ["Config file updated", "Valid tier name", "Valid provider:model format"]
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
