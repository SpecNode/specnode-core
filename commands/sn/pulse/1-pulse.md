---
name: sn:pulse
cli: sn pulse
version: 1.0.0
description: Project health dashboard — composite score, 12 metrics, sparkline trends
scope: PROJECT
argument-hint: "[--trend] [--json] [--no-save] [--history <N>]"
argument-instructions: |
  No required arguments.
  --trend shows sparkline trends from historical snapshots.
  --json outputs machine-readable JSON to stdout.
  --no-save suppresses health snapshot persistence.
  --history <N> displays the last N historical snapshots (default: 10).
allowed-tools:
  - Read
  - Bash
---

## <intent>
  Display a deterministic project health dashboard with a composite score (0-100)
  computed from 12 weighted metrics. The score is persisted for trend tracking
  and available in JSON format for CI/CD integration.
</intent>

## <capability>
  ROLE: UTILITY
  SUITABILITY: TIER_1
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
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--trend", description: "Show sparkline trends from historical snapshots" },
    { flag: "--json", description: "Output machine-readable JSON to stdout" },
    { flag: "--no-save", description: "Do not persist health snapshot to database" },
    { flag: "--history", description: "Display last N historical snapshots (default: 10)" }
  ]
</context>

## <logic>
  1. Check `.specnode/state.db` exists. If not: "No SpecNode project found. Run `sn init` first." — exit.

  2. Initialize StateManager from state.db.

  3. If `--history` flag:
     - Fetch last N snapshots from health_snapshots table.
     - Render history table and exit.

  4. Read `.planning/STATE.md` for active_phase and milestone.

  5. Run MetricsCollector.collect() to gather 12 raw metrics.

  6. Run PulseCalculator.compute() to normalize, weight, and produce composite score.

  7. Unless `--no-save`: persist HealthSnapshot to health_snapshots table.

  8. If `--json`: output PulseJsonOutput (version: 1) to stdout.

  9. Otherwise: render terminal table with composite score header, per-metric rows,
     attention items (metrics < 5/10), and optional sparkline trend column.

  10. Close StateManager.
</logic>

## <contract_out>
  PRODUCED_STATE: "Health snapshot computed and optionally persisted"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "Health data available for trend tracking and CI integration"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "state.db exists",
    "12 metrics collected (null for unavailable)",
    "Composite score in range 0-100",
    "Rating band assigned correctly"
  ]
  ON_FAIL: "DISPLAY_ERROR"
</gate>
