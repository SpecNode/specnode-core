---
name: sn:util-help
cli: sn util help
version: 1.0.0
description: Show SN command reference grouped by namespace
scope: PROJECT
argument-hint: "[namespace or command]"
allowed-tools:
  - Read
---

## <intent>
  Give the user a fast, scannable reference of every SN command organized by
  namespace. Typing a namespace shows only that group. No searching docs,
  no guessing names — one command shows everything.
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
  STATE: null
  FLAGS: []
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. If $ARGUMENTS is non-empty, treat as a search:
     - If it matches a namespace (project, phase, roadmap, milestone, session, todo, util):
       show only that namespace's commands. Then stop.
     - If it matches a full command name (e.g., "phase:plan"):
       read `commands/sn/{namespace}/{N}-{command}.md`, display name, description,
       argument-hint, scope, and intent. Then stop.
     - If no match: "Unknown command or namespace: {argument}" and show full listing.

  2. Display the full command reference:

     ```
     # SpecNode Commands (34)

     ## sn:project — Project Lifecycle (5)
      1. /sn:project-new ............. Initialize project → context → requirements → roadmap
      2. /sn:project-progress ........ Check status and route to next action
      3. /sn:project-settings ........ Configure workflow toggles and model profile
      4. /sn:project-health [--fix] .. Diagnose .planning/ integrity, optionally repair
      5. /sn:project-map [--focus] ... Analyze codebase with parallel agents

     ## sn:phase — Phase Lifecycle (8)
      1. /sn:phase-discuss <N> ....... Gather context through focused questioning
      2. /sn:phase-assumptions <N> ... Surface assumptions before planning
      3. /sn:phase-research <N> ...... Investigate problem space
      4. /sn:phase-plan <N> .......... Create detailed plan with research + verification
      5. /sn:phase-assess-plan <N> ... Red-team audit plan (5-check framework)
      6. /sn:phase-freeze-plan <N> ... Lock plan into deterministic machine spec
      7. /sn:phase-execute <N> ....... Build with wave-based parallelization
      8. /sn:phase-verify <N> ........ Validate through conversational UAT

     ## sn:roadmap — Phase Management (3)
      1. /sn:roadmap-add <desc> ...... Add phase to end of roadmap
      2. /sn:roadmap-insert <N> ...... Insert decimal phase between existing
      3. /sn:roadmap-remove <N> ...... Remove phase and renumber subsequent

     ## sn:milestone — Milestone Lifecycle (5)
      1. /sn:milestone-new ........... Start new milestone cycle
      2. /sn:milestone-audit ......... Verify completion against original intent
      3. /sn:milestone-plan-gaps ..... Create phases for audit gaps
      4. /sn:milestone-complete ...... Archive milestone, prepare for next
      5. /sn:milestone-cleanup ....... Archive old phase directories

     ## sn:session — Session Management (4)
      1. /sn:session-pause ........... Save context handoff when pausing
      2. /sn:session-resume .......... Restore from previous session
      3. /sn:session-debug [issue] ... Systematic debugging with scientific method
      4. /sn:session-quick <task> .... Quick task with atomic commits (--full)

     ## sn:todo — Todo Management (3)
      1. /sn:todo-add <desc> ......... Capture idea or task
      2. /sn:todo-check .............. List pending todos and select one
      3. /sn:todo-assess ............. Evaluate todos against project goals

     ## sn:util — Utilities (6)
      1. /sn:util-help [cmd] ......... This command reference
      2. /sn:util-profile <name> ..... Switch model profile (quality/balanced/budget)
      3. /sn:util-update ............. Check for and install SN updates
      4. /sn:util-manual [--format] .. Generate user manual from codebase
      5. /sn:util-wishlist ........... Compare desired vs implemented features
      6. /sn:util-tests <N> .......... Generate tests for a completed phase

     ---
     Tip: /sn:util-help <namespace> for one group (e.g., /sn:util-help phase)
     Tip: /sn:util-help <namespace:command> for details (e.g., /sn:util-help phase:plan)
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "User sees complete command reference organized by namespace"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "User picks a command to run"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 1.0
  VALIDATION: [
    "All 34 commands are listed",
    "Commands are grouped by 7 namespaces",
    "Numbers within each namespace reflect workflow order",
    "Each command shows name and one-line description"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ABORT"
</gate>

## <budget>
  ESTIMATED_COST: "$0.01"
  COST_MODEL: "CHEAPEST"
</budget>
