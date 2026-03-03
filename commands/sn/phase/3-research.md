---
name: sn:phase-research
cli: sn phase research
version: 2.0.0
description: Standalone research for a phase before planning
scope: PHASE
argument-hint: "<phase-number>"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
  - WebSearch
  - WebFetch
---

## <intent>
  Investigate a phase's problem space before committing to a plan. The research
  output should give the planner everything it needs: relevant code locations,
  API patterns, potential blockers, alternative approaches, confidence-tagged
  findings, and source attribution — so planning doesn't start from zero.
</intent>

## <capability>
  ROLE: DEEP_RESEARCHER
  SUITABILITY: BEST_REASONING
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: [
    "@.specnode/project/constraints.json"
  ]
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/research-phase.md"
  ]
  TEMPLATES: [
    "@specnode/templates/research.md"
  ]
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
  ### Frozen Steps — Validation

  1. Parse $ARGUMENTS to extract phase number.
     If no phase number provided: "Usage: `/sn:phase-research <number>`" — exit.

  2. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  3. Read `.planning/ROADMAP.md` and verify phase number exists.
     If not found: "Phase {N} not in roadmap." — exit.

  4. Extract phase description and slug from ROADMAP.md.

  5. Check for existing research:
     ```bash
     ls .planning/phases/{N}-*/{N}-RESEARCH.md 2>/dev/null
     ```
     If exists:
     - Ask user: "Research already exists for phase {N}. Re-research?"
       a. "Re-research" — overwrite existing
       b. "View existing" — display and exit
       c. "Cancel" — exit

  6. Create phase directory if needed:
     ```bash
     mkdir -p ".planning/phases/{N}-{slug}"
     ```

  7. Gather context for researcher:

     a. Read project-level files:
        - `.planning/PROJECT.md` — project description, tech stack, constraints
        - `.planning/research/SUMMARY.md` — project-level research summary
        - `.planning/REQUIREMENTS.md` — what this milestone needs

     b. Check for CONTEXT.md (from discuss-phase):
        ```bash
        ls .planning/phases/{N}-*/{N}-CONTEXT.md 2>/dev/null
        ```
        If exists: include path in files_to_read for researcher.

     c. Extract phase requirement IDs from REQUIREMENTS.md:
        Scan for `### {REQ-ID}:` entries where `**Phase:** {N}` matches.
        Collect matching REQ-IDs into a list.

  ### Workflow Delegation

  8. DELEGATE: @specnode/workflows/research-phase.md
     <!-- Workflow spawns sn-phase-researcher v2.0.0 with:
          - Phase description from ROADMAP.md
          - Project context (PROJECT.md, tech stack, constraints)
          - CONTEXT.md constraints (locked decisions, discretion areas, deferred ideas)
          - Phase requirement IDs (for requirements → research mapping)
          - Codebase access (Read, Glob, Grep)
          - Web access (WebSearch, WebFetch) for external docs/APIs

          Researcher investigates:
          1. User constraints — locked decisions from CONTEXT.md constrain scope
          2. Relevant codebase areas — files, functions, patterns related to this phase
          3. API surface — endpoints, schemas, contracts this phase touches
          4. Dependencies — libraries, services, external systems involved
          5. Existing implementations — similar patterns already in the codebase
          6. Blockers — hard (stop execution) vs soft (workaround exists)
          7. Alternative approaches — at least 2 with trade-offs and per-approach confidence
          8. Don't-hand-roll items — existing solutions for deceptively complex problems
          9. Common pitfalls — root cause, prevention, warning signs
          10. Validation architecture — test framework, req→test map, gaps (if testable phase)

          All findings tagged with confidence levels (HIGH/MEDIUM/LOW) per source hierarchy.

          Returns: RESEARCH_COMPLETE with confidence breakdown -->

  ### Frozen Steps — Write Output

  9. Agent writes `{N}-RESEARCH.md` to phase directory following the
     research template v2.0.0 scaffold (see @specnode/templates/research.md).
     The agent handles file writing directly — the command does NOT
     duplicate the template here.

  10. Commit:
      ```
      git add .planning/phases/{N}-{slug}/{N}-RESEARCH.md
      git commit -m "research(phase-{N}): {slug}"
      ```

  11. Display summary from agent's RESEARCH_COMPLETE return:
      ```
      ## Research Complete: Phase {N} — {slug}

      Confidence: {overall confidence level}

      | Area | Level | Reason |
      |------|-------|--------|
      | Codebase analysis | {level} | {why} |
      | Approach options | {level} | {why} |
      | Blockers | {level} | {why} |
      | External research | {level} | {why} |

      Key findings:
      - {top 3-5 findings}

      Recommended approach: {approach name}
      Hard blockers: {count}
      Open questions: {count}

      → Run `/sn:phase-plan {N}` to create the plan using this research.
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} researched with confidence-tagged findings ready for planner"
  ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-RESEARCH.md"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:plan reads RESEARCH.md (including user constraints, source hierarchy, confidence levels) and produces a grounded plan"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "RESEARCH.md exists and is non-empty",
    "At least 2 approaches documented with trade-offs and per-approach confidence",
    "Blockers section distinguishes hard vs soft",
    "All findings have confidence levels (HIGH/MEDIUM/LOW)",
    "Sources section uses 3-tier hierarchy (Primary/Secondary/Tertiary)",
    "If CONTEXT.md exists, user constraints section is first content section",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.50"
  COST_MODEL: "BEST_REASONING"
</budget>
