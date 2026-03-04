---
name: sn:models-list
cli: sn models list
version: 1.0.0
description: Display all agents with their resolved model tiers and thinking budgets
scope: PROJECT
argument-hint: "[--format=table|json]"
allowed-tools:
  - Read
  - Glob
  - Grep
  - Bash
---

## <intent>
  Show a comprehensive table of all SpecNode agents with their current model routing
  assignments: model_tier, thinking_budget, resolved CognitiveTier for the active profile,
  and any per-agent config overrides.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: CHEAPEST
</capability>

## <execution_context>
  REFERENCES: [
    "@specnode/references/model-profiles.md"
  ]
</execution_context>

## <logic>
  1. Read all agent files from `packages/core/agents/sn-*.md`
  2. Parse frontmatter to extract: name, role, suitability, runtime.model_tier, runtime.thinking_budget
  3. Read `specnode.config.json` for agent_models overrides and tiers_custom overrides
  4. For each agent, determine resolved model source (config override vs frontmatter)
  5. Display table sorted by model_tier (PREMIUM first, then STRONG, FAST, CHEAPEST):

  ```
  ## Model Routing: All Agents

  Profile: {active profile from config}

  | Agent | Role | Tier | Budget | Override | Source |
  |-------|------|------|--------|----------|--------|
  | sn-verifier | COORDINATOR | PREMIUM | MAX | -- | frontmatter |
  | sn-planner | STRATEGIC_PLANNER | PREMIUM | HIGH | -- | frontmatter |
  | ... | ... | ... | ... | ... | ... |

  PREMIUM: {count} agents | STRONG: {count} | FAST: {count} | CHEAPEST: {count}
  Custom overrides: {count} agents, {count} tiers
  ```
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.90
  VALIDATION: ["Table displays all 27 agents", "Tiers correctly sorted", "Overrides shown when present"]
</gate>

## <budget>
  ESTIMATED_COST: "$0.02"
  COST_MODEL: "CHEAPEST"
</budget>
