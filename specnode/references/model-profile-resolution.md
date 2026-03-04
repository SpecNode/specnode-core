---
name: model-profile-resolution
version: 2.0.0
description: "Agent model selection logic with 6-level override precedence and per-agent routing"
domain: models
authority: "Model selection resolution order, per-agent overrides, workflow overrides, and capability matching"
token-estimate: 1200
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Model selection resolution order across workflow, config, agent, and project levels",
    "Per-agent model override via specnode.config.json agent_models",
    "Custom tier mapping via specnode.config.json tiers.custom",
    "FALLBACK_MODEL activation conditions",
    "SUITABILITY field interpretation during model selection",
    "Role-based model constraints (coordinator, researcher, executor)",
    "model_tier to CognitiveTier mapping via tier-to-profile matrix"
  ]
  DOES_NOT_COVER: [
    "Model tier definitions, tier-to-profile matrix (see model-profiles reference)",
    "Cost tracking and budget enforcement (see BudgetTracker service)",
    "API connectivity and rate limiting (see CostBreaker/RateLimiter services)",
    "Runtime model selection via Model Scout (v3.0 scope)"
  ]
  CONSULT_WHEN: "A workflow spawns an agent and needs to determine which model to assign."
</scope>

## <rules>
  ### RESOLVE-1: Resolution order is workflow MODEL > agent_models config > agent model_tier > custom tier mapping > profile default > "balanced"
  **Rationale:** Most specific wins. A workflow that explicitly sets MODEL has the strongest intent (level 1). User per-agent config in specnode.config.json overrides spec defaults (level 2). Agent frontmatter model_tier is the spec-level assignment (level 3). Custom tier mapping in config is user's tier preference (level 4). Profile default is the project baseline (level 5). The hardcoded "balanced" ensures resolution always succeeds (level 6).

  ### RESOLVE-2: FALLBACK_MODEL activates only when PREFERRED_MODEL is unavailable or would exceed remaining budget
  **Rationale:** Graceful degradation. If the preferred model's API is down or the remaining budget cannot cover its cost per token, falling back to a cheaper model keeps execution moving rather than failing entirely.

  ### RESOLVE-3: SUITABILITY informs selection but does NOT override an explicit MODEL field
  **Rationale:** Human and workflow intent takes precedence over agent self-assessment. SUITABILITY is advisory — it helps when no explicit MODEL is set, but it cannot veto a deliberate override.

  ### RESOLVE-4: COORDINATOR agents always resolve to balanced or quality — never budget
  **Rationale:** Coordinators synthesize outputs from multiple agents and make architectural decisions. Budget models lack the reasoning depth needed for multi-source synthesis. Using budget for coordination produces shallow, error-prone results.

  ### RESOLVE-5: DEEP_RESEARCHER agents with WebSearch capability prefer quality
  **Rationale:** Web content is noisy, unstructured, and often misleading. Quality models are better at filtering signal from noise, evaluating source reliability, and synthesizing findings. Budget models tend to accept web content uncritically.

  ### RESOLVE-6: Budget model is acceptable for DETERMINISTIC_CODE tasks with explicit specifications
  **Rationale:** When a task has a clear spec (input types, output types, algorithm, test cases), execution needs less reasoning. Budget models can reliably translate explicit plans into code, saving cost without sacrificing quality.

  ### RESOLVE-7: model_tier in agent frontmatter maps to a CognitiveTier via the tier-to-profile matrix in model-profiles.md
  **Rationale:** model_tier (PREMIUM/STRONG/FAST/CHEAPEST) is the spec-level assignment that tells the runtime what capability this agent needs. The active project profile (quality/balanced/budget) determines which actual CognitiveTier (1/2/3) the model_tier maps to via the matrix.

  ### RESOLVE-8: agent_models in specnode.config.json takes precedence over agent frontmatter model_tier
  **Rationale:** User overrides in config must win over spec-level defaults. This allows per-project model optimization without modifying agent source files. When agent_models specifies a provider:model pair, it bypasses tier-to-profile mapping entirely and routes directly to the specified model.
</rules>

## <examples>
  ### Example: Workflow Override (Level 1)
  **Context:** Workflow `peer-review.md` sets `MODEL: quality`. Agent `critic.md` has `PREFERRED_MODEL: balanced`.
  **Action:** Per RESOLVE-1, workflow MODEL field (level 1) has highest precedence.
  **Result:** Critic agent runs with `quality` model for this workflow invocation. Outside this workflow, the agent's own preference applies.

  ### Example: Per-Agent Config Override (Level 2)
  **Context:** specnode.config.json has `agent_models.sn-verifier = { provider: "anthropic", modelId: "claude-opus-4" }`. Agent sn-verifier has `runtime.model_tier: PREMIUM`. Active profile is `balanced`.
  **Action:** Per RESOLVE-1, agent_models config (level 2) takes precedence over model_tier (level 3).
  **Result:** Verifier runs with claude-opus-4 directly, bypassing tier-to-profile mapping.

  ### Example: Model Tier Resolution (Level 3)
  **Context:** No workflow MODEL override. No agent_models config. Agent sn-planner has `runtime.model_tier: PREMIUM`. Active profile is `balanced`.
  **Action:** Per RESOLVE-7, PREMIUM on balanced profile maps to Tier 3 (from tier-to-profile matrix).
  **Result:** Planner runs on Tier 3 model (e.g., Anthropic claude-3-5-sonnet).

  ### Example: Fallback Activation
  **Context:** Agent `deep-researcher.md` has `PREFERRED_MODEL: quality`, `FALLBACK_MODEL: balanced`. Quality model API returns 503.
  **Action:** Per RESOLVE-2, preferred model is unavailable. Fallback activates.
  **Result:** Agent runs with `balanced` model. A warning is logged: "Preferred model unavailable, using fallback."

  ### Example: Budget for Code Generation
  **Context:** Task 7.3 spec says "Implement function `validateEmail(input: string): boolean` per RFC 5322 regex." No ambiguity.
  **Action:** Per RESOLVE-6, this is a DETERMINISTIC_CODE task with explicit spec. Budget model is acceptable.
  **Result:** Task executes with budget model, saving cost.

  ### Example: Full Resolution Chain Display
  **Context:** User runs `sn models show sn-verifier` to see all resolution levels.
  **Result:**
  ```
  Resolution chain for sn-verifier:
    Level 1 — Workflow MODEL:      (none — no active workflow)
    Level 2 — agent_models config: anthropic:claude-opus-4  <-- ACTIVE
    Level 3 — Agent model_tier:    PREMIUM → Tier 3 (balanced profile)
    Level 4 — Custom tier mapping: (none)
    Level 5 — Profile default:     balanced → Tier 2
    Level 6 — Fallback:            balanced
  ```
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "specnode/references/model-profiles.md",
      via: "Cross-reference",
      uses: "RESOLVE-1 resolution order to contextualize tier definitions"
    },
    {
      file: "commands/sn/util/2-profile.md",
      via: "<execution_context> REFERENCES",
      uses: "RESOLVE-1 for explaining resolution order to the user"
    },
    {
      file: "commands/sn/models/5-show.md",
      via: "<execution_context> REFERENCES",
      uses: "Full resolution chain (RESOLVE-1 through RESOLVE-8) for show command display"
    }
  ]
  <!-- NOTE: All workflows that spawn agents implicitly follow these resolution rules.
       The resolution logic is implemented in the runtime, not in individual workflow files.
       This reference documents the algorithm that the runtime implements. -->
</consumers>
