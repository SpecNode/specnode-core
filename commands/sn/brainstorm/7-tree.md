---
name: sn:brainstorm-tree
cli: sn brainstorm tree
version: 1.0.0
description: "Render the brainstorm workspace as a filtered tree view with status indicators and cross-session links"
scope: PROJECT
argument-hint: "<name> [--full|--notes|--processes|--decisions]"
argument-instructions: |
  First argument is the session name.
  Optional flags control the view:
    --full (default): show entire workspace tree
    --notes: show only note hierarchy with status and connections
    --processes: show only processes with numbered steps
    --decisions: show only decisions with linked notes
  Example: /sn:brainstorm-tree feature-idea --notes
allowed-tools:
  - Read
  - Bash
  - Glob
  - Grep
---

## <intent>
  Render the brainstorm workspace as a visual tree using Unicode box-drawing
  characters, with status indicators for each item and support for filtered views.
</intent>

## <capability>
  ROLE: IDEATION_FACILITATOR
  SUITABILITY: BALANCED
</capability>

## <execution_context>
  REFERENCES: ["@specnode/references/brainstorm-workspace-spec.md"]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
</context>

## <logic>
  1. Parse $ARGUMENTS for session name and optional filter flag. Default to --full if no flag.
     If no session name: "Usage: `/sn:brainstorm-tree <name> [--full|--notes|--processes|--decisions]`" -- exit.

  2. Verify session exists. If missing: "Session '{name}' not found." -- exit.

  3. Read SESSION.yaml for session metadata.

  4. Scan the workspace directory structure. For each file, read its frontmatter to extract status. For workspaces with more than 100 notes, read frontmatter in batches of 50 to avoid excessive memory usage. Cache the parsed frontmatter data in memory during the tree render operation (no persistent cache — fresh read each invocation).

  5. Build and render the tree based on the selected filter:

     **--full mode (default):** Show complete workspace:
     ```
     brainstorm: {name} [{status}] (phase: {phase})
     ├── PROBLEM.md
     ├── notes/
     │   ├── {status-icon} 01-{slug}.md
     │   ├── {status-icon} 02-{slug}.md
     │   │   ├── {status-icon} 02.1-{slug}.md
     │   │   └── {status-icon} 02.2-{slug}.md
     │   └── {status-icon} 03-{slug}.md
     ├── research/
     │   └── {file}.md
     ├── analysis/
     │   └── swot.md
     ├── decisions/
     │   └── 001-{slug}.md
     ├── processes/
     │   └── {process}.md
     └── visuals/
         └── mindmap.md
     ```

     **--notes mode:** Show only note hierarchy with status indicators, connection markers, and cross-session links:
     ```
     notes: {name} ({note_count} notes)
     ├── {status-icon} 01-{slug}.md [{type}]
     ├── {status-icon} 02-{slug}.md [{type}]
     │   ├── {status-icon} 02.1-{slug}.md [{type}]
     │   │   -> Links to: competitor-analysis/03 (related approach)
     │   └── {status-icon} 02.2-{slug}.md [{type}]
     └── {status-icon} 03-{slug}.md [{type}]
         ~~ conflicts-with: 02
     ```
     Status icons per brainstorm-workspace-spec.md: raw=○, expanded=◆, researched=●, decided=✓, killed=✗.
     Cross-session links displayed with `->` arrow prefix.
     Connections displayed with `~~` prefix and connection type.
     Broken links (to non-existent sessions) displayed with `[BROKEN]` marker.

     **--processes mode:** Show only processes with step counts.

     **--decisions mode:** Show only decisions with linked note references.

  6. Display summary line at the bottom:
     ```
     Summary: {N} notes, {N} research, {N} analysis, {N} decisions, {N} processes | {N} open questions
     ```
     Open questions = count of notes with type "question" and status not "decided" or "killed".

  7. Update SESSION.yaml: update last_activity, append "brainstorm-tree" to tools_used if not present.

  8. Update PROGRESS.md with activity entry.
</logic>

## <contract_out>
  PRODUCED_STATE: "Tree view rendered for session '{name}'"
  ARTIFACTS: []
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Tree renders with Unicode box-drawing characters",
    "Status indicators match brainstorm-workspace-spec.md definitions",
    "Hierarchical nesting reflects actual parent-child relationships",
    "Cross-session links shown with arrow prefix",
    "Filter modes restrict output to the specified category",
    "Summary line counts are accurate"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.10"
  COST_MODEL: "BALANCED"
</budget>
