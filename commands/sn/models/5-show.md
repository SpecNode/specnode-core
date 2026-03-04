---
name: sn:models-show
cli: sn models show
version: 1.0.0
description: Display the full model resolution chain for an agent or all agents
scope: PROJECT
argument-hint: "[agent-name]"
allowed-tools:
  - Read
  - Glob
  - Grep
---

## <intent>
  Show the complete 6-level model resolution chain for a specific agent or a summary
  for all agents. Helps users understand which override level is active and how their
  configuration affects model selection.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: CHEAPEST
</capability>

## <execution_context>
  REFERENCES: [
    "@specnode/references/model-profile-resolution.md",
    "@specnode/references/model-profiles.md"
  ]
</execution_context>

## <logic>
  1. Parse optional argument: `<agent-name>`
  2. If agent specified:
     - Read agent frontmatter for model_tier and thinking_budget
     - Read specnode.config.json for agent_models and tiers_custom overrides
     - Display full 6-level resolution chain:
       ```
       Resolution chain for {agent-name}:
         Level 1 — Workflow MODEL:      (none — determined at runtime)
         Level 2 — agent_models config: {value or "(none)"}  {<-- ACTIVE if set}
         Level 3 — Agent model_tier:    {tier} -> Tier {N} ({profile} profile)  {<-- ACTIVE if L2 not set}
         Level 4 — Custom tier mapping: {value or "(none)"}
         Level 5 — Profile default:     {profile} -> Tier {N}
         Level 6 — Fallback:            balanced

       Active: Level {N} — {description}
       Thinking budget: {level}
       ```
  3. If no agent specified:
     - Show summary for all 27 agents with active level highlighted
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.90
  VALIDATION: ["All 6 resolution levels shown", "Active level correctly identified", "Agent frontmatter correctly parsed"]
</gate>

## <budget>
  ESTIMATED_COST: "$0.02"
  COST_MODEL: "CHEAPEST"
</budget>
