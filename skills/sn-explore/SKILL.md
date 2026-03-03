---
name: sn:explore
description: Launch the interactive project explorer (TUI, web, or JSON modes)
---

# sn:explore

Launch the interactive project explorer for navigating project structure, phase lifecycle, DAG status, health metrics, and codebase topology.

## Usage

```
/sn:explore [--web] [--no-ui] [--port <number>] [--view <name>] [--phase <number>]
```

## Modes

- **TUI (default)**: Interactive terminal UI with 5 views (Home, Phases, Phase Detail, Health, Tree). Navigate with number keys 1-5, arrow keys, Enter, Escape.
- **Web (`--web`)**: Start a local web server on localhost:3718 with Mermaid diagrams of phase lifecycle and DAG status.
- **JSON (`--no-ui`)**: Output the full ProjectSnapshot as JSON to stdout for CI/piping.

## Flags

| Flag | Description | Default |
|------|-------------|---------|
| `--web` | Start web server instead of TUI | false |
| `--no-ui` | Output JSON to stdout | false |
| `--port <number>` | Web server port | 3718 |
| `--view <name>` | Initial TUI view (home/phases/health/tree) | home |
| `--phase <number>` | Jump to phase detail view | none |

## Examples

```
/sn:explore                    # Launch TUI
/sn:explore --web              # Launch web mode
/sn:explore --no-ui            # Output JSON
/sn:explore --phase 14         # Jump to Phase 14 detail
/sn:explore --view health      # Start on Health dashboard
```
