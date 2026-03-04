---
name: v3-migration-hooks
version: 1.0.0
description: "Migration path from v2.6 dormant orchestrator hooks to v3.0 live orchestrator event bus"
domain: architecture
authority: "Orchestrator hook types, v2.6→v3.0 migration format, interception patterns"
token-estimate: 850
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Four orchestrator hook types: PRE_AGENT_DISPATCH, POST_AGENT_RETURN, CHECKPOINT, REVISION_TRIGGER",
    "v2.6 dormant format (structured comments in <orchestrator_hook> section)",
    "v3.0 live format (events emitted to orchestrator event bus)",
    "Migration path for each hook type from v2.6 to v3.0",
    "Orchestrator interception patterns"
  ]
  DOES_NOT_COVER: [
    "Orchestrator implementation details (see .planning/memory/orchestrator-architecture.md)",
    "Model routing logic (see Phase 58)",
    "OAuth provider bridge (v3.0 scope)",
    "Database-backed registry migration"
  ]
  CONSULT_WHEN: "Adding orchestrator hooks to workflows, planning v3.0 orchestrator interception, or understanding the hook contract between v2.6 workflows and v3.0 orchestrator."
</scope>

## <rules>
  ### MH-1: Four orchestrator hook types
  **Rationale:** The v3.0 orchestrator needs to intercept workflows at four key points: before sending work to an agent, after receiving agent output, at state checkpoints, and at revision decision points. These four cover the full agent lifecycle within a workflow.
  **Hook types:**
  | Hook | Purpose | When |
  |------|---------|------|
  | PRE_AGENT_DISPATCH | Intercept before agent API call | Before SPAWN |
  | POST_AGENT_RETURN | Collect agent output and metrics | After AWAIT resolution |
  | CHECKPOINT | Persist state for crash recovery | After phase boundaries |
  | REVISION_TRIGGER | Intercept revision loop decisions | Before re-verify or re-plan |

  ### MH-2: v2.6 format — structured comments in `<orchestrator_hook>` section
  **Rationale:** In v2.6, workflows are markdown consumed by LLMs. The orchestrator hooks exist as structured comments that document the interception contract. They cost zero runtime tokens and serve as a specification that the v3.0 orchestrator will implement.
  **Format:**
  ```markdown
  ## <orchestrator_hook>
    <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
    <!-- Reference: @specnode/references/v3-migration-hooks.md -->

    HOOK_NAME: {
      timing: "before/after step {N}",
      payload: "{ field1, field2, ... }",
      v3_action: "description of orchestrator behavior"
    }
  </orchestrator_hook>
  ```

  ### MH-3: v3.0 format — live events on orchestrator event bus
  **Rationale:** When the v3.0 orchestrator controls workflow execution, it reads the hook definitions from the workflow spec (now stored as JSON in the registry) and emits actual events at each hook point.
  **Format:**
  ```typescript
  // v3.0 orchestrator reads hook definition from workflow JSON
  orchestrator.on('PRE_AGENT_DISPATCH', async (event) => {
    const model = await modelRouter.selectModel(event.agent_id, event.model_tier);
    const budget = await budgetGate.check(event.input_context_tokens, model);
    if (!budget.allowed) throw new BudgetExceeded(event);
    return { ...event, model, budget_approved: true };
  });
  ```

  ### MH-4: PRE_AGENT_DISPATCH payload
  **Rationale:** The orchestrator needs to know which agent, what model tier, how much context, and which workflow/phase to make routing and budget decisions.
  **Payload:**
  ```json
  {
    "agent_id": "string — agent being dispatched (e.g., sn-executor)",
    "model_tier": "string — agent's declared suitability tier (FASTEST/BALANCED/BEST_REASONING)",
    "input_context_tokens": "number — estimated input tokens for this dispatch",
    "workflow": "string — workflow name (e.g., execute-phase)",
    "phase": "number|null — phase number if phase-scoped"
  }
  ```

  ### MH-5: POST_AGENT_RETURN payload
  **Rationale:** The orchestrator needs agent output metrics for feedback loop training, cost tracking, and routing decisions on subsequent dispatches.
  **Payload:**
  ```json
  {
    "agent_id": "string — agent that completed",
    "status": "string — agent return status (COMPLETE, FAILED, NEEDS_REVISION, etc.)",
    "duration_ms": "number — wall-clock time for agent execution",
    "output_tokens": "number — tokens in agent response",
    "artifacts": "string[] — file paths created or modified by the agent"
  }
  ```

  ### MH-6: CHECKPOINT payload
  **Rationale:** Crash recovery requires knowing which workflow steps completed and what state to restore.
  **Payload:**
  ```json
  {
    "workflow": "string — workflow name",
    "phase_step": "string — completed phase/step identifier",
    "completed_steps": "string[] — list of all completed steps",
    "state_snapshot": "object — minimal state needed to resume (e.g., wave number, task statuses)"
  }
  ```

  ### MH-7: REVISION_TRIGGER payload
  **Rationale:** The orchestrator may want to override revision decisions (e.g., skip revision in budget-constrained runs, or force revision in quality-first runs).
  **Payload:**
  ```json
  {
    "workflow": "string — workflow name",
    "revision_cycle": "number — current cycle count",
    "max_cycles": "number — configured maximum",
    "trigger_reason": "string — what triggered the revision (NEEDS_REVISION, ISSUES_FOUND, etc.)",
    "auto_fixable_count": "number — items that can be auto-fixed",
    "manual_count": "number — items requiring human intervention"
  }
  ```
</rules>

## <patterns>
  ### MH-PATTERN-1: Orchestrator Hook Consumption Flow
  **Trigger:** v3.0 orchestrator processing a workflow step.
  **Steps:**
  1. Orchestrator reads workflow spec from registry (JSON)
  2. Before agent dispatch: check `<orchestrator_hook>` for PRE_AGENT_DISPATCH
  3. Execute interception logic (model selection, budget gate, context injection)
  4. Dispatch agent via model API
  5. On agent return: check `<orchestrator_hook>` for POST_AGENT_RETURN
  6. Log metrics, update feedback loop, route to next step
  7. At phase boundary: emit CHECKPOINT event
  8. If revision needed: check REVISION_TRIGGER, apply orchestrator overrides
  **Outcome:** Full agent lifecycle managed by orchestrator with hook-defined interception points.

  ### MH-PATTERN-2: Migration Timeline
  **Trigger:** Planning the v2.6 → v3.0 transition.
  **Steps:**
  1. **v2.6 (current):** Hooks exist as structured comments. Zero runtime cost. Workflows executed by host CLI (Claude Code, etc.).
  2. **v2.7 (future):** Hooks remain dormant. Orchestrator prototype reads hooks from markdown, validates format.
  3. **v3.0 (target):** Orchestrator activates hooks. Workflows stored as JSON in registry. Events emitted to event bus. Model routing, budget gates, and feedback loops operational.
  **Outcome:** Incremental migration with no breaking changes at any step.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "All 23 specnode/workflows/*.md",
      via: "<orchestrator_hook> section",
      uses: "MH-2 format for v2.6 dormant hooks, MH-4 through MH-7 for payload definitions"
    },
    {
      file: "specnode/references/telemetry-event-schema.md",
      via: "Cross-reference",
      uses: "MH-4/MH-5 payloads align with TE-1 event schema fields"
    },
    {
      file: ".planning/memory/orchestrator-architecture.md",
      via: "Design reference",
      uses: "MH-PATTERN-2 migration timeline aligns with orchestrator architecture phases"
    }
  ]
</consumers>
