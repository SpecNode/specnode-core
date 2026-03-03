---
name: sn:util-version
cli: sn util version
version: 1.0.0
description: Display SpecNode version and component counts
scope: PROJECT
allowed-tools:
  - Read
  - Bash
  - Glob
---

## <intent>
  Quick version check — shows the SpecNode framework version, component
  inventory, and CLI tool version. Standard CLI hygiene for any tool.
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
  <!-- Fully frozen. Read-only. -->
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

  1. Read `package.json` for CLI version:
     ```bash
     node -e "console.log(require('./package.json').version)" 2>/dev/null || echo "unknown"
     ```

  2. Count SN components:
     ```bash
     echo "agents: $(ls agents/*.md 2>/dev/null | wc -l)"
     echo "workflows: $(ls specnode/workflows/*.md 2>/dev/null | wc -l)"
     echo "references: $(ls specnode/references/*.md 2>/dev/null | wc -l)"
     echo "templates: $(find specnode/templates -name '*.md' -o -name '*.json' 2>/dev/null | wc -l)"
     echo "commands: $(find commands/sn -name '*.md' 2>/dev/null | wc -l)"
     ```

  3. Read command template version:
     ```bash
     head -5 specnode/templates/command.md | grep 'version:'
     ```

  4. Display version info:
     ```
     ## SpecNode

     CLI version: {version from package.json}
     Template version: {version from command template}

     ### Component Inventory
     | Component | Count |
     |-----------|-------|
     | Agents | {N} |
     | Workflows | {N} |
     | References | {N} |
     | Templates | {N} |
     | Commands | {N} |
     | **Total** | **{sum}** |

     → Run `/sn:util-help` for available commands.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "User has version and component count information"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "Informational only — no follow-up expected"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "Version number was read from package.json",
    "Component counts reflect actual file counts",
    "No files were modified (read-only)"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
