---
name: sn:status
cli: sn status
version: 1.0.0
description: Phase lifecycle status dashboard — shows mode for all phases with next-step guidance
scope: PROJECT
argument-hint: "[--json] [--skipped] [--backfill] [--set-mode \"<phase> <mode> <reason>\"]"
argument-instructions: |
  No required arguments.
  --json outputs machine-readable JSON to stdout.
  --skipped shows all force-bypass records from the skipped_modes table.
  --backfill scans existing artifacts and populates lifecycle state for all phases.
  --set-mode "<phase> <mode> <reason>" manually corrects a phase's lifecycle mode.
allowed-tools:
  - Read
  - Bash
---

## <intent>
  Display the lifecycle state for all phases in the current project. Each phase
  shows its current mode (SCOPED through RETROSPECTED), a progress bar, and the
  next required action. Supports JSON output for YOLO pipeline integration,
  bypass log viewing, retroactive backfill, and manual mode corrections.
</intent>

## <capability>
  ROLE: UTILITY
  SUITABILITY: TIER_1
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <logic>
  1. Parse flags: --json, --skipped, --backfill, --set-mode.
  2. Initialize StateManager and LifecycleManager.
  3. If --set-mode: validate phase number and mode, record via upsertLifecycleTransition, exit.
  4. If --backfill: run retroactive backfill scanner, display results, exit.
  5. If --skipped: query skipped_modes table, display in table format, exit.
  6. Default: query all current modes, merge with ROADMAP.md phase metadata via RoadmapParser.
  7. Render cli-table3 table with columns: Phase, Name, Mode, Progress, Next Step.
  8. If --json: output JSON with version field instead of table.
</logic>

## <contract_out>
  PRODUCED_STATE: "Lifecycle status displayed (read-only unless --backfill or --set-mode)"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "User knows which phases need action and what command to run next"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "Output shows all phases with lifecycle modes",
    "--json produces valid JSON with version field",
    "--skipped shows bypass records or clean message",
    "--backfill populates lifecycle from existing artifacts"
  ]
</gate>
