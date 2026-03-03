---
name: sn:project-new
cli: sn project new
version: 1.0.0
description: Initialize project with deep context gathering, requirements, and roadmap
scope: PROJECT
argument-hint: "[project name] [--yolo]"
argument-instructions: |
  Optional project name. If not provided, detect from package.json, Cargo.toml,
  go.mod, pyproject.toml, or directory name (in that order).
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
  - AskUserQuestion
---

## <intent>
  Bootstrap a complete project context so every downstream SN command has the
  information it needs: what the project is, what the user wants to build, what
  the tech stack is, and what the roadmap looks like. After this command, the user
  should never need to re-explain their project to SN.
</intent>

## <capability>
  ROLE: STRATEGIC_PLANNER
  SUITABILITY: BEST_REASONING
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
  <!-- No constraints yet — this command CREATES the constraint context. -->
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/new-project.md"
  ]
  TEMPLATES: [
    "@specnode/templates/project.md",
    "@specnode/templates/requirements.md",
    "@specnode/templates/roadmap.md",
    "@specnode/templates/state.md",
    "@specnode/templates/config.json"
  ]
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: null
  FLAGS: ["--yolo"]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Guard Rails

  1. Check if project already exists:
     ```bash
     test -f .planning/PROJECT.md && echo "exists" || echo "missing"
     ```

     1a. If --yolo flag is set AND .planning/PROJECT.md exists:
         Display: "Project already initialized. YOLO mode cannot reinitialize. Use `sn project new` interactively or `sn milestone new --yolo`."
         Exit.

     If exists (interactive mode — no --yolo):
     - Display: "Project already initialized. Found `.planning/PROJECT.md`."
     - Ask user via AskUserQuestion:
       a. "Reinitialize" — wipe .planning/ and start fresh (confirm with second prompt)
       b. "New milestone" — suggest `/sn:milestone-new` instead
       c. "Cancel" — exit
     - If "Reinitialize" AND confirmed: `rm -rf .planning/ .specnode/`
     - Otherwise: exit with appropriate message.

  2. Detect project name:
     - If $ARGUMENTS provided, use as project name.
     - Otherwise, detect from (first match wins):
       ```bash
       # package.json
       test -f package.json && node -e "console.log(require('./package.json').name)" 2>/dev/null
       # Cargo.toml
       test -f Cargo.toml && grep '^name' Cargo.toml | head -1 | sed 's/.*= *"//' | sed 's/".*//'
       # go.mod
       test -f go.mod && head -1 go.mod | awk '{print $2}' | sed 's|.*/||'
       # pyproject.toml
       test -f pyproject.toml && grep '^name' pyproject.toml | head -1 | sed 's/.*= *"//' | sed 's/".*//'
       # Directory name fallback
       basename "$(pwd)"
       ```

     2-YOLO. If --yolo flag is set:
         - Use detected name directly without user confirmation.
         - Continue to step 3.

     2-INTERACTIVE. If --yolo is NOT set:
         - Confirm detected name with user. Allow override.

  3. Create directory structure:
     ```bash
     mkdir -p .planning/phases
     mkdir -p .planning/research
     mkdir -p .planning/debug
     mkdir -p .planning/quick
     mkdir -p .specnode
     ```

  ### Frozen Steps — Context Gathering (Phase 1)

  4. Ask user foundational questions via AskUserQuestion (single prompt, 4 questions):
     - **What is this project?** — One paragraph describing the project.
     - **Who is the user?** — Target audience or persona.
     - **What's the current state?** — Greenfield, existing codebase, migration, etc.
     - **What's the goal for the first milestone?** — What should be working when milestone 1 is done?

     4-YOLO. If --yolo flag is set:
         - Skip AskUserQuestion.
         - Auto-answer foundational questions from codebase context:
           * Q1 "What is this project?" — source: README.md first paragraph after title + package.json `description` field. If both exist, merge. Confidence: HIGH if both found, MEDIUM if one found, LOW if neither.
           * Q2 "Who is the user?" — source: package.json `keywords` array for audience cues (e.g., "cli", "library", "framework") + README "Getting Started" section audience language. Infer: "cli" keywords = "developers using the command line", "web" = "web application users". Confidence: MEDIUM if keywords found, LOW if heuristic only.
           * Q3 "Current state?" — source: `test -d src && echo "existing" || echo "greenfield"` + file count (find . -maxdepth 2 -name "*.ts" -o -name "*.js" | wc -l). >20 source files = "existing codebase", 1-20 = "early development", 0 = "greenfield". Confidence: HIGH (binary detection).
           * Q4 "Milestone 1 goal?" — source: README sections titled "TODO", "Roadmap", "Next Steps", "Goals". If found, extract first 3 items. If not found, infer from package.json scripts (has "test" = "establish test infrastructure", has "build" = "set up build pipeline"). Fallback: "Set up development infrastructure and core project structure." Confidence: MEDIUM if README section found, LOW if inferred from scripts or fallback.
         - Tag each answer: [AUTO | confidence: HIGH/MEDIUM/LOW]
         - Continue to step 5.

  5. Detect tech stack from codebase (parallel file reads):
     ```bash
     # Package managers
     ls package.json Cargo.toml go.mod pyproject.toml requirements.txt Gemfile build.gradle pom.xml 2>/dev/null

     # Framework indicators
     ls next.config.* nuxt.config.* angular.json vite.config.* webpack.config.* tsconfig.json 2>/dev/null

     # Language file counts
     find . -maxdepth 3 -name "*.ts" -o -name "*.js" -o -name "*.py" -o -name "*.rs" -o -name "*.go" -o -name "*.java" 2>/dev/null | head -50 | sed 's/.*\.//' | sort | uniq -c | sort -rn
     ```
     Summarize: primary language, framework, package manager, test framework.

     5-YOLO. If --yolo flag is set:
         - Skip codebase tech stack detection (already performed by Plan 02 scanner or workflow Y1).
         - Use tech stack from scanner context carried forward from step 4-YOLO.
         - Continue to step 6.

  ### Workflow Delegation — Deep Research (Phase 2)

  6. DELEGATE: @specnode/workflows/new-project.md
     <!-- Workflow handles the heavy lifting:
          - Spawn 4 parallel researcher subagents:
            a. STACK researcher — deep-dive tech stack, versions, compatibility
            b. ARCHITECTURE researcher — patterns, file structure, conventions
            c. FEATURES researcher — existing features, capabilities, gaps
            d. PITFALLS researcher — known issues, anti-patterns, risks
          - Wait for all 4 to complete
          - Spawn synthesizer subagent to merge findings into SUMMARY.md
          - Present findings to user for validation
          - Gather requirements through adaptive questioning:
            * Must-have features for milestone 1
            * Nice-to-have features
            * Constraints (performance, security, compliance)
            * Non-goals (explicitly out of scope)
          - Generate roadmap:
            * Break requirements into phases (5-15 phases typical)
            * Estimate phase complexity (S/M/L)
            * Identify dependencies between phases
            * Present roadmap to user for approval
          - User approves or revises
          Returns: APPROVED with all artifacts | CANCELLED -->

     6-YOLO. If --yolo flag is set:
         - DELEGATE to workflow with --yolo flag.
         - Handle APPROVED_YOLO return (in addition to existing APPROVED/CANCELLED handling).
         - On APPROVED_YOLO: continue to step 7 (same as APPROVED).

  ### Frozen Steps — Write Artifacts (Phase 3)

  7. If `CANCELLED`: "Project initialization cancelled." — exit.

  8. Write PROJECT.md from template:
     ```markdown
     # {project name}
     > Initialized: {ISO timestamp}
     > Status: active

     ## Description
     {user's project description}

     ## Target User
     {user's persona description}

     ## Tech Stack
     {detected + confirmed stack summary}

     ## Constraints
     {user-defined constraints}

     ## Non-Goals
     {explicitly out of scope items}
     ```
     Save to `.planning/PROJECT.md`.

  9. Write REQUIREMENTS.md:
     ```markdown
     # Requirements — Milestone 1
     > Generated: {ISO timestamp}

     ## Must-Have
     {numbered list of must-have features}

     ## Nice-to-Have
     {numbered list of nice-to-have features}

     ## Constraints
     {performance, security, compliance requirements}
     ```
     Save to `.planning/REQUIREMENTS.md`.

  10. Write ROADMAP.md:
      ```markdown
      # Roadmap — Milestone 1
      > Generated: {ISO timestamp}
      > Phases: {count}

      | # | Phase | Complexity | Status | Dependencies |
      |---|-------|-----------|--------|--------------|
      | 1 | {phase description} | {S/M/L} | pending | — |
      | 2 | {phase description} | {S/M/L} | pending | 1 |
      ...
      ```
      Save to `.planning/ROADMAP.md`.

  11. Write STATE.md:
      ```markdown
      # Project State
      > Last updated: {ISO timestamp}

      ## Current
      - Milestone: 1
      - Active phase: none
      - Status: initialized

      ## Quick Tasks Completed
      | Date | Task | Summary |
      |------|------|---------|
      ```
      Save to `.planning/STATE.md`.

  12. Write default config:
      ```json
      {
        "model_profile": "balanced",
        "auto_commit": true,
        "plan_verification": true,
        "research_before_planning": true,
        "parallel_agents": true,
        "summary_complexity": "standard"
      }
      ```
      Save to `.specnode/config.json`.

  13. Write research artifacts from workflow into `.planning/research/`:
      - `STACK.md`, `ARCHITECTURE.md`, `FEATURES.md`, `PITFALLS.md`, `SUMMARY.md`

  14. Stage and commit all artifacts:
      ```
      git add .planning/ .specnode/
      git commit -m "init: initialize SpecNode project — {project name}"
      ```

  15. Display completion summary:
      ```
      ## Project Initialized: {project name}

      Created:
      - .planning/PROJECT.md — project context
      - .planning/REQUIREMENTS.md — milestone 1 requirements
      - .planning/ROADMAP.md — {phase_count} phases planned
      - .planning/STATE.md — project state tracker
      - .planning/research/ — 5 research documents
      - .specnode/config.json — default settings

      ### Roadmap Preview
      {first 5 phases from ROADMAP.md}

      ### Next Step
      → Run `/sn:phase-plan 1` to start planning the first phase.
      ```

      If --yolo:
        Display confidence summary: "{H}H / {M}M / {L}L decisions"
        If any LOW confidence: "WARNING: {L} decisions need human review. See decision log."
