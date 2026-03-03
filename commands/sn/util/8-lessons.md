---
name: sn:lessons
cli: sn lessons
version: 1.0.0
description: Browse and filter phase lessons and estimation calibration data
scope: PROJECT
argument-hint: "[--phase <N>] [--category <cat>] [--severity <sev>] [--calibration] [--json]"
argument-instructions: |
  All arguments are optional filter flags.
  --phase <N> filters to a specific phase number (integer).
  --category <cat> filters by lesson category (process, technical, estimation).
  --severity <sev> filters by severity (critical, important, minor).
  --calibration shows estimation accuracy trends instead of lessons.
  --json outputs machine-readable JSON.
allowed-tools:
  - Read
  - Bash
---

## <intent>
  Display phase lessons and estimation calibration data from the project's SQLite database,
  filtered by phase, category, severity, or output format. Lessons are generated during
  phase transitions and stored in the phase_lessons table.
</intent>

## <capability>
  ROLE: UTILITY
  SUITABILITY: TIER_1
</capability>

## <logic>
  1. Locate the SpecNode database at `.specnode/state.db`.
     If missing: "No SpecNode project found. Run `sn project init` first." — exit.

  2. If `--calibration` flag is set:
     - Query `estimation_calibration` table.
     - Display calibration table grouped by phase, showing predicted/actual for each dimension.
     - If `--json`: output as JSON array.
     - Exit.

  3. Build filter object from flags (--phase, --category, --severity).

  4. Query `phase_lessons` table with filters.
     If no results: "No lessons found. Run `sn phase transition <N>` to generate lessons." — exit.

  5. If `--json`: output lessons as JSON array — exit.

  6. Display colored terminal table with columns: Phase, Category, Severity, Lesson (truncated to 57 chars).

  7. Print total count footer.
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Database exists and is readable",
    "Query returns expected results for applied filters",
    "Output format matches requested mode (terminal or JSON)"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
