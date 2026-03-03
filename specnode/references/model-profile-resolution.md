---
name: model-profile-resolution
version: 1.0.0
description: "Agent model selection logic and override precedence"
domain: models
authority: "Model selection resolution order, workflow overrides, and capability matching"
token-estimate: 900
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Model selection resolution order across workflow, agent, and project levels",
    "FALLBACK_MODEL activation conditions",
    "SUITABILITY field interpretation during model selection",
    "Role-based model constraints (coordinator, researcher, executor)"
  ]
  DOES_NOT_COVER: [
    "Model tier definitions, token limits, and cost tables (see model-profiles reference)",
    "Cost tracking and budget enforcement (see BudgetTracker service)",
    "API connectivity and rate limiting (see CostBreaker/RateLimiter services)"
  ]
  CONSULT_WHEN: "A workflow spawns an agent and needs to determine which model to assign."
</scope>

## <rules>
  ### RESOLVE-1: Resolution order is workflow MODEL field > agent PREFERRED_MODEL > project config model_profile > "balanced"
  **Rationale:** Most specific wins. A workflow that explicitly sets MODEL has the strongest intent. Agent preferences are next. Project config is the baseline. The hardcoded "balanced" default ensures resolution always succeeds.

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
</rules>

## <examples>
  ### Example: Workflow Override
  **Context:** Workflow `peer-review.md` sets `MODEL: quality`. Agent `critic.md` has `PREFERRED_MODEL: balanced`.
  **Action:** Per RESOLVE-1, workflow MODEL field has highest precedence.
  **Result:** Critic agent runs with `quality` model for this workflow invocation. Outside this workflow, the agent's own `balanced` preference applies.

  ### Example: Fallback Activation
  **Context:** Agent `deep-researcher.md` has `PREFERRED_MODEL: quality`, `FALLBACK_MODEL: balanced`. Quality model API returns 503.
  **Action:** Per RESOLVE-2, preferred model is unavailable. Fallback activates.
  **Result:** Agent runs with `balanced` model. A warning is logged: "Preferred model unavailable, using fallback."

  ### Example: Budget for Code Generation
  **Context:** Task 7.3 spec says "Implement function `validateEmail(input: string): boolean` per RFC 5322 regex." No ambiguity.
  **Action:** Per RESOLVE-6, this is a DETERMINISTIC_CODE task with explicit spec. Budget model is acceptable.
  **Result:** Task executes with budget model, saving cost. The explicit spec and test cases catch any errors.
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
    }
  ]
  <!-- NOTE: All workflows that spawn agents implicitly follow these resolution rules.
       The resolution logic is implemented in the runtime, not in individual workflow files.
       This reference documents the algorithm that the runtime implements. -->
</consumers>
