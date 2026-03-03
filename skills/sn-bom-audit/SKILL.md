---
name: sn:bom-audit
description: Retroactive BOM/Manifest audit for a completed phase
argument-hint: "<phase-number>"
allowed-tools: Read, Write, Bash, Glob, Grep
---

Retroactive BOM/Manifest audit for a completed phase. Argument: phase number (e.g., `10`).

Execute the following for the specified phase — **READ + GENERATE ONLY, no code changes**:

1. **Locate** the phase directory in `.planning/phases/` (or `.planning/milestones/v1.0-phases/` for phases 1-5.1)
2. **Read** all PLAN.md files and SUMMARY.md for that phase
3. **Extract** from the PLAN.md files:
   - What SN components the plans reference or depend on (agents, workflows, references, commands)
   - What new files/components the plans promise to create
   - Generate an `<infrastructure_bom>` section following `specnode/templates/phase-prompt.md` format
4. **Extract** from the SUMMARY.md:
   - What files were actually created, modified, or deleted
   - What components were delivered
   - Generate a `<delivery_manifest>` section following `specnode/templates/summary.md` format
5. **Diff** BOM vs Manifest and produce a compliance report:
   - BOM_COMPLIANCE percentage
   - MISSING_FROM_BOM: items promised but not delivered
   - UNPLANNED_ADDITIONS: items delivered but not promised
6. **Output** a `{N}-BOM-AUDIT.md` file in the phase directory with all three sections (BOM, Manifest, Compliance Diff)
7. **Optionally patch** — ask the user if they want the BOM appended to PLAN.md and Manifest prepended to SUMMARY.md

Arguments: $ARGUMENTS
