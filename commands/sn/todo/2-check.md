---
name: sn:todo-check
cli: sn todo check
version: 2.1.0
description: List pending todos and select one to work on
scope: PROJECT
argument-hint: "[area|tier filter]"
argument-instructions: |
  Optional filter by area (v2, v3, api, tooling, etc.) or tier (public, pro, private).
  No arguments shows all pending todos.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Show the user all pending todos from the structured directory, let them pick
  one to work on, and route to the appropriate action. Reads individual todo
  files with YAML frontmatter — not a flat table. Prevents todos from being
  forgotten and gives a single place to review captured ideas.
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
  FLAGS: []
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Check if pending todos directory exists and has files:
     ```bash
     ls .planning/todos/pending/*.md 2>/dev/null | wc -l
     ```
     If count is 0: "No pending todos. Use `/sn:todo-add` to capture ideas." — exit.

  2. Read all `.planning/todos/pending/*.md` files and parse YAML frontmatter
     from each. Extract these fields per todo:
     - `title` (string)
     - `priority` (critical | high | medium | low)
     - `area` (v2 | v3 | general | api | tooling | etc.)
     - `tier` (public | pro | private)
     - `feature` (number — may be absent)
     - `slug` (string — may be absent)
     - `created` (ISO-8601 timestamp)
     - `depends_on` (list — may be absent)
     - `files` (list — may be absent)
     - `filename` (the basename of the .md file)

  3. **Derive status** for each todo by cross-referencing against ROADMAP.md:
     - Read `.planning/ROADMAP.md`.
     - For each todo's `feature` number, search the roadmap for a matching
       phase entry (look for `#<feature>` or the todo's `slug` in phase lines).
     - Extract the **milestone** (v2.1, v2.2, v3.0) and **phase number** (P19, P26, etc.).
     - Determine status from the roadmap phase state:
       - Phase marked `[x]` or "Complete" → **Shipped {milestone} P{N}**
       - Phase marked `[ ]` and "Not started" → **Planned {milestone} P{N}**
       - Phase marked as in-progress → **Active {milestone} P{N}**
     - Also check `.planning/todos/done/` for a matching feature number:
       - If found → **Done {milestone} P{N}**
     - If no roadmap match and no done/ match → **Backlog**
     - Todos with status "Shipped" still in `pending/` should be flagged
       with a warning: "(should be in done/)"

  4. Apply optional filter from $ARGUMENTS:
     - If argument matches an area value (v2, v3, api, tooling, etc.): filter to that area.
     - If argument matches a tier value (public, pro, private): filter to that tier.
     - If argument is "backlog": filter to todos with Backlog status only.
     - If argument is "planned": filter to todos with Planned status only.
     - If argument is "shipped": filter to todos with Shipped status only.
     - If no argument: show all.
     - If filter yields 0 results: "No todos matching '{filter}'. Showing all." — show all.

  5. Sort todos by priority: critical → high → medium → low.
     Within each priority, sort by created date (oldest first — surface stale items).

  6. Display pending todos grouped by priority. Include a **Status** column
     showing the derived lifecycle status:
     ```
     ## Pending Todos ({count})
     {if filtered: "Filtered by: {filter}"}

     **Summary:** {shipped_count} shipped, {planned_count} planned, {backlog_count} backlog

     ### Critical
     | # | Title | Tier | Status | Age |
     |---|-------|------|--------|-----|
     | {feature} | {title} | {tier} | {status} | {age} |

     ### High Priority
     | # | Title | Tier | Status | Age |
     |---|-------|------|--------|-----|

     ### Medium Priority
     | # | Title | Tier | Status | Age |
     |---|-------|------|--------|-----|

     ### Low Priority
     | # | Title | Tier | Status | Age |
     |---|-------|------|--------|-----|
     ```

     **Status values:**
     - `Shipped v2.1 P16` — phase shipped, todo should be in done/
     - `Planned v2.2 P22` — todo mapped to a roadmap phase, not yet started
     - `Active v2.2 P19` — todo's phase is currently in progress
     - `Backlog` — no roadmap phase assigned

     Omit empty priority sections. Calculate relative age from `created` timestamp
     (e.g., "2d ago", "5h ago", "3w ago"). Flag todos older than 30 days with
     "(stale)" suffix.

     If any todos have "Shipped" status, show a warning at the bottom:
     ```
     ⚠ {N} todos have shipped phases but are still in pending/.
     Run `/sn:todo-check shipped` to review and move them to done/.
     ```

  7. Ask user via AskUserQuestion:
     - header: "Action"
     - question: "What would you like to do?"
     - options:
       a. "View a todo" — proceed to step 8
       b. "Work on a todo" — proceed to step 9
       c. "Delete a todo" — proceed to step 10
       d. "Done viewing" — exit

  8. If "View a todo":
     - Ask: "Which todo? (enter feature number or title keyword)"
     - Match against `feature` field or substring match on `title`.
     - Read the full todo file and display using a rich, readable layout:

       ```
       # #{feature}: {title}

       > **Priority:** {priority} | **Status:** {status} | **Tier:** {tier}
       > **Area:** {area} | **Created:** {date} ({relative age}) | **Slug:** `{slug}`

       ---

       ### 🔴 **What's the problem?**

       {2-3 sentence summary of the problem. Distill the core issue — keep it short and punchy.}

       ### 🔴 **How should it be solved?**

       | Solution | Detail |
       |----------|--------|
       | **1. {Name}** | {1-2 sentence summary} |
       | **2. {Name}** | {1-2 sentence summary} |
       | **3. {Name}** | {1-2 sentence summary} |

       *{N} parts — `/sn:todo-research {feature}` for full detail*

       ### 🔴 **Affected files**

       `{path1}`, `{path2}`

       ---

       {if depends_on is non-empty:

       ### Depends on

       > {dep1}
       > {dep2}

       }

       {if Integration Points section exists in the todo file:

       ### Integration points

       > {render Consumes/Produces/Extends lines inside blockquote}

       }

       ---

       #### What's next?

       | Action | Command |
       |--------|---------|
       | Score against goals | `/sn:todo-assess` |
       | Research feasibility | `/sn:todo-research {feature}` |
       | Graduate to phase | `/sn:todo-plan {feature}` |
       ```

     **Formatting rules for the detail view:**
     - Use `#` (H1) for the todo title — largest, most visible element
     - Metadata goes in a compact blockquote under the title (2 lines max)
     - Three content sections each get their own `### 🔴 **{Label}**` heading:
       "What's the problem?", "How should it be solved?", "Affected files"
     - Problem: plain paragraph text (no table), 2-3 sentences max
     - Solution: 2-column table with `Solution | Detail` header, bold numbered
       labels in left, 1-2 sentence summary in right. Each sub-section gets its own row.
     - Affected files: comma-separated inline code under the heading (no table)
     - Part count and research pointer go below the solution table as italic text
     - Keep content **narrow** — approximately 30% of the width the full source
       content would take. The full unabridged content lives in the source file —
       this view is a summary. Point to `/sn:todo-research` for full detail.
     - Dependencies and Integration Points remain as blockquotes below
       the content sections (only shown if present in the source file)
     - Next actions table stays as-is below everything
     - Separate the metadata, content sections, optional sections, and
       next actions with `---` horizontal rules
     - If status is "Shipped": add a note after metadata:
       "> *This todo's phase has already shipped. Move to done/.*"

     - After display, return to step 7 (offer actions again).

  9. If "Work on a todo":
     - Ask: "Which todo? (enter feature number or title keyword)"
     - Based on the selected todo's **status**:
       - If **Shipped**: "This todo was delivered by Phase {P} ({milestone}). Move to done/? (y/n)"
         If yes: add completion stamp, move `pending/` → `done/`, commit.
       - If **Planned**: "Todo #{N} is planned as Phase {P} ({milestone}). Run `/sn:phase-plan {P}` to start planning."
       - If **Backlog** with `depends_on` unresolved: "Warning: depends on {deps} — these should be resolved first."
       - If **Backlog** standalone small task: "Run `/sn:session-quick {title}` to handle this."
       - If **Backlog** needs assessment: "Run `/sn:todo-assess` for prioritization against project goals."
       - If **Backlog** solution is "TBD": "Run `/sn:todo-research {N}` to investigate feasibility."
       - If **Backlog** ready for promotion: "Run `/sn:todo-plan {N}` to graduate to a phase."

  10. If "Delete a todo":
      - Ask: "Which todo? (enter feature number or title keyword)"
      - Show the todo title and status.
      - If status is "Planned": warn "This todo is planned as Phase {P}. Deleting it does NOT remove the roadmap phase."
      - Ask: "Remove '{title}' permanently? This cannot be undone." (Confirm / Cancel)
      - If Confirm:
        ```bash
        rm .planning/todos/pending/{filename}
        git add -A .planning/todos/pending/
        git commit -m "todo: remove #{feature} — {slug or short title}"
        ```
      - "Todo removed."
      - Return to step 7 if more todos remain.
</logic>

## <contract_out>
  PRODUCED_STATE: "User reviewed todos and optionally took action on one"
  ARTIFACTS: [
    ".planning/todos/pending/ (potentially modified — file removed)"
  ]
  NEXT_PHASE_EXPECTATION: "User follows suggested action for selected todo"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "All pending todos from .planning/todos/pending/ were displayed",
    "Todos sorted by priority (critical → high → medium → low)",
    "Status derived for every todo by cross-referencing ROADMAP.md",
    "Shipped todos flagged with warning to move to done/",
    "Stale todos (>30 days) flagged",
    "If todo was deleted or moved, file operation completed and committed"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.03"
  COST_MODEL: "CHEAPEST"
</budget>
