---
name: sn:report
cli: sn report
version: 1.0.0
description: Generate stakeholder-readable progress reports in multiple formats and audience modes
scope: PROJECT
argument-hint: "[--audience <mode>] [--output <format>] [--json] [--period <duration>] [--since <date>] [--milestone <version>] [--compare <v1,v2>]"
argument-instructions: |
  No positional arguments. All options are flags:
  --audience: developer (default), lead, stakeholder
  --output: terminal (default), markdown
  --json: Machine-readable JSON output (overrides --output and --audience)
  --period: Activity filter by duration (e.g. 30d, 7d). Mutually exclusive with --since.
  --since: Activity filter by start date (e.g. 2026-02-01). Mutually exclusive with --period.
  --milestone: Filter report to specific milestone version (e.g. v2.2)
  --compare: Compare two milestones side-by-side, comma-separated (e.g. v1.0,v2.0)
allowed-tools:
  - Read
  - Bash
---

## <intent>
  Generate a structured progress report from project data, tailored to the specified
  audience mode and output format. The report aggregates milestone progress, phase
  status, health metrics, todo backlog, and attention items into a cohesive summary.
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
  1. Validate flags: --audience must be developer|lead|stakeholder, --period and --since are mutually exclusive, --compare must have exactly two comma-separated versions.
  2. Check `.specnode/state.db` exists. If not: "No SpecNode project found. Run `sn init` first." — exit.
  3. Initialize StateManager.
  4. Collect report data via ReportDataCollector.collect() with all flag values passed through.
  5. If --json: render via ReportRenderer.renderJson(data) and output to stdout. Exit.
  6. Generate audience-specific content via ReportGenerator.generate(data, options).
  7. If --output markdown: render via ReportRenderer.renderMarkdown(content), write to .planning/REPORT.md.
  8. Else: render via ReportRenderer.renderTerminal(content), output to stdout.
  9. Display any warnings from data collection.
  10. Close StateManager.
</logic>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Report output is non-empty for all audience modes",
    "JSON output parses cleanly with version: 1",
    "Markdown output writes to .planning/REPORT.md",
    "--period and --since are mutually exclusive",
    "StateManager is always closed (try/finally)"
  ]
</gate>
