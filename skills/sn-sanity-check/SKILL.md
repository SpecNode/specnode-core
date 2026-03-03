---
name: sn:sanity-check
description: Run 4-phase sanity check pipeline on a feature proposal
argument-hint: "<feature-description>"
allowed-tools: Read, Write, Bash, Glob, Grep
---

Load and execute the SpecNode command specification at `commands/sn/sanity/1-check.md`.

Read the full command spec, then follow all instructions exactly:
- Respect all `<context>`, `<inheritance>`, and `<execution_context>` sections
- Execute the `<logic>` section step by step
- Validate against the `<gate>` criteria before completing
- Stay within the `<budget>` cost model

Arguments: $ARGUMENTS