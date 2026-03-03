---
name: sn:pulse
description: Project health dashboard — composite score, 12 metrics, sparkline trends
---

# sn:pulse

Display a deterministic project health dashboard.

## Usage

```
/sn:pulse [--trend] [--json] [--no-save] [--history <N>]
```

## Arguments

No required arguments.

## Flags

| Flag | Description |
|------|-------------|
| `--trend` | Show sparkline trends from historical data |
| `--json` | Output machine-readable JSON to stdout |
| `--no-save` | Do not persist health snapshot |
| `--history <N>` | Display last N historical snapshots |

## What It Does

1. Collects 12 project health metrics from StateManager, file system, and ROADMAP.md
2. Normalizes each metric to 0-10, applies hardcoded weights
3. Computes composite score (0-100) with rating band (Excellent/Healthy/Attention/Unhealthy)
4. Persists snapshot to health_snapshots table (unless --no-save)
5. Renders terminal table or JSON output

## Examples

```bash
sn pulse                  # Default: compute and display health
sn pulse --trend          # Include sparkline trends
sn pulse --json           # Machine-readable output
sn pulse --no-save        # Skip persistence
sn pulse --history 5      # Show last 5 snapshots
```
