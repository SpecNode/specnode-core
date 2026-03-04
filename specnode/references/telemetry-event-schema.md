---
name: telemetry-event-schema
version: 1.0.0
description: "Canonical telemetry event schema and hook patterns for all SpecNode workflows"
domain: quality
authority: "Event format, hook patterns, dormancy rules for within-workflow telemetry"
token-estimate: 800
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Canonical telemetry event schema (8 fields)",
    "Three hook patterns: standard (4-event), pipeline (5-event), utility (3-event)",
    "Dormant tier classification (Tier-2: structured comments, zero runtime overhead)",
    "Hook placement rules within workflow files",
    "Metadata customization guidelines per workflow type"
  ]
  DOES_NOT_COVER: [
    "Runtime telemetry collection (v3.0 orchestrator responsibility)",
    "Telemetry dashboards or visualization",
    "Cross-session analytics or aggregation",
    "Log shipping or external telemetry sinks"
  ]
  CONSULT_WHEN: "Adding telemetry hooks to new or existing workflows, defining event metadata, or implementing v3.0 telemetry collection."
</scope>

## <rules>
  ### TE-1: Canonical event schema has 8 required fields
  **Rationale:** A single schema ensures all workflows emit structurally identical events, enabling uniform collection and analysis by the v3.0 orchestrator.
  **Schema:**
  ```json
  {
    "event": "string — event name (e.g., ON_PHASE_START, ON_STEP_FAIL)",
    "workflow": "string — workflow name (e.g., execute-phase, verify-work)",
    "agent": "string|null — agent ID if agent-dispatched (e.g., sn-executor), null for non-agent steps",
    "phase": "number|null — phase number if phase-scoped, null for non-phase workflows",
    "timestamp": "ISO 8601 — when the event occurred",
    "duration_ms": "number|null — elapsed time (null for start events, populated for complete/fail events)",
    "status": "string — event status (started, running, complete, failed)",
    "metadata": "object — workflow-specific additional data (see TE-PATTERN-2)"
  }
  ```

  ### TE-2: Three hook patterns cover all workflow types
  **Rationale:** Workflows vary in complexity. A 4-agent pipeline needs more granular events than a utility config workflow. Three patterns provide appropriate granularity without over-engineering simple workflows.
  - **Standard (4-event):** For workflows with agent dispatch and multi-phase processes.
  - **Pipeline (5-event):** For workflows with sequential multi-agent pipelines or coordinator-worker patterns.
  - **Utility (3-event):** For simple workflows without agent dispatch.

  ### TE-3: Standard pattern — 4 events
  **Rationale:** Covers the lifecycle of a typical agent-dispatching workflow: start, step progression, failure, and completion.
  **Events:**
  ```
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', {metadata})"
  ```
  **Used by:** add-tests, assess-plan, debug, discuss-phase, execute-phase, freeze-plan, map-codebase, new-milestone, new-project, plan-milestone-gaps, plan-phase, quick, transition, verify-phase, verify-work

  ### TE-4: Pipeline pattern — 5 events
  **Rationale:** Multi-agent sequential pipelines need per-step completion tracking in addition to per-step start and failure.
  **Events:**
  ```
  ON_PHASE_START:    "emit(RUN_ID, '{workflow}', 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_NAME, 'running', agent_id)"
  ON_STEP_COMPLETE:  "emit(RUN_ID, STEP_NAME, 'complete', {step_metadata})"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_NAME, 'failed', error_reason)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, '{workflow}', 'complete', {summary_stats})"
  ```
  **Used by:** sanity-check, research-phase, yolo-phase, yolo-milestone

  ### TE-5: Utility pattern — 3 events
  **Rationale:** Simple workflows that do not dispatch agents need only start, fail, and complete events. Adding step-level events would produce noise without value.
  **Events:**
  ```
  ON_START:    "emit(RUN_ID, '{workflow}', 'started', timestamp)"
  ON_FAIL:     "emit(RUN_ID, '{workflow}', 'failed', error_code)"
  ON_COMPLETE: "emit(RUN_ID, '{workflow}', 'complete', {result_metadata})"
  ```
  **Used by:** audit-milestone, health, map-process, settings

  ### TE-6: All hooks are Tier-2 dormant — zero runtime overhead
  **Rationale:** In v2.6, workflows are markdown specs consumed by LLM agents. There is no runtime event bus. Hooks exist as structured comments that document what events WOULD be emitted. The v3.0 orchestrator activates these hooks by reading the structured format and emitting actual events. In v2.6, these comments cost zero tokens at runtime (agents do not act on them) and serve only as architectural documentation.
</rules>

## <patterns>
  ### TE-PATTERN-1: Hook Placement in Workflow Files
  **Trigger:** Adding or verifying telemetry hooks in a workflow.
  **Steps:**
  1. Locate the `</process>` boundary (end of process section)
  2. Place `## <telemetry_hooks>` AFTER `</process>` and BEFORE `## <error_protocol>`
  3. For workflows without `<error_protocol>` (e.g., map-process.md): append at end of file
  4. Include the closing `</telemetry_hooks>` tag
  **Outcome:** Consistent placement across all 23 workflows.

  ### TE-PATTERN-2: Metadata Customization
  **Trigger:** Choosing the `metadata` object contents for a workflow's ON_PHASE_COMPLETE event.
  **Steps:**
  1. Identify the workflow's primary output metric (e.g., test_count for add-tests, verdict for sanity-check)
  2. Include 2-4 fields that summarize the workflow's outcome
  3. Use the same field names as the workflow's RETURNS contract where possible
  4. Keep metadata flat (no nested objects) for easy v3.0 indexing
  **Outcome:** Each workflow's completion event carries meaningful, workflow-specific data.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "All 23 specnode/workflows/*.md",
      via: "<telemetry_hooks> section",
      uses: "TE-1 schema for event format, TE-2 through TE-5 for pattern selection, TE-6 for dormancy"
    },
    {
      file: "specnode/references/v3-migration-hooks.md",
      via: "Cross-reference",
      uses: "TE-1 schema as the event format v3.0 orchestrator collects"
    }
  ]
</consumers>
