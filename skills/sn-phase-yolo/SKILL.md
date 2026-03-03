---
name: sn:phase-yolo
description: Fire-and-forget phase pipeline — runs discuss through execute with Task agent isolation
argument-hint: "<phase-number> [--from=<step>] [--dry-run]"
allowed-tools: Read, Write, Bash, Glob, Grep, Task
---

Load and execute the SpecNode command specification at `commands/sn/phase/10-yolo.md`.

Read the full command spec, then follow all instructions exactly:
- Respect all `<context>`, `<inheritance>`, and `<execution_context>` sections
- Execute the `<logic>` section step by step
- Validate against the `<gate>` criteria before completing
- Stay within the `<budget>` cost model

Arguments: $ARGUMENTS
