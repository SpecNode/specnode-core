---
name: sn:milestone-yolo
description: Execute all unshipped phases in dependency order with parallel waves and human checkpoints
---

Run the milestone YOLO orchestrator. This command reads ROADMAP.md, filters shipped phases,
computes parallel wave groups, and launches Phase YOLO agents per wave.

## Usage
`/sn:milestone-yolo [--dry-run] [--auto-approve] [--model <model>] [--from-wave=<N>]`

## Flags
- `--dry-run` — Display wave plan and model dispatch without executing
- `--auto-approve` — Skip human checkpoints between waves (fully autonomous)
- `--model <model>` — Force all phases to use a specific model
- `--from-wave=<N>` — Resume from wave N

## What It Does
1. Reads ROADMAP.md and identifies unshipped phases
2. Computes dependency graph and parallel wave groups
3. For each wave: spawns parallel Phase YOLO agents (discuss -> transition)
4. Human checkpoint between waves (unless --auto-approve)
5. Halts on first phase failure with resume instructions

## Command Spec
Read and execute: `commands/sn/milestone/6-yolo.md`