</logic>

## <contract_out>
  PRODUCED_STATE: "Project fully initialized with context, requirements, and roadmap"
  ARTIFACTS: [
    ".planning/PROJECT.md",
    ".planning/REQUIREMENTS.md",
    ".planning/ROADMAP.md",
    ".planning/STATE.md",
    ".specnode/config.json",
    ".planning/research/STACK.md",
    ".planning/research/ARCHITECTURE.md",
    ".planning/research/FEATURES.md",
    ".planning/research/PITFALLS.md",
    ".planning/research/SUMMARY.md"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:plan can load PROJECT.md, REQUIREMENTS.md, ROADMAP.md and plan phase 1"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "All 10 artifacts listed in contract_out exist and are non-empty",
    "ROADMAP.md contains at least 3 phases",
    "PROJECT.md contains description, tech stack, and constraints",
    "STATE.md is initialized with milestone 1",
    "Git commit succeeded with all artifacts staged"
  ]
  ALTERNATIVES: [
    {
      path: "skip-research",
      cost: "faster initialization but shallow context",
      rejected_reason: "deep research prevents 80% of planning rework later"
    },
    {
      path: "manual-roadmap",
      cost: "user writes roadmap manually",
      rejected_reason: "AI-generated roadmap with user approval is faster and catches gaps"
    }
  ]
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$1.50"
  COST_MODEL: "BEST_REASONING"
</budget>
