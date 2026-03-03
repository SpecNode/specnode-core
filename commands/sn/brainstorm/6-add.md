---
name: sn:brainstorm-add
cli: sn brainstorm add
version: 1.0.0
description: "Quick-capture a note without interactive exploration"
scope: PROJECT
argument-hint: "<name> <note-content>"
argument-instructions: |
  First argument is the session name.
  Remaining text is the note content to capture.
  Example: /sn:brainstorm-add feature-idea Consider using WebSockets for real-time updates
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Rapidly capture a single note without interactive exploration. Optimized for
  speed -- no probing questions, no child creation, just capture the idea and move on.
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
  1. Parse $ARGUMENTS: first token is session name, remaining text is note content.
     If no session name: "Usage: `/sn:brainstorm-add <name> <note-content>`" -- exit.
     If no content after session name: "Usage: `/sn:brainstorm-add <name> <note-content>` -- provide the note text after the session name." -- exit.

  2. Verify session exists at `.specnode/brainstorms/{name}/`. If missing: "Session '{name}' not found." -- exit.

  3. Read SESSION.yaml. If status is "closed": "Session '{name}' is closed. Run `/sn:brainstorm-resume {name}` first." -- exit.

  4. Determine next top-level note number by listing existing notes in notes/ matching `[0-9][0-9]-*.md` and `[0-9][0-9][0-9]-*.md`. Parse the numeric prefix of each filename. Find the maximum number. Next number is max+1. If max >= 99, zero-pad to 3 digits. If max < 99, zero-pad to 2 digits. If no notes exist, start at 01.

  5. Generate slug from first few words of the note content (kebab-case, max 40 chars).

  6. Create note file at `notes/{NN}-{slug}.md`:
     ```yaml
     ---
     type: "idea"
     status: "raw"
     spawned_from: null
     spawns: []
     tags: []
     connections: []
     links_to: []
     ---
     ```
     Followed by the note content as provided.

  7. Update SESSION.yaml: increment note_count by 1, update last_activity, append "brainstorm-add" to tools_used if not present. If phase is "frame", advance to "explore".

  8. Update PROGRESS.md with new count and activity entry.

  9. Display confirmation: "Note {NN} captured: {first 50 chars}..."
</logic>

## <contract_out>
  PRODUCED_STATE: "Quick note captured in .specnode/brainstorms/{name}/notes/"
  ARTIFACTS: ["notes/{NN}-{slug}.md"]
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Note file exists with valid frontmatter",
    "Note number does not collide with existing notes",
    "SESSION.yaml note_count incremented",
    "Content preserved exactly as provided"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.05"
  COST_MODEL: "BALANCED"
</budget>
