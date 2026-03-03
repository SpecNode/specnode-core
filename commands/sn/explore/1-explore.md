---
name: sn:explore
cli: sn explore
version: 1.0.0
description: Interactive project explorer with TUI, web, and JSON output modes
scope: PROJECT
argument-hint: "[--web] [--no-ui] [--port <number>] [--view <name>] [--phase <number>]"
argument-instructions: |
  All arguments are optional flags.
  --web starts a web server with Mermaid diagrams instead of the TUI.
  --no-ui outputs the project snapshot as JSON to stdout.
  --port sets the web server port (default: 3718).
  --view sets the initial TUI view (home, phases, health, tree).
  --phase jumps directly to a specific phase's detail view.
allowed-tools:
  - Read
  - Bash
---

## <intent>
  Launch an interactive project explorer that visualizes project structure,
  phase lifecycle, DAG status, health metrics, and codebase topology.
  Three modes: TUI (default), web server (--web), JSON dump (--no-ui).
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
  1. Parse flags: --web, --no-ui, --port, --view, --phase.
  2. Verify .specnode/state.db exists. If not: error and exit.
  3. Initialize StateManager and DataLoader.
  4. Load ProjectSnapshot.
  5. Compute HealthMetrics.
  6. Branch:
     a. --no-ui: Output snapshot as JSON, exit.
     b. --web: Start WebServer on localhost:{port}, wait for Ctrl+C.
     c. Default: Launch Ink TUI with renderExplorer().
  7. Clean up StateManager on exit.
</logic>

## <contract_out>
  PRODUCED_STATE: "Project data visualized"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: null
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.8
  VALIDATION: [
    ".specnode/state.db exists",
    "StateManager initializes successfully",
    "ProjectSnapshot loads in <500ms"
  ]
</gate>
