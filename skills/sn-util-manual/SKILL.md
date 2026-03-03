---
name: sn:util-manual
description: Generate and check code-coupled documentation with Mermaid diagrams
argument-hint: "generate [--output <path>] [--fresh] [--preview] [--no-llm] | check | hook"
allowed-tools: Read, Write, Bash, Glob, Grep, Task
---

Load and execute the SpecNode command specification at `commands/sn/util/4-manual.md`.

Read the full command spec, then follow all instructions exactly:
- Respect all `<context>`, `<inheritance>`, and `<execution_context>` sections
- Execute the `<logic>` section step by step
- Validate against the `<gate>` criteria before completing
- Stay within the `<budget>` cost model

Arguments: $ARGUMENTS
