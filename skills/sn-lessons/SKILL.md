---
name: sn:lessons
description: Browse and filter phase lessons and estimation calibration data
---

# sn:lessons

Browse phase lessons extracted from completed phases. Lessons are structured findings
(what worked, what didn't, process improvements) stored in the `phase_lessons` SQLite table.

## Usage

```
/sn:lessons                              # List all lessons (recent first)
/sn:lessons --phase 14                   # Filter by phase number
/sn:lessons --category process           # Filter by category
/sn:lessons --severity critical          # Filter by severity
/sn:lessons --calibration                # Show estimation accuracy trends
/sn:lessons --json                       # JSON output
```

## Flags

| Flag | Description |
|------|-------------|
| `--phase <N>` | Filter to a specific phase number |
| `--category <cat>` | Filter by category: `process`, `technical`, `estimation` |
| `--severity <sev>` | Filter by severity: `critical`, `important`, `minor` |
| `--calibration` | Show estimation calibration trends instead of lessons |
| `--json` | Output as machine-readable JSON |

## Data Sources

- **phase_lessons table**: Populated by `sn phase transition <N>` which calls LessonExtractor
- **estimation_calibration table**: Populated at phase completion with predicted vs actual metrics

## Related

- `/sn:phase-transition` — Generates LESSONS.md and populates lesson database
- `/sn:phase-plan` — Injects relevant prior lessons into planning context
