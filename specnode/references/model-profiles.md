---
name: model-profiles
version: 2.0.0
description: "Per-agent model tier system with four capability tiers, three project profiles, and tier-to-profile mapping matrix"
domain: models
authority: "Model tier selection, profile definitions, SUITABILITY-to-profile mapping, and per-agent model_tier assignments"
token-estimate: 1400
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Model profile definitions (quality, balanced, budget)",
    "SUITABILITY value mapping to profile tiers",
    "Project-wide profile scope and override behavior",
    "Per-agent model_tier definitions (PREMIUM, STRONG, FAST, CHEAPEST)",
    "Tier-to-profile mapping matrix",
    "Thinking budget definitions (LOW, MEDIUM, HIGH, MAX)"
  ]
  DOES_NOT_COVER: [
    "Specific model IDs or API endpoints (determined at runtime)",
    "Token pricing or cost estimation",
    "Model capability benchmarks",
    "Resolution chain precedence (see model-profile-resolution reference)"
  ]
  CONSULT_WHEN: "A command or workflow needs to select which model tier to use for agent delegation or direct execution."
</scope>

## <rules>
  ### MODELS-1: SpecNode defines exactly three model profiles — quality, balanced, budget
  **Rationale:** A fixed tier count keeps profile logic simple and prevents fragmentation. Every SN command maps to exactly one of these three tiers via its SUITABILITY field.

  ### MODELS-2: The project-wide default profile is `balanced` unless explicitly changed via `sn:project:settings`
  **Rationale:** Balanced provides the best cost-to-quality tradeoff for most workflows. Users must opt in to quality (expensive) or budget (lossy) explicitly through `specnode.config.json`.

  ### MODELS-3: A command's SUITABILITY field determines which profile tier it maps to
  **Rationale:** SUITABILITY values (`quality-only`, `quality-preferred`, `balanced`, `budget-capable`, `budget-preferred`) are set per-command and express the minimum model capability needed. The active profile filters which commands can run on cheaper models.

  ### MODELS-4: Profile scope is project-wide — all SN commands in a session use the same active profile
  **Rationale:** Per-command profile switching creates unpredictable cost behavior. A single active profile stored in `specnode.config.json` ensures consistent tier selection across the entire workflow.

  ### MODELS-5: The CHEAPEST override forces budget tier regardless of SUITABILITY
  **Rationale:** Users running bulk operations (e.g., auditing 20 phases) need a hard cost ceiling. CHEAPEST bypasses SUITABILITY checks and routes all commands to budget-tier models, accepting quality loss.

  ### MODELS-6: Profile changes take effect immediately for subsequent commands in the same session
  **Rationale:** No restart or re-initialization needed. The profile is read from `specnode.config.json` at command invocation time, not cached at session start.

  ### MODELS-7: model_tier in agent frontmatter selects the agent's base capability tier
  Four tiers exist: PREMIUM (highest reasoning), STRONG (high reasoning), FAST (standard), CHEAPEST (minimal). Each agent is assigned a model_tier based on its role complexity, judgment requirements, and decision authority.
  **Rationale:** Per-agent tier assignment replaces one-size-fits-all SUITABILITY with granular control. Agents needing deep reasoning (verifier, planner) get PREMIUM. Mechanical workers get CHEAPEST. This enables cost optimization without sacrificing quality where it matters.

  ### MODELS-8: agent_models in specnode.config.json overrides model_tier for specific agents
  Users can set `agent_models.{agent-name}` in `specnode.config.json` to override any agent's model assignment. The override specifies a provider and model ID directly, bypassing tier-to-profile mapping entirely.
  **Rationale:** Users can override any agent's model without editing agent files. The config file is project-local, editable, and version-controllable. This enables per-project model optimization.

  ### MODELS-9: thinking_budget is advisory — informs prompt strategy, not model selection
  Four levels: LOW, MEDIUM, HIGH, MAX. Higher budgets allow more reasoning tokens. thinking_budget is set per-agent in frontmatter and is NOT overridable by users in v2.6.
  **Rationale:** thinking_budget decouples reasoning depth from model choice. A STRONG-tier agent with LOW budget runs on a good model but with constrained reasoning, useful for simple tasks that need quality output but not deep analysis.
</rules>

