---
name: sn:process-map
description: Guided process mapping with best practice suggestions
---

# sn:process-map

Map business or technical processes through guided discovery or automated codebase extraction.

## Usage

```
/sn:process-map <name> [--yolo] [--codebase <path>] [--description <desc>]
```

## Modes

- **Interactive (default)**: Walk through 4 discovery rounds (entry points, data flows, actors, failure modes) with best practice suggestions after each round.
- **YOLO (`--yolo`)**: Auto-extract processes from codebase via AST analysis. Detects framework, extracts routes/events/cron/middleware, builds ProcessMap, and runs best practice analysis.

## Flags

| Flag | Description | Default |
|------|-------------|---------|
| `--yolo` | Auto-extract from codebase | false |
| `--codebase <path>` | Path to codebase for context | cwd |
| `--description <desc>` | Process description | prompted |

## Output

- ProcessMap YAML: `.specnode/process-maps/{name}.yaml`
- Terminal summary with node/actor/trigger counts
- Best practice suggestions count

## Instructions

Run `sn process map <name>` to start. The command delegates to `src/cli/commands/process.ts` registerMap().
