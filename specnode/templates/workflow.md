# SN Workflow Template

> Version: 1.2.0
> Status: LOCKED
> Purpose: Standard workflow format for the SpecNode orchestrator.
> Definition: The orchestration logic for multi-agent coordination, branching, and state transitions.

---

```markdown
---
name: workflow-name
version: 1.1.0
description: "One-line description of the orchestration goal"
triggered-by: sn:namespace:command
pulse: true                                       # [tier-2] emits real-time telemetry to Desktop App
budget-sensitivity: standard                      # [tier-2] low | standard | high — controls mid-workflow model downgrades
agents:                                           # [optional] agents this workflow may spawn
  - sn-agent-alpha
  - sn-agent-beta
---

## <purpose>
  The qualitative WHY behind this workflow.
  Not what it does technically — what orchestration outcome it achieves.

  Used by the Ghost Auditor to verify that the agentic coordination
  aligned with the user's high-level vision from the calling command's <intent>.

  If this workflow were deleted, what capability would the system lose?
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (passed from calling command, already validated)",
    flags: ["--flag-name: effect on workflow behavior"],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/PROJECT.md",
      "@.planning/ROADMAP.md"
    ],
    inheritance: "constraint chain from calling command's <inheritance>"
  }
  <!-- What the calling command has already done before delegation:
       - Validated arguments and project existence
       - Created directories
       - Read initial state
       The workflow can assume these preconditions are met. -->

  RETURNS: {
    success: "APPROVED | COMPLETED | MAPPING_COMPLETE",
    failure: "CANCELLED | FAILED(phase, reason) | BLOCKED(reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "CHECKPOINT(id, details) | NEEDS_INPUT(question)"
  }
  <!-- The calling command's post-delegation frozen steps handle each
       return value. Every possible return MUST be listed here.
       DRIFT_DETECTED fires when output diverges from the command's <intent>. -->

  PRODUCES: [
    "path/to/artifact/one.md",
    "path/to/artifact/two.md"
  ]
  <!-- Artifacts created during this workflow. The calling command
       verifies these exist after the workflow returns success. -->
</contract>

## <context_load>
  <!-- Files to read BEFORE the process begins. Organized by role. -->

  PROJECT:    ["@.planning/PROJECT.md", "@.planning/REQUIREMENTS.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists)"]
  REFERENCES: ["@specnode/references/relevant-reference.md"]
  AGENTS:     ["@agents/sn-agent-alpha.md", "@agents/sn-agent-beta.md"]
  <!-- Any section can be empty: PHASE: [] -->
  <!-- Files marked with (if exists) are optional reads. -->
</context_load>

## <preflight>                                      # [v1.2: NEW — pre-dispatch validation]
  <!-- Validates minimum context sufficiency before dispatching each agent.
       Prevents wasted API calls on agents that will fail due to missing input.

       Behavior:
       - v2.6: ADVISORY — logged warning, workflow proceeds
       - v3.0: MANDATORY — workflow halts if preflight fails

       Fields:
       ```yaml
       REQUIRED_ARTIFACTS: [
         "{path/to/artifact.md} — {why this artifact must exist}"
       ]
       REQUIRED_CONTEXT: [
         "{path/to/context-file} — {what context this provides}"
       ]
       PHASE_STATUS_CHECK: {
         expected: "{status value the phase should have}",
         halt_on_mismatch: false   # v2.6: false (advisory), v3.0: true (mandatory)
       }
       HANDOFF_VALIDATION: [
         "{artifact_path} — verify this file exists and is non-empty before SPAWN"
       ]
       ```

       Preflight runs BEFORE each SPAWN step in the <process>.
       If any check fails:
         v2.6: Log "PREFLIGHT WARNING: {check} failed — proceeding anyway"
         v3.0: RETURN BLOCKED("{check} failed — cannot dispatch agent")

       Example:
       ```yaml
       REQUIRED_ARTIFACTS:
         - ".planning/phases/{N}-{slug}/{N}-PLAN.md — executor needs plan"
       REQUIRED_CONTEXT:
         - ".planning/PROJECT.md — project description for agent context"
       PHASE_STATUS_CHECK:
         expected: "planned"
         halt_on_mismatch: false
       HANDOFF_VALIDATION:
         - ".planning/phases/{N}-{slug}/{N}-SUMMARY.md — verify execution output"
       ```

       v1.1 workflows without <preflight> have no pre-dispatch validation — fully backward compatible.
  -->
</preflight>

## <process>
  <!--
    The orchestration logic. Organized into Phases (capital P).
    Each Phase groups related steps toward a sub-goal.

    Step types:
      READ      — load a file for context
      SPAWN     — dispatch a subagent via Task tool
      FORK      — speculative branching: run N paths in parallel, take best
      ASK_USER  — prompt user via AskUserQuestion (with Decision Journal)
      BRANCH    — conditional logic (IF/ELSE)
      ITERATE   — loop with exit condition (phase-level)
      WRITE     — create or update a file
      VALIDATE  — check a condition before proceeding
      COMMIT    — stage and commit artifacts (within wave/checkpoint boundaries)

    Phases can be conditional (only run if flag/condition is met).
    Phases can iterate (with max iteration count).
    Phases can declare a <context_filter> to shed weight between phases.
  -->

  ### Phase A — {Phase Name}
  <!-- Condition: always | if {condition} -->

  1. READ: {file} for {purpose}.

  2. FORK: (speculative branching)
     - PATH_A (speed): SPAWN @agents/sn-agent-alpha.md
       MODEL: budget
       INPUT: { objective: "Fast exploration of {topic}" }
     - PATH_B (depth): SPAWN @agents/sn-agent-alpha.md
       MODEL: quality
       INPUT: { objective: "Deep investigation of {topic}" }
     RESOLVE: first path returning SUCCESS with confidence > 0.85
     DECISION_JOURNAL: Record discarded path's approach and estimated cost.

  3. WRITE: {artifact} with winning path output.

  ### Phase B — {Phase Name}
  <!-- Condition: always -->
  <!-- Iteration: max 2 (re-enter on checker feedback) -->
  <context_filter>
    CARRY_FORWARD: "Structured outputs from Phase A (artifacts, decisions, constraints)"
    DISCARD: "Raw agent logs, intermediate exploration data, discarded FORK paths"
  </context_filter>

  4. SPAWN: @agents/sn-agent-beta.md
     MODEL: (if budget_remaining > threshold then "quality" else "balanced")
     INPUT: {
       objective: "Transform Phase A results into {target artifact}",
       files_to_read: ["{artifact from Phase A}"],
       constraints: "from <inheritance>"
     }
     AWAIT: COMPLETE | NEEDS_REVISION

  5. VALIDATE: Check {artifact} against inheritance constraints.
     - IF PASS: continue.
     - IF FAIL: feed errors back to step 4, ITERATE Phase B.

  ### Phase C — {Finalization}
  <!-- Condition: always -->

  6. ASK_USER: Present results summary.
     DECISION_JOURNAL: Include rejected alternatives from Phase A FORK.
     OPTIONS: [
       "Approve"  → RETURN APPROVED,
       "Revise"   → gather feedback, ITERATE Phase B,
       "Cancel"   → RETURN CANCELLED
     ]

</process>

## <telemetry_hooks>                              # [tier-2: activates when Desktop App exists]
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', drift_score)"
  ON_FORK_RESOLVE:   "emit(RUN_ID, FORK_ID, 'resolved', winner, discarded_cost)"
  <!-- Until Desktop App / telemetry receiver exists, this section is ignored.
       When active, enables Live Heatmap visualization of workflow progress. -->
</telemetry_hooks>

## <error_protocol>
  <!--
    Per-phase error handling. What to do when things go wrong.
    Each phase has its own failure mode and recovery strategy.
  -->

  PHASE_A_FAILURE: {
    trigger: "All FORK paths fail or agent spawn fails",
    action: "RETURN BLOCKED(reason) — command will offer user alternatives",
    rollback: "None needed — no artifacts created yet"
  }

  PHASE_B_FAILURE: {
    trigger: "Agent fails or iteration limit exceeded with unresolved issues",
    action: "RETURN FAILED(phase_b, reason) — include partial artifact if available",
    rollback: "Delete incomplete artifacts from this phase"
  }

  PHASE_C_FAILURE: {
    trigger: "User cancels",
    action: "RETURN CANCELLED",
    rollback: "Delete produced artifacts (keep reusable research)"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Total workflow duration exceeds reasonable limit",
    action: "Snapshot current state to .planning/debug/{workflow}-timeout.md.
             RETURN FAILED(timeout, 'workflow exceeded time limit')",
    rollback: "Preserve completed phase artifacts. Delete in-progress artifacts."
  }

  CONTEXT_OVERFLOW: {
    trigger: "Orchestrator context approaching limit between phases",
    action: "Write intermediate results to file. Apply <context_filter>.
             Read file references instead of holding raw data in context.",
    rollback: "None — prevention strategy, not failure recovery"
  }
</error_protocol>

## <success_criteria>
  - [ ] All PRODUCES artifacts listed in <contract> exist and are non-empty
  - [ ] Return value matches one of the declared RETURNS
  - [ ] No partial/orphaned artifacts left from failed phases
  - [ ] User was consulted at all decision points (no silent defaults)
  - [ ] Decision Journal populated for all FORK/ASK_USER steps with alternatives
  - [ ] Drift score within acceptable threshold (when telemetry active)
  - [ ] Total cost within budget-sensitivity parameters (when cost tracking active)
</success_criteria>
```

