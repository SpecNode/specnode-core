---
name: sn:process-create
cli: sn process create
version: 1.0.0
description: Create a new process workflow from natural language
scope: PROJECT
argument-hint: "<name> --description <desc> [--auto-approve]"
argument-instructions: |
  <name> is the process slug (lowercase, hyphens, 2-60 chars).
  --description provides the natural language workflow description.
  --auto-approve skips the approval prompt and executes immediately.
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Compose a multi-step MCP workflow from a natural language description.
  Uses LLM-driven intent parsing to decompose user requests into ordered
  MCP tool call steps, validates them against connected server inventories,
  and produces a YAML manifest + Markdown process sheet for human approval.
</intent>

## <capability>
  ROLE: WORKFLOW_COMPOSER
  SUITABILITY: BEST_BALANCED
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: [
    "@.specnode/project/constraints.json"
  ]
</inheritance>

## <execution_context>
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/mcp-integration.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--description", description: "Natural language workflow description (required)" },
    { flag: "--auto-approve", description: "Skip approval prompt and save immediately" }
  ]
</context>

## <logic>
  1. Parse $ARGUMENTS to extract process name and flags.
     If no name provided: "Usage: `/sn:process-create <name> --description <desc>`" — exit.

  2. Validate name: must match `PROCESS_NAME_REGEX` (lowercase alphanumeric + hyphens, 2-60 chars).
     Slugify via `slugifyProcessName()`.

  3. Require --description flag. If missing: "Error: --description is required." — exit.

  4. Load ConfigManager, get MCP server list.
     If no servers: "Error: No MCP servers configured. See 'sn doctor --mcp' for help." — exit.

  5. Connect to MCP servers via MCPClientManager.connectAll().
     Build serverToolMap: Map<serverName, AdaptedTool[]>.

  6. Check if manifest already exists via ManifestBuilder.manifestExists().
     If exists: "Error: Process '{name}' already exists." — exit.

  7. Parse intent: call IntentParser.parseIntent(description, serverToolMap).
     This uses LLMRouter.executeObject with Tier 2 and a Zod schema.

  8. Match tools: call ToolMatcher.matchTools(intent.steps, serverToolMap).
     Display match statistics.

  9. Build manifest: ManifestBuilder.buildManifest(slug, intent.description, matches).

  10. Render process sheet via ProcessSheetRenderer.render(manifest).
      Display to user for review.

  11. Unless --auto-approve: prompt for confirmation via enquirer.
      If rejected: "Process creation cancelled." — exit.

  12. Persist: ManifestBuilder.writeManifest(manifest).
      Write process sheet: ProcessSheetRenderer.writeSheet(manifest).

  13. Advisory SQLite recording in process_workflows table (try/catch, non-blocking).

  14. Disconnect MCP servers in finally block.

  15. Display summary: manifest path, sheet path, next step ("sn process resume {name}").
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.80
  VALIDATION: [
    "YAML manifest written to .specnode/process/{name}.yaml",
    "Process sheet written to .specnode/process/{name}-sheet.md",
    "At least one MCP server connected and tools discovered",
    "LLM intent parsing returned valid WorkflowIntent",
    "All steps have tool assignments (matched or UNMATCHED)"
  ]
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.30"
  COST_MODEL: "BEST_BALANCED"
</budget>
