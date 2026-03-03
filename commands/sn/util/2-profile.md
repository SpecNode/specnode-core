---
name: sn:util-profile
cli: sn util profile
version: 1.0.0
description: Switch model profile for SN agents
scope: PROJECT
argument-hint: "<quality|balanced|budget>"
allowed-tools:
  - Read
  - Write
  - Bash
---

## <intent>
  Switch the model profile that SN agents use, trading cost for quality.
  A single command changes the profile for all subsequent agent spawns
  without needing to configure individual commands.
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
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/model-profiles.md"
  ]
  <!-- Fully frozen. No workflow needed. -->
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

  1. Parse $ARGUMENTS:
     - Extract profile name.
     - Valid values: `quality`, `balanced`, `budget`.
     - If no argument or invalid value:
       ```
       Usage: /sn:util-profile <quality|balanced|budget>

       Profiles:
       - quality  — Best reasoning models. Slower, more expensive, highest accuracy.
       - balanced — Good balance of speed and quality. Default.
       - budget   — Fastest, cheapest models. Good for simple tasks.
       ```
       Exit.

  2. Read current config:
     ```bash
     test -f .specnode/config.json && cat .specnode/config.json || echo "{}"
     ```

  3. Check if profile is already set to requested value:
     - If same: "Profile is already set to `{profile}`." — exit.

  4. Update config.json:
     - Set `model_profile` to the requested value.
     ```bash
     mkdir -p .specnode
     ```
     Write updated config.

  5. Commit:
     ```
     git add .specnode/config.json
     git commit -m "config: switch model profile to {profile}"
     ```

  6. Display confirmation:
     ```
     Model profile switched: {old_profile} → {new_profile}

     All subsequent SN agent spawns will use the {new_profile} profile.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Model profile updated in config.json"
  ARTIFACTS: [
    ".specnode/config.json (modified)"
  ]
  NEXT_PHASE_EXPECTATION: "All SN commands read config.json and spawn agents with the selected profile"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 1.0
  VALIDATION: [
    "config.json contains valid model_profile value",
    "Profile is one of: quality, balanced, budget",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ABORT"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
