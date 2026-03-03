---
name: sn:todo-edit
cli: sn todo edit
version: 2.0.0
description: Modify a todo's description, priority, or phase association
scope: PROJECT
argument-hint: "<feature-number or slug> [--priority high|medium|low|critical] [--area <area>] [--tier public|pro|private] [--title \"new title\"]"
argument-instructions: |
  First argument is the feature number or slug of the todo to edit.
  At least one flag must be provided to specify what to change.
  --title replaces the todo title.
  --priority changes urgency level.
  --area changes functional area.
  --tier changes product tier.
allowed-tools:
  - Read
  - Write
  - Bash
---

## <intent>
  Update a todo's frontmatter fields without removing and re-adding it.
  Preserves the creation date and file identity while allowing corrections
  to title, priority, area, or tier.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: CHEAPEST
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--priority", description: "New priority: critical, high, medium, or low" },
    { flag: "--area", description: "New functional area" },
    { flag: "--tier", description: "New product tier: public, pro, or private" },
    { flag: "--title", description: "New title text (quoted)" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS:
     - Extract identifier (feature number or slug).
     - Extract `--priority` value (if provided).
     - Extract `--area` value (if provided).
     - Extract `--tier` value (if provided).
     - Extract `--title` value (if provided).
     - If no identifier: "Usage: `/sn:todo-edit <feature-number or slug> --field value`" — exit.
     - If no flags provided: "Nothing to change. Provide at least one of: --priority, --area, --tier, --title" — exit.

  2. Validate flag values:
     - `--priority` must be one of: critical, high, medium, low.
     - `--tier` must be one of: public, pro, private.
     - `--area` must be a valid area enum.
     - If invalid: show error and exit.

  3. Find the todo file in `.planning/todos/pending/`:
     - If identifier is a number: match files starting with `{number}-`.
     - If identifier is a string: match files containing the slug.
     If no match: "No pending todo matching '{identifier}'." — exit.
     If multiple matches: list them and ask user to be more specific.

  4. Read the todo file. Parse YAML frontmatter.

  5. Apply changes to frontmatter fields:
     - If `--title`: update `title` field.
     - If `--priority`: update `priority` field.
     - If `--area`: update `area` field.
     - If `--tier`: update `tier` field.

  6. Write the updated file back (preserve body sections unchanged).

  7. Commit:
     ```bash
     git add .planning/todos/pending/{filename}
     git commit -m "todo: edit #{feature or slug} — update {changed_fields}"
     ```

  8. Display confirmation:
     ```
     Todo updated: #{feature or slug}
     {show field: before → after for each changed field}

     → Run `/sn:todo-check` to review all pending todos.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Todo file updated in .planning/todos/pending/ with new field values"
  ARTIFACTS: [
    ".planning/todos/pending/{filename} (modified)"
  ]
  NEXT_PHASE_EXPECTATION: "Todo reflects updated metadata. sn:todo-check shows current state."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "Todo file frontmatter reflects the requested changes",
    "Body sections (Problem, Solution, etc.) are preserved unchanged",
    "Created date is preserved",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