---

## Section Reference

| # | Section | Tier | Required | Purpose |
|---|---------|------|----------|---------|
| — | **Frontmatter** | 1 | Always | Identity: name, version, trigger, agents, observability |
| 1 | `<purpose>` | 1 | Always | WHY — qualitative goal for Ghost Audit |
| 2 | `<contract>` | 1 | Always | RECEIVES / RETURNS / PRODUCES — handoff with command |
| 3 | `<context_load>` | 1 | Always | Files to pre-load before process starts |
| 3.5 | `<preflight>` | 1 | Always | **v1.2 NEW** — Pre-dispatch validation (advisory v2.6, mandatory v3.0) |
| 4 | `<process>` | 1 | Always | **Orchestration steps** — phases, agents, branching, speculation, +HANDOFF |
| 5 | `<telemetry_hooks>` | 2 | Optional | Live observability events (activates with Desktop App) |
| 6 | `<error_protocol>` | 1 | Always | Per-phase failure handling, rollback, global safeguards |
| 7 | `<success_criteria>` | 1 | Always | Completion checklist |

v1.1 workflows remain valid — `<preflight>` is additive. Workflows without it have no pre-dispatch validation.

---

## Process Step Types

| Step Type | Syntax | When to Use |
|-----------|--------|-------------|
| **READ** | `READ: {file} for {purpose}` | Load context mid-workflow |
| **SPAWN** | `SPAWN: @agents/{name}.md` + MODEL + INPUT + AWAIT | Dispatch single subagent |
| **FORK** | `FORK:` + PATH_A/PATH_B + RESOLVE + DECISION_JOURNAL | Speculative parallel branching |
| **ASK_USER** | `ASK_USER: {prompt}` + DECISION_JOURNAL + OPTIONS | User decision with audit trail |
| **BRANCH** | `BRANCH:` + IF/ELSE conditions | Deterministic conditional logic |
| **ITERATE** | Phase-level `Iteration: max N` | Loops (plan→check→revise) |
| **WRITE** | `WRITE: {artifact} with {content}` | Create/update files |
| **VALIDATE** | `VALIDATE: {condition}` + pass/fail paths | Check before proceeding |
| **COMMIT** | `COMMIT: {files} with message "{msg}"` | Atomic git commit within workflow |
| **HANDOFF** | `HANDOFF: from=@agent-a to=@agent-b` + ARTIFACTS + CONSTRAINTS | Structured inter-agent context passing (see agent-handoff-protocol.md) |

