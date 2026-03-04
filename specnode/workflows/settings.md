---
name: settings
version: 1.1.0
description: "Orchestrates interactive settings configuration with validation and persistence"
triggered-by: sn:project:settings
pulse: false
budget-sensitivity: low
agents: []
---

## <purpose>
  Present an interactive settings menu for SN project configuration. Validates setting values against allowed options before persisting to .specnode/config.json. Without this workflow, users would have to hand-edit JSON config with no validation or guidance.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (optional setting key to jump directly to)",
    flags: [],
    state: "@.specnode/config.json",
    context: ["@.planning/PROJECT.md"],
    inheritance: "None"
  }

  RETURNS: {
    success: "CHANGES_MADE",
    failure: "FAILED(settings, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "NO_CHANGES"
  }

  PRODUCES: [
    ".specnode/config.json (updated)"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      []
  REFERENCES: ["@specnode/references/model-profiles.md"]
  AGENTS:     []
</context_load>

## <process>
  ### Phase A — Settings Menu
  <!-- Condition: always -->

  1. READ: .specnode/config.json for current values.

  2. BRANCH:
     - IF $ARGUMENTS matches a setting key: jump directly to that setting
     - ELSE: present full settings menu

  3. ASK_USER: "Which setting would you like to change?"
     OPTIONS: [
       "model_profile: {current}" → present profile options (quality/balanced/budget),
       "auto_commit: {current}" → toggle boolean,
       "plan_verification: {current}" → toggle boolean,
       "research_before_planning: {current}" → toggle boolean,
       "parallel_agents: {current}" → toggle boolean,
       "summary_complexity: {current}" → present options (minimal/standard/complex)
     ]
     DECISION_JOURNAL: Record settings changes.

  ### Phase B — Validation & Persistence
  <!-- Condition: if user made changes -->

  4. VALIDATE: Check new values against allowed options.
     - model_profile: must be quality | balanced | budget
     - auto_commit: must be boolean
     - plan_verification: must be boolean
     - research_before_planning: must be boolean
     - parallel_agents: must be boolean
     - summary_complexity: must be minimal | standard | complex

  5. WRITE: .specnode/config.json with validated changes.

  6. BRANCH:
     - IF changes made: RETURN CHANGES_MADE
     - IF no changes: RETURN NO_CHANGES
</process>

## <telemetry_hooks>
  ON_START:    "emit(RUN_ID, 'settings', 'started', timestamp)"
  ON_FAIL:     "emit(RUN_ID, 'settings', 'failed', error_code)"
  ON_COMPLETE: "emit(RUN_ID, 'settings', 'complete', {changes_made_count})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant. v3.0: Orchestrator intercepts. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->
  <!-- Utility workflow — minimal orchestrator surface. -->

  ON_WORKFLOW_INVOKE: {
    timing: "workflow entry",
    payload: "{ workflow: 'settings', arguments }",
    v3_action: "Orchestrator logs invocation, applies rate limiting"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Config file missing or malformed",
    action: "Create default config. Continue with settings menu.",
    rollback: "None"
  }

  PHASE_B_FAILURE: {
    trigger: "Invalid setting value",
    action: "Re-prompt user with valid options",
    rollback: "None — config unchanged"
  }
</error_protocol>

## <success_criteria>
  - [ ] Config changes validated before persistence
  - [ ] .specnode/config.json reflects user choices
  - [ ] Return value matches declared RETURNS
  - [ ] Decision Journal records changes made
</success_criteria>
