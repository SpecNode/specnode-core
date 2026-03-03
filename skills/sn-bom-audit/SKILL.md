---
name: sn:bom-audit
description: Retroactive BOM/Manifest audit for a completed phase
argument-hint: "<phase-number>"
allowed-tools: Read, Write, Bash, Glob, Grep
---

BOM/Manifest audit for a completed phase. Argument: phase number. **Read + generate only.**

1. Locate phase in `.planning/phases/` (or archive for phases 1-5.1)
2. Read all PLAN.md and SUMMARY.md files
3. Extract `<infrastructure_bom>` from plans (deps used + targets created)
4. Extract `<delivery_manifest>` from summary (files built/modified/deleted)
5. Diff BOM vs Manifest: BOM_COMPLIANCE %, MISSING_FROM_BOM, UNPLANNED_ADDITIONS
6. Output `{N}-BOM-AUDIT.md` with BOM, Manifest, Compliance sections

Arguments: $ARGUMENTS
