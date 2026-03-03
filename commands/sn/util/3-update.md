---
name: sn:util-update
cli: sn util update
version: 1.0.0
description: Check for and install SN updates
scope: PROJECT
allowed-tools:
  - Read
  - Bash
  - AskUserQuestion
---

## <intent>
  Check if a newer version of SpecNode is available and offer to install it.
  Keep the user on the latest version without requiring manual version checks
  or package manager knowledge.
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
  REFERENCES: []
  <!-- Fully frozen. No workflow needed. -->
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: null
  FLAGS: []
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Detect current SN version:
     ```bash
     # Check package.json in SN install directory
     cat node_modules/specnode/package.json 2>/dev/null | grep '"version"' | head -1
     # Or check global install
     npm list -g specnode 2>/dev/null | grep specnode
     ```
     If version not detectable: "Cannot determine current SN version." — continue to step 3.

  2. Display current version:
     ```
     Current version: {version}
     ```

  3. Check for latest version:
     ```bash
     npm view specnode version 2>/dev/null
     ```
     If npm check fails:
     - "Could not check for updates. Verify internet connection." — exit.

  4. Compare versions:
     - If current == latest: "You're on the latest version ({version}). No update needed." — exit.
     - If current < latest: continue to step 5.
     - If version unknown: show latest available, continue to step 5.

  5. Display update information:
     ```
     ## Update Available

     Current: {current_version}
     Latest:  {latest_version}
     ```

  6. Check for changelog:
     ```bash
     # Try to fetch changelog for the new version
     npm view specnode changelog 2>/dev/null
     ```
     If available, display key changes.

  7. Ask user: "Install update?"
     a. "Install" — proceed to step 8
     b. "Skip" — "Update skipped. Run `/sn:util-update` when ready." — exit

  8. Install update:
     ```bash
     npm install specnode@latest
     ```
     If install fails:
     - Display error.
     - Suggest manual install command. — exit.

  9. Verify installation:
     ```bash
     npm list specnode 2>/dev/null | grep specnode
     ```

  10. Display result:
      ```
      ## Updated Successfully

      {old_version} → {new_version}

      {changelog summary if available}

      Restart your session to use the new version.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "SN updated to latest version (or user chose to skip)"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "User restarts session to pick up new version"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Version check completed successfully",
    "If update installed, new version is verified",
    "User was informed of outcome"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
