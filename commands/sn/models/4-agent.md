---
name: sn:models-agent
cli: sn models agent
version: 1.0.0
description: Set a per-agent model override in specnode.config.json
scope: PROJECT
argument-hint: "<agent-name> <provider:model>"
allowed-tools:
  - Read
  - Glob
  - Bash
---

## <intent>
  Override the model for a specific agent, bypassing tier-to-profile mapping entirely.
  The override persists in specnode.config.json under agent_models and takes effect
  immediately for that agent only.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: CHEAPEST
</capability>

## <logic>
  1. Parse arguments: `<agent-name>` and `<provider:model>`
  2. Validate agent exists in `packages/core/agents/{name}.md`
  3. Parse provider:model format (split on first colon)
  4. Validate provider is known (openai, anthropic, google, ollama)
  5. Write to specnode.config.json via ConfigManager.setAgentModel()
  6. Display confirmation:
     ```
     Per-agent model override set:
       {agent-name} -> {provider}:{model}
       Previous: {model_tier from frontmatter} (via tier-to-profile mapping)
       Now: {provider}:{model} (direct override, bypasses tier mapping)
     ```
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.90
  VALIDATION: ["Config file updated", "Agent name valid", "Valid provider:model format"]
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
