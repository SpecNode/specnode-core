---
name: compression-anchors
version: 1.0.0
description: "Context compression retention rules — what must survive compression and what can be discarded"
domain: compression
authority: "Compression retention priorities and anchor types — what context MUST survive GC cycles"
token-estimate: 800
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Anchor types that survive context compression",
    "3-level retention priority system (MUST/SHOULD/MAY)",
    "Per-agent anchor selection based on role and task",
    "Compression safety rules to prevent information loss"
  ]
  DOES_NOT_COVER: [
    "Compression algorithms or implementation (see ContextGC in src/core/)",
    "Context loading strategy (see progressive-disclosure.md)",
    "Token counting and budget management (see agent template tool_strategy)"
  ]
  CONSULT_WHEN: "Implementing context compression, deciding what to retain during GC cycles, or designing an agent that operates under context pressure."
</scope>

## <rules>
  ### CA-1: MUST_RETAIN — These anchors survive ALL compression passes
  **Rationale:** Losing these anchors causes the agent to violate Iron Laws or miss critical constraints.
  **Anchor types:**
  - Iron Law IDs referenced by the current agent (`iron_laws: []` field)
  - Current task acceptance criteria (the active task being executed)
  - Scope boundaries (`<scope_boundaries>` from agent spec)
  - Active error context (the error being debugged or the finding being investigated)
  - Phase number and slug (identity of the current work)

  ### CA-2: SHOULD_RETAIN — These anchors survive standard compression but may be sacrificed under extreme pressure
  **Rationale:** Losing these anchors degrades quality but does not cause governance violations.
  **Anchor types:**
  - Phase description from ROADMAP.md
  - Dependency phase summaries (what prior phases produced)
  - Recent tool outputs (last 3 Read/Grep/Bash results)
  - Must-haves list from PLAN.md
  - Rationalization defense table entries

  ### CA-3: MAY_DISCARD — These can be removed during any compression pass
  **Rationale:** This context has been consumed and its value is already captured in the agent's work products.
  **Anchor types:**
  - Intermediate search results (Grep outputs from exploration)
  - Superseded tool outputs (earlier versions of files already re-read)
  - Completed task details (already committed to disk as artifacts)
  - Orientation context (initial reads consumed during the Orient step)
  - Prior agent return messages (already processed by the workflow)

  ### CA-4: Anchor retention is enforced per compression pass — never remove a MUST_RETAIN anchor regardless of context pressure
  **Rationale:** If context is so exhausted that MUST_RETAIN anchors compete for space, the agent must checkpoint and restart rather than operate without governance context. Dropping Iron Laws to save tokens creates ungoverned execution.

  ### CA-5: Anchor selection is role-dependent — each agent type has different critical anchors
  **Rationale:** An executor's critical anchors are task acceptance criteria and TDD rules. A verifier's critical anchors are the criteria being verified and adversarial-stance rules. One-size-fits-all anchor lists waste retention budget.
  **Role-specific MUST_RETAIN additions:**
  - EXECUTOR: Current task spec, TDD trait rules, deviation framework
  - VERIFIER: All acceptance criteria (not just current), adversarial-stance rules, evidence collected so far
  - PLANNER: Must-haves list, dependency graph, phase scope
  - RESEARCHER: Search strategy, discovered blockers, explored alternatives
</rules>

## <patterns>
  ### CA-PATTERN-1: Context Pressure Response
  **Trigger:** Agent reaches 70% context utilization.
  **Steps:**
  1. Identify all MAY_DISCARD anchors and remove them
  2. If still above 70%: write intermediate findings to a scratch file, then remove from context
  3. If still above 80%: review SHOULD_RETAIN anchors, keep only the 3 most relevant
  4. If still above 90%: checkpoint current progress and request fresh context
  5. NEVER remove MUST_RETAIN anchors — checkpoint instead
  **Outcome:** Context remains under budget while preserving governance-critical information.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "specnode/templates/agent.md",
      via: "tool_strategy CONTEXT_MANAGEMENT reference",
      uses: "CA-1 through CA-5 for context budget management guidance"
    },
    {
      file: "Phase 57 telemetry hooks",
      via: "context pressure events",
      uses: "CA-PATTERN-1 triggers for context pressure telemetry"
    }
  ]
</consumers>
