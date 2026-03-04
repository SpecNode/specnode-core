---
name: agent-template-migration
version: 1.0.0
description: "Migration guide from Agent Template v1.1.0 to v2.0.0 — new sections, frontmatter fields, traits, and backward compatibility"
domain: templates
authority: "Agent template versioning, migration procedures, backward compatibility rules"
token-estimate: 800
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Step-by-step migration from v1.1.0 to v2.0.0",
    "New frontmatter field descriptions and defaults",
    "Trait assignment guide by agent role",
    "Trait conflict matrix",
    "Backward compatibility guarantee and coexistence rules"
  ]
  DOES_NOT_COVER: [
    "Agent-specific hardening details (see Phases 45-47)",
    "Runtime trait enforcement (v3.0 scope)",
    "Workflow template migration (see workflow template v1.2.0 directly)",
    "Iron Laws content (see Phase 56)"
  ]
  CONSULT_WHEN: "Upgrading an existing agent from v1.x to v2.0, creating a new v2.0 agent, or reviewing trait compatibility."
</scope>

## <rules>
  ### MIG-1: v1.x agents remain valid — all v2.0 sections and fields are ADDITIVE
  No existing agent section is removed, renamed, or restructured. An agent with version 1.0.0 that follows the v1.1.0 template works identically after the template is bumped to v2.0.0. Migration is opt-in per agent.
  **Rationale:** Backward compat is non-negotiable. The system must run with mixed v1.x and v2.0 agents.

  ### MIG-2: Migration order for each agent
  Follow this sequence when upgrading a single agent:
  1. Add new frontmatter fields (traits, tools_v2, runtime, iron_laws)
  2. Add `<scope_boundaries>` subsection inside `<role>` with 3-5 "I do NOT" statements
  3. Add `<rationalization_defense>` section (judgment agents only — those with judgment-authority trait)
  4. Add `<response_contract>` section with `<agent_status>` epilogue format
  5. Add `<self_assessment>` inside response_contract (mandatory for STRONG/PREMIUM suitability agents)
  6. Bump frontmatter version to 2.0.0
  **Rationale:** Ordered steps ensure consistent migration across all agents. Version bump is LAST to signal completion.

  ### MIG-3: Trait assignment follows agent role mapping
  Default trait assignments by role:
  - **DETERMINISTIC_CODE** → `traits: [tdd-enforcement]`
  - **AUDITOR** → `traits: [read-only-audit, adversarial-stance, judgment-authority]`
  - **DEEP_RESEARCHER** → `traits: []` (no default traits — researchers are flexible)
  - **STRATEGIC_PLANNER** → `traits: [judgment-authority]`
  - **COORDINATOR** → `traits: [judgment-authority]`
  - **SYNTHESIZER** → `traits: [creative-freedom]`
  Specific agents may deviate from defaults with documented rationale.
  **Rationale:** Default assignments match role responsibilities. Individual overrides are expected and welcomed.

  ### MIG-4: tools_v2.allowed/denied supplements the legacy tools list
  The legacy `tools:` flat list is preserved for v1.x backward compatibility. v2.0 agents should populate `tools_v2.allowed` and `tools_v2.denied` for explicit permission control. Both can coexist during the transition period.
  **Rationale:** tools_v2 provides more precise control (explicit deny) than the legacy list. But removing the legacy list would break v1.x agents.

  ### MIG-5: runtime.model_tier and runtime.thinking_budget start as null
  These fields are populated in Phase 58 (Per-Agent Model Routing). During migration, set both to null (use workflow/profile defaults).
  **Rationale:** Model routing is a separate concern. Template provides the fields; Phase 58 assigns values based on pressure test data.

  ### MIG-6: iron_laws starts as empty []
  Iron Laws are created in Phase 56. During migration, set to empty array. After Phase 56, agents reference relevant Iron Law IDs.
  **Rationale:** Iron Laws don't exist yet. The field is a forward-looking placeholder for constitutional governance.

  ### MIG-7: scope_boundaries MUST have 3-5 concrete "I do NOT" statements
  Each statement must be a specific prohibition: "I do NOT [specific action]." Not "I should avoid..." or "I try not to..." — hard negatives only. Each agent's boundaries should be unique to its role.
  **Rationale:** Vague boundaries don't constrain LLM behavior. Specific negatives create measurable compliance criteria for pressure tests.

  ### MIG-8: response_contract is always present; self_assessment is conditional
  Every v2.0 agent has a `<response_contract>` section defining the `<agent_status>` epilogue. The `<self_assessment>` subsection within it is:
  - **MANDATORY** for agents with suitability BEST_REASONING or BEST_EXECUTION (STRONG/PREMIUM tier)
  - **OPTIONAL** for agents with suitability FASTEST or CHEAPEST
  **Rationale:** Structured responses enable workflow routing decisions. Self-assessment adds overhead only where judgment quality matters most.
</rules>

## Trait Conflict Matrix

Traits that MUST NOT be combined on the same agent. If declared together, it is a specification error.

| Trait A | Trait B | Reason |
|---------|---------|--------|
| creative-freedom | judgment-authority | Creative agents generate without filtering; judgment agents filter without generating. Combining defeats both purposes. |
| creative-freedom | adversarial-stance | Creative agents expand possibilities; adversarial agents challenge claims. The mindsets are fundamentally opposed. |
| creative-freedom | read-only-audit | Creative agents produce artifacts; read-only audit agents MUST NOT produce artifacts. Tool permission conflict. |
| tdd-enforcement | read-only-audit | TDD requires Write/Bash (to write tests and run them); read-only audit denies Write. Tool permission conflict. |