## <tier_mapping>
  ### Model Tier Definitions

  | Tier | Description | Use For |
  |------|-------------|---------|
  | PREMIUM | Highest capability. Deep reasoning, multi-source synthesis, adversarial analysis. | Verifier coordinator, planner, plan-checker, red-teamer, roadmapper |
  | STRONG | High capability. Structured analysis, judgment, evaluation, coordination. | Executor, researchers, coordinators, debugger, evaluators, facilitator |
  | FAST | Standard capability. Structured output, checklist evaluation, mechanical analysis. | BOM auditor, criteria checker, integration checker, synthesizer, sanity agents |
  | CHEAPEST | Minimum capability. Mechanical tasks with explicit instructions from coordinator. | Mapper workers, research workers |

  ### Tier-to-Profile Matrix

  The active profile (quality/balanced/budget) determines which CognitiveTier (1/2/3) each model_tier resolves to:

  | model_tier | quality Profile | balanced Profile | budget Profile |
  |------------|----------------|-----------------|---------------|
  | PREMIUM | Tier 3 (best available) | Tier 3 (best available) | Tier 2 (downgraded) |
  | STRONG | Tier 3 (best available) | Tier 2 (cost-efficient) | Tier 2 (cost-efficient) |
  | FAST | Tier 2 (cost-efficient) | Tier 2 (cost-efficient) | Tier 1 (local/free) |
  | CHEAPEST | Tier 2 (cost-efficient) | Tier 1 (local/free) | Tier 1 (local/free) |

  **Reading the matrix:** Find the agent's model_tier (row) and the project's active profile (column). The cell value is the CognitiveTier passed to LLMRouter. Example: sn-planner (PREMIUM) on balanced profile resolves to Tier 3.

  ### Thinking Budget Definitions

  | Level | Description | Use For |
  |-------|-------------|---------|
  | MAX | Maximum reasoning depth. No token constraint on thinking. | Verifier coordinator (conflict resolution across 4 workers) |
  | HIGH | Deep analysis. Extended reasoning for complex multi-dimensional tasks. | Planner, plan-checker, red-teamer, debugger, brainstorm evaluator/facilitator |
  | MEDIUM | Standard reasoning depth. Adequate for structured work with moderate complexity. | Executor, researchers, coordinators, spec-freezer, quality scanner |
  | LOW | Minimal reasoning. Focused, efficient output for well-defined tasks. | Workers, sanity evaluators |
</tier_mapping>

## <examples>
  ### Example: SUITABILITY Mapping
  **Context:** Project profile is set to `balanced` in `specnode.config.json`. User runs `sn:phase:plan` which has `SUITABILITY: quality-preferred`.
  **Action:** Per MODELS-3, `quality-preferred` under a `balanced` profile maps to the balanced-tier model. The command runs on balanced, not quality.
  **Result:** Plan is generated using the balanced-tier model. To force quality, user must run `sn:project:settings` and switch to the `quality` profile.

  ### Example: CHEAPEST Override
  **Context:** User sets profile to `budget` with CHEAPEST flag via `sn:project:settings`. They then run `sn:phase:verify` which has `SUITABILITY: quality-only`.
  **Action:** Per MODELS-5, CHEAPEST bypasses SUITABILITY. The verify command runs on the budget-tier model.
  **Result:** Verification runs on budget model. Output quality may be degraded — user accepted this tradeoff by enabling CHEAPEST.

  ### Example: Per-Agent Model Tier
  **Context:** sn-verifier has `runtime.model_tier: PREMIUM`. Project profile is `balanced`.
  **Action:** Per MODELS-7 and the tier-to-profile matrix, PREMIUM on balanced resolves to Tier 3 (best available).
  **Result:** Verifier runs on Tier 3 model (e.g., Anthropic claude-3-5-sonnet). On `quality` profile, it would still be Tier 3. On `budget` profile, it would downgrade to Tier 2.

  ### Example: User Agent Override
  **Context:** User runs `sn models agent sn-executor openai:gpt-4o`. specnode.config.json now has `agent_models.sn-executor = { provider: "openai", modelId: "gpt-4o" }`.
  **Action:** Per MODELS-8, agent_models config override takes precedence over model_tier.
  **Result:** Executor always runs on gpt-4o regardless of profile or model_tier setting.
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
    },
    {
      file: "commands/sn/models/1-list.md",
      via: "<execution_context> REFERENCES",
      uses: "Tier definitions and tier-to-profile matrix for display"
    },
    {
      file: "commands/sn/models/5-show.md",
      via: "<execution_context> REFERENCES",
      uses: "Full resolution chain and tier mapping for detailed display"
    }
  ]
</consumers>
