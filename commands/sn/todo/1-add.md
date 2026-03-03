---
name: sn:todo-add
cli: sn todo add
version: 2.0.0
description: Capture idea or task as structured todo
scope: PROJECT
argument-hint: "<description> [--priority high|medium|low|critical] [--area <area>] [--tier public|pro|private] [--feature <N>]"
argument-instructions: |
  Everything before flags is the todo description.
  --priority sets urgency (default: medium).
  --area sets functional area (default: inferred or general).
  --tier sets product tier (default: pro).
  --feature links to a feature number from FEATURE-GUIDELINES.md.
allowed-tools:
  - Read
  - Write
  - Bash
---

## <intent>
  Capture a thought, task, or idea before it's lost — without interrupting the
  current flow. Creates a structured todo file in `.planning/todos/pending/`
  following the todo template v1.2.0 format with YAML frontmatter.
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
  TEMPLATES: ["specnode/templates/todo.md"]
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--priority", description: "Todo priority: critical, high, medium, or low (default: medium)" },
    { flag: "--area", description: "Functional area: v2, v3, general, api, ui, auth, database, testing, docs, tooling, planning" },
    { flag: "--tier", description: "Product tier: public, pro, or private (default: pro)" },
    { flag: "--feature", description: "Feature number from FEATURE-GUIDELINES.md" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS:
     - Extract description (everything before flags).
     - Extract `--priority` value (default: medium).
     - Extract `--area` value (default: general).
     - Extract `--tier` value (default: pro).
     - Extract `--feature` value (default: none).
     - If no description: "Usage: `/sn:todo-add <description>`" — exit.

  2. Ensure pending directory exists:
     ```bash
     mkdir -p .planning/todos/pending .planning/todos/done
     ```

  3. Generate slug from description:
     - Lowercase, replace spaces with hyphens, strip special characters.
     - Truncate to 60 characters max.

  4. Generate filename:
     - If `--feature` provided: `{feature}-{YYYY-MM-DD}-{slug}.md`
     - If no feature: `{YYYY-MM-DD}-{slug}.md`
     - Check for duplicates in pending/. If duplicate slug exists, warn and exit.

  5. Create todo file at `.planning/todos/pending/{filename}` following
     template v1.2.0:
     ```markdown
     ---
     created: {ISO-8601 timestamp}
     title: "{description — 3-10 words, action verb preferred}"
     area: {area}
     tier: {tier}
     priority: {priority}
     {if feature: "feature: {feature}"}
     {if feature: "slug: {slug}"}
     files: []
     ---

     ## Problem

     {description expanded — minimum 2 sentences. Distill the core issue
      from the provided description and current conversation context.}

     ## Solution

     TBD — needs research
     ```

  6. Commit:
     ```bash
     git add .planning/todos/pending/{filename}
     git commit -m "todo: add #{feature or slug} — {short title}"
     ```

  7. Display confirmation:
     ```
     Todo added: {title}
     File: .planning/todos/pending/{filename}
     Priority: {priority} | Area: {area} | Tier: {tier}

     → Run `/sn:todo-check` to review all pending todos.
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "New todo file created in .planning/todos/pending/"
  ARTIFACTS: [
    ".planning/todos/pending/{filename} (created)"
  ]
  NEXT_PHASE_EXPECTATION: "sn:todo-check or sn:todo-assess can process the todo"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "New .md file exists in .planning/todos/pending/",
    "File has valid YAML frontmatter with all required fields",
    "Problem section has minimum 2 sentences",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
