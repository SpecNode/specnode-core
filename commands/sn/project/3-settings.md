---
name: sn:project-settings
cli: sn project settings
version: 1.0.0
description: Configure SN workflow toggles and model profile
scope: PROJECT
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Let the user configure how SN behaves — model profiles, workflow toggles,
  and project-level preferences — without editing JSON files manually. Changes
  take effect immediately for all subsequent commands.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: CHEAPEST
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/settings.md"
  ]
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/model-profiles.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: []
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  2. Read current config:
     ```bash
     test -f .specnode/config.json && cat .specnode/config.json || echo "{}"
     ```
     Parse into current settings object. Default values if missing:
     ```json
     {
       "model_profile": "balanced",
       "auto_commit": true,
       "plan_verification": true,
       "research_before_planning": true,
       "parallel_agents": true,
       "summary_complexity": "standard"
     }
     ```

  3. Display current settings to user:
     ```
     ## Current SN Settings

     Model Profile:          {model_profile} (quality | balanced | budget)
     Auto-commit:            {auto_commit}
     Plan verification:      {plan_verification}
     Research before plan:   {research_before_planning}
     Parallel agents:        {parallel_agents}
     Summary complexity:     {summary_complexity} (minimal | standard | complex)
     ```

  ### Workflow Delegation

  4. DELEGATE: @specnode/workflows/settings.md
     <!-- Workflow handles:
          - Present interactive menu via AskUserQuestion
          - If $ARGUMENTS matches a setting key, jump directly to that setting
          - Allow user to change one or more settings
          - Validate setting values against allowed options
          - Return: CHANGES_MADE with list of changed settings | NO_CHANGES -->

  ### Frozen Steps — Post-Workflow

  5. If `CHANGES_MADE`:
     - Write updated config to `.specnode/config.json`:
       ```bash
       mkdir -p .specnode
       ```
       Write JSON with 2-space indentation.
     - Display summary:
       ```
       ## Settings Updated
       {setting_name}: {old_value} → {new_value}
       (for each changed setting)
       ```
     - Commit:
       ```
       git add .specnode/config.json
       git commit -m "config: update SN settings"
       ```

  6. If `NO_CHANGES`:
     - "No changes made. Settings remain as shown above."
</logic>

## <contract_out>
  PRODUCED_STATE: "SN configuration updated and persisted"
  ARTIFACTS: [
    ".specnode/config.json"
  ]
  NEXT_PHASE_EXPECTATION: "All subsequent SN commands read config.json for behavior"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "config.json exists and is valid JSON",
    "All setting values are within allowed options",
    "If changes were made, git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.05"
  COST_MODEL: "CHEAPEST"
</budget>