### FORK vs BRANCH

| | FORK | BRANCH |
|---|------|--------|
| **Nature** | Speculative — run paths simultaneously | Deterministic — pick one path |
| **Execution** | Parallel (both run) | Sequential (one runs) |
| **Cost** | Higher (pays for discarded path) | Lower (only chosen path runs) |
| **Use when** | Outcome is uncertain, speed matters | Condition is known (flag, state) |
| **Audit** | DECISION_JOURNAL records discarded path | No journal needed |

### Context Filters

Declared at the top of a Phase to shed context weight from previous phases:

```
<context_filter>
  CARRY_FORWARD: "What to keep (structured outputs, decisions, constraints)"
  DISCARD: "What to drop (raw logs, exploration data, discarded paths)"
</context_filter>
```

Use between any two phases where Phase A produces large raw data that Phase B doesn't need in full. Critical for workflows spanning 3+ phases or spawning multiple agents.

### HANDOFF Step

Used when the output of one agent feeds directly into another. References the
`agent-handoff-protocol.md` reference for message format.

```
HANDOFF: from=@agents/sn-planner.md to=@agents/sn-executor.md
  CONTEXT_TYPE: artifact_ref
  ARTIFACTS: [".planning/phases/{N}-{slug}/{N}-PLAN.md"]
  CONSTRAINTS: "inherited from workflow + plan constraints"
```

HANDOFF is syntactic sugar — it combines:
1. Validation that ARTIFACTS exist (preflight check)
2. SPAWN of the `to` agent with artifacts in files_to_read
3. Structured handoff metadata in the SPAWN INPUT

Simple pipelines can use raw SPAWN without HANDOFF. Complex 3+ agent chains benefit from the structure and traceability.

---

## Key Design Decisions

### 1. `<process>` supports Phases with context boundaries
Allows organizing orchestration into distinct stages with `<context_filter>` between them. This prevents context window saturation — the only way to build 100+ file projects without the model losing coherence.

### 2. FORK enables speculative execution
Run two strategies simultaneously, take the best result. The workflow can be "optimistically fast" (Path A) while having a "conservative fallback" (Path B). Budget-sensitivity controls whether FORK is allowed.

### 3. DECISION_JOURNAL creates an audit trail
Every FORK and ASK_USER step records rejected alternatives with rationale. This feeds directly into plan-assessment and post-hoc analysis — a SpecNode original with no GSD equivalent.

### 4. DRIFT_DETECTED is a first-class return type
When output diverges from the command's `<intent>`, that's not FAILED (work completed) and not BLOCKED (work could proceed). Semantic drift is its own category requiring its own remediation.

### 5. Error handling scales to complexity
Heavy workflows get per-phase entries + GLOBAL_TIMEOUT + CONTEXT_OVERFLOW. Simple workflows (health, settings) use a single global entry. The template supports both without forcing verbosity.

### 6. Tier-2 fields are included but dormant
`pulse`, `budget-sensitivity`, and `<telemetry_hooks>` exist in the template for when Desktop App and cost tracking infrastructure are built. Until then, they serve as documentation of future capability.
