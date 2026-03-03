---
name: sn:status
description: "Phase lifecycle status dashboard — shows mode for all phases with next-step guidance"
---

# /sn:status

Show the lifecycle status for all phases in the current project.

## Usage

```
/sn:status
/sn:status --json
/sn:status --skipped
/sn:status --backfill
/sn:status --set-mode "<phase> <mode> <reason>"
```

## What It Does

- **Default:** Displays a table with every phase's current lifecycle mode (SCOPED through RETROSPECTED), a progress bar, and the next required action.
- **--json:** Outputs machine-readable JSON with `version: 1` for pipeline integration.
- **--skipped:** Shows all force-bypass records from the `skipped_modes` audit table.
- **--backfill:** Scans existing phase artifacts (CONTEXT.md, RESEARCH.md, PLAN.md, SUMMARY.md, VERIFICATION.md, LESSONS.md) and populates lifecycle state for all phases retroactively. Idempotent.
- **--set-mode:** Manually correct a phase's lifecycle mode. Format: `"<phase> <mode> <reason>"`.

## When to Use

- Before planning: check what mode a phase is at.
- After bulk operations: verify all phases advanced correctly.
- During YOLO pipeline: use `--json` to read lifecycle state programmatically.
- After migration: use `--backfill` to populate lifecycle data for existing phases.

## CLI Equivalent

```bash
sn status
sn status --json
sn status --skipped
sn status --backfill
```
