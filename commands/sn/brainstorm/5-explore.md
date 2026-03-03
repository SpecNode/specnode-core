---
name: sn:brainstorm-explore
cli: sn brainstorm explore
version: 1.0.0
description: "Interactively explore and expand ideas with hierarchical note creation and decimal numbering"
scope: PROJECT
argument-hint: "<name> [parent-note-number]"
argument-instructions: |
  First argument is the session name.
  Optional second argument is the parent note number to expand (e.g., "02").
  If no parent specified, creates a new top-level note.
  Example: /sn:brainstorm-explore feature-idea
  Example: /sn:brainstorm-explore feature-idea 02
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Interactively explore ideas by creating hierarchical notes. When called
  without a parent, creates new top-level notes. When called with a parent
  note number, expands that note by creating child notes with decimal numbering.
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
  1. Parse $ARGUMENTS for session name and optional parent note number.
     If no session name: "Usage: `/sn:brainstorm-explore <name> [parent-note-number]`" -- exit.

  2. Verify session exists at `.specnode/brainstorms/{name}/`. If missing: "Session '{name}' not found." -- exit.

  3. Read SESSION.yaml. If status is "closed": "Session '{name}' is closed. Run `/sn:brainstorm-resume {name}` first." -- exit.

  4. If parent note number provided:
     a. Verify parent note file exists in notes/ directory by globbing `{parent}-*.md`.
        If not found: "Note {parent} not found. Use `/sn:brainstorm-tree {name} --notes` to see existing notes." -- exit.
     b. Check depth: count dots in parent number. If dots >= 3 (meaning parent is at level 4): "Maximum depth (4 levels) reached for note {parent}. Consider creating a new top-level note instead." -- exit.
     c. Read parent note file to get its `spawns` array from frontmatter.
     d. Read the parent note's `spawns` array. For each entry in the array, extract the child suffix number (the integer after the last dot — e.g., for '02.3' the suffix is 3). Find the maximum suffix integer across all entries (including killed/deleted children that still appear in the spawns array). The next child number is parent.{max_suffix + 1}. If the spawns array is empty, the next child is parent.1. Example: if spawns = ['02.1', '02.3'] (note 02.2 was killed and removed from filesystem but 02.2 never existed in spawns), next child is 02.4.
     e. Read the parent note content. Identify 2-4 distinct angles to explore (e.g., risks, implementation details, alternatives, edge cases). For each angle, create a child note file with 2-5 sentences capturing that sub-idea. In YOLO mode, generate all children autonomously from the parent note content without user interaction. In interactive mode, present the identified angles to the user and let them select which to expand.
     f. For each sub-idea identified (typically 2-4), create a child note file at `notes/{child-number}-{slug}.md` with frontmatter:
        ```yaml
        ---
        type: "{idea|observation|question|concern|opportunity}"
        status: "raw"
        spawned_from: "{parent-number}"
        spawns: []
        tags: []
        connections: []
        links_to: []
        ---
        ```
        Followed by the note content (2-5 sentences capturing the idea).
     g. Update parent note file: add child numbers to `spawns` array, set parent status to "expanded".

  5. If no parent note number provided (top-level note):
     a. List existing top-level notes in notes/ matching `[0-9][0-9]-*.md` and `[0-9][0-9][0-9]-*.md`. Parse the numeric prefix of each filename. Find the maximum number. Next number is max+1. If max >= 99, zero-pad to 3 digits (e.g., 100, 101). If max < 99, zero-pad to 2 digits (e.g., 01, 02). If no notes exist, start at 01.
     b. Read PROBLEM.md. Extract the problem statement, success criteria, constraints, and stakeholders. Generate 2-5 top-level notes, each covering a different facet of the problem (one per constraint, stakeholder concern, or opportunity identified in PROBLEM.md). In YOLO mode, generate all notes autonomously from PROBLEM.md content. In interactive mode, present the identified facets and let the user select which to capture.
     c. For each idea identified (typically 2-5 top-level notes), create a note file at `notes/{NN}-{slug}.md` with frontmatter:
        ```yaml
        ---
        type: "{idea|observation|question|concern|opportunity}"
        status: "raw"
        spawned_from: null
        spawns: []
        tags: []
        connections: []
        links_to: []
        ---
        ```
        Followed by the note content.

  6. Update SESSION.yaml: increment note_count by number of notes created, update last_activity, append "brainstorm-explore" to tools_used (if not already present). If phase is "frame", advance to "explore".

  7. Update PROGRESS.md with new note counts and activity entry.

  8. Display summary: number of notes created, their numbers and titles, suggested next steps (explore deeper, add connections, run tree view).
</logic>

## <contract_out>
  PRODUCED_STATE: "Notes created in .specnode/brainstorms/{name}/notes/"
  ARTIFACTS: ["notes/{number}-{slug}.md (one or more)"]
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "All created note files have valid YAML frontmatter",
    "Decimal numbering is correct (parent.child format)",
    "Parent note spawns array updated with child numbers",
    "No numbering collisions (no duplicate note numbers)",
    "Maximum depth not exceeded (4 levels)",
    "SESSION.yaml note_count incremented correctly"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.20"
  COST_MODEL: "BEST_REASONING"
</budget>
