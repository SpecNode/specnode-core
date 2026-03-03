---
name: sn:brainstorm-visualize
cli: sn brainstorm visualize
version: 1.0.0
description: "Generate Mermaid diagrams visualizing the brainstorm workspace (mindmap, architecture, dependency-graph, timeline)"
scope: PROJECT
argument-hint: "<name> [--mindmap|--architecture|--dependency-graph|--timeline|--all]"
argument-instructions: |
  First argument is the session name.
  Optional flag selects the diagram type:
    --mindmap: hierarchical mind map from note structure
    --architecture: architectural diagram of proposed system/approach
    --dependency-graph: dependency connections between ideas
    --timeline: chronological timeline of decisions and milestones
    --all: generate all 4 diagram types
  If no flag, present interactive selection.
  Example: /sn:brainstorm-visualize feature-idea --mindmap
  Example: /sn:brainstorm-visualize feature-idea --all
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Generate Mermaid diagrams that provide at-a-glance visual understanding of
  the brainstorm workspace. Each diagram type reflects a different dimension of
  the brainstorm content.
</intent>

## <capability>
  ROLE: IDEATION_FACILITATOR
  SUITABILITY: BEST_REASONING
</capability>

## <execution_context>
  REFERENCES: ["@specnode/references/brainstorm-workspace-spec.md"]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
</context>

## <logic>
  1. Parse $ARGUMENTS for session name and optional diagram type flag.
     If no session name: "Usage: `/sn:brainstorm-visualize <name> [--mindmap|--architecture|--dependency-graph|--timeline|--all]`" -- exit.

  2. Verify session exists. If missing: "Session '{name}' not found." -- exit.
  3. Read SESSION.yaml. If status is "closed": prompt to resume first -- exit.

  4. If no flag provided, present interactive selection:
     ```
     Select diagram type:
     1. Mind Map (--mindmap) -- Hierarchical view of note structure with status
     2. Architecture (--architecture) -- System/approach architecture from decided ideas
     3. Dependency Graph (--dependency-graph) -- Connections between ideas
     4. Timeline (--timeline) -- Chronological flow of decisions and milestones
     5. All (--all) -- Generate all 4 diagrams
     ```
     If running autonomously (YOLO mode) with no diagram type flag, default to --all with the following guards: If fewer than 3 notes exist, skip mindmap and dependency-graph (insufficient data for meaningful visualization). If no decisions exist, skip timeline (nothing to plot chronologically). If no notes have connections, skip dependency-graph (no relationships to visualize). Generate only the diagram types that have sufficient data. If no diagram type can be generated, display: 'Insufficient data for visualization. Add more notes, connections, or decisions first.' and exit.

  5. Read all notes, decisions, and connections from the workspace.

  6. Generate the selected diagram(s):

     **--mindmap:** Write `visuals/mindmap.md`:
     Read all notes and build a hierarchical mind map. Use adaptive depth: show all levels if fewer than 30 notes, summarize at level 2 for larger brainstorms.
     ```markdown
     # Mind Map: {session-name}
     > Generated: {timestamp}
     > Notes: {count}

     ```mermaid
     mindmap
       root(({session-name}))
         01: {title}
           02: {title}
             02.1: {title}
             02.2: {title}
         03: {title}
           03.1: {title}
     ```

     Status legend: Each node includes a status suffix in parentheses for decided/killed notes.
     ```

     **--architecture:** Write `visuals/architecture.md`:
     Build an architecture diagram from decided ideas and their relationships. Use `graph TD` with subgraph grouping.
     ```markdown
     # Architecture: {session-name}
     > Generated: {timestamp}

     ```mermaid
     graph TD
       subgraph Core
         A[Component A] --> B[Component B]
       end
       subgraph External
         C[Service C] -.-> A
       end
     ```
     ```
     Only include notes with status "decided" or "expanded". Group by tags if available.

     **--dependency-graph:** Write `visuals/dependency-graph.md`:
     Build from note connections (enables, blocks, conflicts-with, related-to).
     ```markdown
     # Dependency Graph: {session-name}
     > Generated: {timestamp}
     > Connections: {count}

     ```mermaid
     graph TD
       N01[01: title] -->|enables| N02[02: title]
       N03[03: title] -.->|blocks| N01
       N02 ---|related-to| N04[04: title]
       N05[05: title] -->|conflicts-with| N03
     ```

     Legend:
     - Solid arrow: enables
     - Dashed arrow: blocks
     - Plain line: related-to
     - Double arrow: conflicts-with
     ```
     Use Mermaid link styles: `-->` for enables, `-.->` for blocks, `---` for related-to, `<-->` for conflicts-with.

     **--timeline:** Write `visuals/timeline.md`:
     Build chronological timeline from decision dates and note creation order.
     ```markdown
     # Timeline: {session-name}
     > Generated: {timestamp}

     ```mermaid
     timeline
       title {session-name} Timeline
       section Problem Framing
         PROBLEM.md created : {date}
       section Exploration
         Note 01: {title} : {date}
         Note 02: {title} : {date}
       section Decisions
         Decision 001: {title} : {date}
     ```
     ```

  7. Check staleness: if any visual already exists, compare the existing file's "Generated" timestamp with the latest note/decision modification time. If the visual is older, display a warning: "Visual {type} regenerated -- underlying data has changed since last generation."

  8. Update SESSION.yaml: update last_activity, append "brainstorm-visualize" to tools_used.

  9. Update PROGRESS.md with visual count and activity entry.

  10. Display summary: diagram type(s) generated, file path(s), note count and connection count used.
</logic>

## <contract_out>
  PRODUCED_STATE: "Mermaid diagrams generated in .specnode/brainstorms/{name}/visuals/"
  ARTIFACTS: ["visuals/{type}.md (one or more)"]
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Visual file(s) exist with valid Mermaid syntax",
    "Mind map reflects actual note hierarchy",
    "Dependency graph reflects actual note connections",
    "Mermaid code blocks use correct syntax (mindmap, graph TD, timeline)",
    "Staleness detection works (regeneration warning when data changed)",
    "Adaptive depth applied for mindmap (threshold: 30 notes)",
    "YOLO mode data sufficiency guards applied per diagram type"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.20"
  COST_MODEL: "BEST_REASONING"
</budget>
