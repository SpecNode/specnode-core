---
name: sn:bug
cli: sn bug
version: 1.0.0
description: Bug tracking and resolution CRUD
scope: PROJECT
argument-hint: "<subcommand> [args] [options]"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Provide full CRUD lifecycle management for bugs tracked by Bug Hunter.
  Supports listing, viewing, creating, updating, resolving, closing, searching,
  linking, statistics, trends, and LLM-powered triage.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: DETERMINISTIC_CODE (CRUD), BALANCED (triage)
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
  TEMPLATES: ["specnode/templates/bug.md"]
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: []
</context>

## <logic>
  ### Subcommands

  1. `sn bug list [--resolved] [--category] [--severity] [--milestone] [--json]` — List bugs with filters.
  2. `sn bug show <id>` — Display full bug detail with timeline.
  3. `sn bug add --title <title> --severity <severity> [--category] [--phase] [--description]` — Create bug manually.
  4. `sn bug update <id> [--status] [--severity] [--category] [--priority]` — Update bug fields.
  5. `sn bug resolve <id> [--phase] [--commit]` — Resolve bug (requires root cause + fix process + regression guard).
  6. `sn bug close <id> --wont-fix <reason>` — Close bug as won't fix.
  7. `sn bug stats [--milestone] [--json]` — Quality intelligence dashboard.
  8. `sn bug search <query>` — Search bugs by title/description.
  9. `sn bug triage [--batch-size]` — LLM-powered severity/category/root-cause proposals.
  10. `sn bug link <id> --phase <N>` — Link bug to a phase.
  11. `sn bug trend [--json]` — Cross-milestone bug trends.
</logic>

## <contract_out>
  PRODUCED_STATE: "Bug records created/updated/resolved"
  ARTIFACTS: [".planning/bugs/open/*.md", ".planning/bugs/resolved/*.md"]
  NEXT_PHASE_EXPECTATION: "Bug lifecycle management via CLI"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "All 11 subcommands are registered and functional",
    "Resolution enforces three gates (root cause, fix process, regression guard)",
    "Input validation rejects invalid enum values",
    "File and DB updates are synchronized"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>
