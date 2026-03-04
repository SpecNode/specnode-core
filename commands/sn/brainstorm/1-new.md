---
name: sn:brainstorm-new
cli: sn brainstorm new
version: 1.0.0
description: "Create a new brainstorm workspace with session tracking, problem framing, and progress auto-tracking"
scope: PROJECT
argument-hint: "<name>"
argument-instructions: |
  First argument is the session name (kebab-case, 2-60 chars).
  Example: /sn:brainstorm-new feature-idea
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Create a new brainstorm workspace with all required directories and metadata
  files, then guide the user through initial problem framing.
</intent>

## <capability>
  ROLE: IDEATION_FACILITATOR
  SUITABILITY: BEST_REASONING
</capability>

## <execution_context>
  WORKFLOWS: ["@specnode/workflows/brainstorm-session.md"]
  REFERENCES: ["@specnode/references/brainstorm-workspace-spec.md"]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
</context>

## <logic>
  1. Parse $ARGUMENTS to extract session name.
     If empty: "Usage: `/sn:brainstorm-new <name>`" -- exit.

  2. Validate session name: must be kebab-case (lowercase letters, numbers, hyphens), 2-60 characters. Regex: `^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$`.
     If invalid: "Invalid session name. Use kebab-case (lowercase, hyphens, 2-60 chars). Example: `feature-idea`" -- exit.

  3. Check if session already exists:
     ```bash
     test -d .specnode/brainstorms/{name} && echo "exists" || echo "new"
     ```
     If exists: "Session '{name}' already exists. Use `/sn:brainstorm-resume {name}` to continue." -- exit.

  4. Create workspace directory structure:
     ```bash
     mkdir -p .specnode/brainstorms/{name}/notes
     mkdir -p .specnode/brainstorms/{name}/research
     mkdir -p .specnode/brainstorms/{name}/analysis
     mkdir -p .specnode/brainstorms/{name}/decisions
     mkdir -p .specnode/brainstorms/{name}/processes
     mkdir -p .specnode/brainstorms/{name}/visuals
     ```

  5. Write SESSION.yaml with initial metadata:
     ```yaml
     schema_version: 1
     name: "{name}"
     created: "{current ISO-8601 timestamp}"
     status: "active"
     phase: "frame"
     last_activity: "{current ISO-8601 timestamp}"
     note_count: 0
     decision_count: 0
     tools_used:
       - "brainstorm-new"
     linked_brainstorms: []
     ```

  6. Guide the user through problem framing. Write PROBLEM.md with the user's responses to:
     - What problem or opportunity are you exploring?
     - What outcome would make this brainstorm successful?
     - What constraints or boundaries should this brainstorm respect?
     - Who are the stakeholders or users affected?
     The PROBLEM.md file should have these as headings with the user's answers filled in based on the session name and context. If running autonomously (YOLO mode), generate reasonable defaults from the session name.

  7. Write initial PROGRESS.md:
     ```markdown
     # Progress: {name}
     > Last updated: {timestamp}
     > Phase: frame
     > Status: active

     ## Counts
     | Category | Count |
     |----------|-------|
     | Notes (total) | 0 |
     | Notes (raw) | 0 |
     | Notes (expanded) | 0 |
     | Notes (decided) | 0 |
     | Research files | 0 |
     | Analysis files | 0 |
     | Decisions | 0 |
     | Processes | 0 |

     ## Recent Activity
     - {timestamp}: Session created
     ```

  8. Display completion summary:
     ```
     ## Brainstorm Created: {name}

     Workspace: .specnode/brainstorms/{name}/
     Status: active
     Phase: frame

     Directories:
     - notes/     (hierarchical ideas)
     - research/  (web search, code analysis)
     - analysis/  (SWOT, risks, comparison)
     - decisions/ (mini-ADR records)
     - processes/ (numbered step flows)
     - visuals/   (Mermaid diagrams)

     Next steps:
     - /sn:brainstorm-explore {name}  -- start exploring ideas
     - /sn:brainstorm-add {name}      -- quick-capture a note
     - /sn:brainstorm-tree {name}     -- see the landscape
     ```

  9. OPTIONAL PIPELINE DELEGATION:
     IF running in YOLO mode (--yolo flag or autonomous context):
       DELEGATE: @specnode/workflows/brainstorm-session.md
       WITH: {
         session_path: ".specnode/brainstorms/{name}/",
         session_name: "{name}",
         mode: "yolo",
         exploration_mode: "broad",
         objective: "{problem statement from PROBLEM.md step 6}"
       }
     IF Interactive mode:
       Display: "Run full brainstorm pipeline? (Facilitator -> Evaluator -> Synthesizer)"
       Options:
         a. "Run pipeline" -> DELEGATE @specnode/workflows/brainstorm-session.md with mode: "interactive", exploration_mode: "broad"
         b. "Skip" -> exit with current summary (default for backward compatibility)
</logic>

## <contract_out>
  PRODUCED_STATE: "Brainstorm session '{name}' created with workspace at .specnode/brainstorms/{name}/"
  ARTIFACTS: [".specnode/brainstorms/{name}/SESSION.yaml", ".specnode/brainstorms/{name}/PROBLEM.md", ".specnode/brainstorms/{name}/PROGRESS.md"]
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "SESSION.yaml exists with schema_version: 1 and status: active",
    "PROBLEM.md exists with problem framing content",
    "PROGRESS.md exists with initial zero counts",
    "All 6 subdirectories exist (notes, research, analysis, decisions, processes, visuals)",
    "Session name matches kebab-case validation"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.10"
  COST_MODEL: "BALANCED"
</budget>
