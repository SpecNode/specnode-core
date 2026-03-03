---
name: sn:todo-remove
cli: sn todo remove
version: 2.0.0
description: Remove a todo from the backlog
scope: PROJECT
argument-hint: "<feature-number or slug> [--force]"
argument-instructions: |
  First argument is the feature number or slug of the todo to remove.
  --force skips confirmation prompt.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Remove a todo that is no longer relevant — stale ideas, duplicates, or items
  that were captured in error. Deletes the file from `.planning/todos/pending/`.
  Keeps the backlog clean without the friction of a full assessment cycle.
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
    { flag: "--force", description: "Skip confirmation prompt" }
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
     - Detect `--force` flag.
     - If no identifier: "Usage: `/sn:todo-remove <feature-number or slug>`" — exit.

  2. Find the todo file in `.planning/todos/pending/`:
     - If identifier is a number: match files starting with `{number}-`.
     - If identifier is a string: match files containing the slug.
     ```bash
     ls .planning/todos/pending/*{identifier}* 2>/dev/null
     ```
     If no match: "No pending todo matching '{identifier}'." — exit.
     If multiple matches: list them and ask user to be more specific.

  3. Read the matched todo file and extract `title` from frontmatter.

  4. Unless `--force`, confirm with user via AskUserQuestion:
     - header: "Confirm"
     - question: "Remove '{title}' permanently? This cannot be undone."
     - options: "Confirm" / "Cancel"
     - If Cancel: exit.

  5. Delete the todo file:
     ```bash
     rm .planning/todos/pending/{filename}
     git add -A .planning/todos/pending/
     git commit -m "todo: remove #{feature or slug} — {short title}"
     ```

  6. Display confirmation:
     ```
     Todo removed: {title}

     → Run `/sn:todo-check` to review remaining todos.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Todo file deleted from .planning/todos/pending/"
  ARTIFACTS: [
    ".planning/todos/pending/{filename} (deleted)"
  ]
  NEXT_PHASE_EXPECTATION: "Backlog is cleaner. sn:todo-check shows remaining items."
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "Todo file no longer exists in .planning/todos/pending/",
    "Other todo files remain intact",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