### Compatible Combinations

| Combination | Use Case | Example Agent |
|-------------|----------|---------------|
| read-only-audit + adversarial-stance | Verification agents that challenge AND cannot modify | sn-verifier |
| read-only-audit + judgment-authority | Audit agents that make binding decisions without modifying | sn-plan-checker |
| adversarial-stance + judgment-authority | Agents that challenge claims AND make binding judgments | sn-verifier, sn-sanity-* |
| tdd-enforcement + judgment-authority | Code agents that follow TDD AND make execution decisions | sn-executor (limited judgment for deviation framework) |

## <examples>
  ### Example 1: Migrating sn-verifier from v1.0.0 to v2.0.0

  **Before (v1.0.0):**
  ```yaml
  name: sn-verifier
  version: 1.0.0
  role: AUDITOR
  suitability: BEST_REASONING
  tools:
    - Read
    - Glob
    - Grep
    - Bash
  ```

  **After (v2.0.0):**
  ```yaml
  name: sn-verifier
  version: 2.0.0
  role: AUDITOR
  suitability: BEST_REASONING
  tools:
    - Read
    - Glob
    - Grep
    - Bash
  traits: [read-only-audit, adversarial-stance, judgment-authority]
  tools_v2:
    allowed: [Read, Glob, Grep, Bash]
    denied: [Write, Edit, Task]
  runtime:
    model_tier: null
    thinking_budget: null
  iron_laws: []
  ```

  **New sections added:**
  - `<scope_boundaries>` inside `<role>`: "I do NOT modify code", "I do NOT create files", "I do NOT trust SUMMARY.md claims", "I do NOT soften FAIL without evidence"
  - `<rationalization_defense>`: 4 entries (judgment-authority rationalizations + verifier-specific ones)
  - `<response_contract>`: agent_status epilogue with COMPLETE/PARTIAL/FAILED + self_assessment (mandatory — BEST_REASONING)

  ### Example 2: Migrating sn-executor from v1.0.0 to v2.0.0

  **Before (v1.0.0):**
  ```yaml
  name: sn-executor
  version: 1.0.0
  role: DETERMINISTIC_CODE
  suitability: BEST_EXECUTION
  tools:
    - Read
    - Write
    - Edit
    - Glob
    - Grep
    - Bash
  ```

  **After (v2.0.0):**
  ```yaml
  name: sn-executor
  version: 2.0.0
  role: DETERMINISTIC_CODE
  suitability: BEST_EXECUTION
  tools:
    - Read
    - Write
    - Edit
    - Glob
    - Grep
    - Bash
  traits: [tdd-enforcement]
  tools_v2:
    allowed: [Read, Write, Edit, Glob, Grep, Bash]
    denied: [Task, WebSearch, WebFetch]
  runtime:
    model_tier: null
    thinking_budget: null
  iron_laws: []
  ```

  **New sections added:**
  - `<scope_boundaries>` inside `<role>`: "I do NOT design architecture", "I do NOT skip tasks", "I do NOT add unplanned features", "I do NOT commit without tests passing"
  - `<rationalization_defense>`: NOT added (executor is not a judgment agent — it follows the plan)
  - `<response_contract>`: agent_status epilogue with WAVE_COMPLETE/TASK_FAILED/CHECKPOINT + self_assessment (mandatory — BEST_EXECUTION)
</examples>

## Backward Compatibility Guarantee

### What v1.x agents get automatically
- No behavior change — agents without v2.0 sections work exactly as before
- Empty traits assumed: `traits: []` — no trait rules applied
- Legacy tools list still honored — tools_v2.allowed/denied are supplementary
- No response contract epilogue expected — workflows handle both v1.x and v2.0 returns
- No scope boundaries enforced — agent operates with full implicit scope

### What v1.x agents do NOT get
- No scope boundary enforcement (no explicit "I do NOT" constraints)
- No rationalization defense (no excuse/reality table)
- No structured response contract (no machine-parseable status epilogue)
- No self-assessment (no checklist compliance or confidence justification)
- No trait-inherited rules (no behavioral mixins from specnode/traits/)
- No tool restriction enforcement via tools_v2.denied

### Coexistence Rules
1. v1.x and v2.0 agents can coexist in the same workflow without issues
2. Workflows do not change behavior based on agent version
3. Plan-checker does not penalize v1.x agents for missing v2.0 sections
4. Migration is per-agent — no bulk migration required
5. Migration order is recommended (core agents first, then judgment, then workers) but not mandatory

### Version Detection
Agent version in frontmatter determines which template version it follows:
- `version: 1.x.x` → Agent Template v1.1.0 (all sections optional except tier-1)
- `version: 2.x.x` → Agent Template v2.0.0 (v2.0 sections expected but absence is not an error)

Workflows should NOT parse agent version to change dispatch behavior — this preserves forward compatibility.

## <consumers>
  LOADED_BY: [
    {
      file: "Phase 45 — Core Pipeline Agent Hardening",
      reason: "Uses migration guide to upgrade sn-executor, sn-planner, sn-plan-checker, sn-verifier"
    },
    {
      file: "Phase 46 — Judgment Agent Hardening",
      reason: "Uses migration guide to upgrade 7 judgment agents (coordinators + sanity agents)"
    },
    {
      file: "Phase 47 — Worker & Support Agent Hardening",
      reason: "Uses migration guide to upgrade 7 worker agents"
    },
    {
      file: "Future agent authors",
      reason: "Reference for creating new agents following v2.0 template"
    }
  ]
</consumers>
