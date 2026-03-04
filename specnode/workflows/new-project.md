---
name: new-project
version: 1.1.1
description: "Orchestrates deep project research, requirements gathering, and roadmap creation for a new SN project with YOLO mode for non-interactive project initialization"
triggered-by: sn:project:new
pulse: true
budget-sensitivity: standard
agents:
  - sn-project-researcher
  - sn-roadmapper
---

## <purpose>
  Bootstrap a new SpecNode-managed project with full context: research the codebase, gather requirements from the user, and produce a phased roadmap. Without this workflow, the user would have to manually write PROJECT.md, REQUIREMENTS.md, and ROADMAP.md — losing the deep research that makes SN plans accurate.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (optional project name)",
    flags: ["--yolo: non-interactive mode — auto-answers all questions from codebase context"],
    state: "@.planning/STATE.md (created by command frozen steps)",
    context: ["@.planning/PROJECT.md (skeleton created by command)"],
    inheritance: "None — this is the project root, no parent constraints"
  }

  RETURNS: {
    success: "APPROVED",
    success_yolo: "APPROVED_YOLO (returned ONLY when --yolo flag is set, to distinguish from interactive APPROVED)",
    failure: "FAILED(phase, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "NEEDS_INPUT(question) | CANCELLED"
  }

  PRODUCES: [
    ".planning/research/SUMMARY.md",
    ".planning/REQUIREMENTS.md",
    ".planning/ROADMAP.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      []
  REFERENCES: []
  AGENTS:     ["@agents/sn-project-researcher.md", "@agents/sn-roadmapper.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Deep Research
  <!-- Condition: always -->

  1. SPAWN: @agents/sn-project-researcher.md
     MODEL: balanced
     INPUT: {
       objective: "Perform deep research on project across 4 domains (stack, arch, features, pitfalls)",
       files_to_read: [".planning/PROJECT.md"],
       constraints: ""
     }
     AWAIT: SWARM_SUCCESS | SWARM_PARTIAL | SWARM_FAILED

  2. BRANCH:
     - IF SWARM_FAILED: RETURN FAILED(research, "Project research failed — see sub-agent errors")
     - IF SWARM_PARTIAL or SWARM_SUCCESS: continue with SUMMARY.md

  ### Phase B — Requirements Gathering
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: ".planning/research/SUMMARY.md path reference, PROJECT.md"
    DISCARD: "Raw sub-agent outputs, coordinator synthesis logs"
  </context_filter>

  3. READ: .planning/research/SUMMARY.md for research findings.

  4. ASK_USER: "Based on research, what are the must-have requirements for milestone 1?"
     DECISION_JOURNAL: Record requirement priorities and any deferred items.
     OPTIONS: [
       "Provide requirements" → gather via multi-round conversation,
       "Cancel" → RETURN CANCELLED
     ]

  5. WRITE: .planning/REQUIREMENTS.md with gathered requirements (must-have, nice-to-have, constraints, non-goals).

  ### Phase C — Roadmap Generation
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "REQUIREMENTS.md, SUMMARY.md path reference"
    DISCARD: "Conversation history from requirements gathering"
  </context_filter>

  6. SPAWN: @agents/sn-roadmapper.md
     MODEL: quality
     INPUT: {
       objective: "Create roadmap from requirements",
       files_to_read: [".planning/research/SUMMARY.md", ".planning/REQUIREMENTS.md"],
       constraints: ""
     }
     AWAIT: ROADMAP_COMPLETE | ROADMAP_FAILED

  7. BRANCH:
     - IF ROADMAP_FAILED: RETURN FAILED(roadmap, "Could not generate roadmap from requirements")
     - IF ROADMAP_COMPLETE: continue

  ### Phase D — User Approval
  <!-- Condition: always -->

  8. ASK_USER: "Review the generated roadmap. Does this phasing look correct?"
     DECISION_JOURNAL: Record any roadmap adjustments requested.
     OPTIONS: [
       "Approve" → RETURN APPROVED,
       "Revise" → gather feedback, ITERATE Phase C,
       "Cancel" → RETURN CANCELLED
     ]

  ---

  ## YOLO PATH
  <!-- Condition: --yolo flag present. Replaces Phases A-D with auto-answer flow. -->

  ### Phase Y1 — Codebase Scan
  <!-- Reads repository files to build context for auto-answering -->

  Y1. SCAN repository for context files (priority order):
      a. Read README.md — extract project description (first paragraph after title), features list, getting-started audience cues
      b. Read package.json / Cargo.toml / go.mod / pyproject.toml — extract name, description, dependencies, scripts, engines
      c. Read tsconfig.json / equivalent — extract language config (strict mode, target, module system)
      d. Scan directory structure — identify src/, test/, lib/, docs/ patterns. Count: source files, test files, config files
      e. Read .github/workflows/*.yml (if exists) — extract CI config, test commands, deployment targets
      f. Each file read tagged with signal strength: HIGH (README + manifest corroborate), MEDIUM (single clear source), LOW (heuristic/directory inference only)

  ### Phase Y2 — Auto-Answer Foundational Questions
  <!-- Same questions as interactive Phase B, auto-answered from scan -->

  Y2. FOR EACH foundational question from the interactive flow:
      a. Map question to scanned context source(s) using explicit mapping:
         - "What is this project?" → README.md paragraph 1 + package.json description
         - "Who is the user?" → package.json keywords + README audience cues
         - "Current state?" → directory structure file count + src/ existence
         - "Milestone 1 goal?" → README TODO/Roadmap/Goals sections + package.json scripts
      b. Generate answer from available context, preferring verbatim text from sources
      c. Assign confidence per concrete criteria:
         - HIGH: answer found verbatim or clearly stated in 2+ files
         - MEDIUM: answer found in exactly 1 file with direct evidence
         - LOW: answer derived from directory patterns, naming conventions, or common defaults with no explicit textual source
      d. Record in decision journal: { question, answer, source[], confidence, rationale }
      e. Tag: [AUTO | confidence: HIGH/MEDIUM/LOW]

  ### Phase Y3 — Lightweight Research
  <!-- Replaces 4-agent swarm with single-pass hybrid scan -->

  Y3. Generate lightweight research SUMMARY.md with 4 mandatory sections:
      a. **Stack Analysis** (7 fields): language + version, runtime, framework, build tool, test framework, linter, package manager — all from manifest files
      b. **Architecture Patterns** (3 fields): directory convention (monorepo/flat/layered), entry points (main/bin fields), module system (ESM/CJS from tsconfig/package.json type)
      c. **Feature Inventory**: existing functionality from exports, routes, CLI commands, or library entry points detected in source files
      d. **Risk Assessment**: missing test config, no CI pipeline, missing linter, outdated dependencies (check engines field vs runtime), complexity indicators (file count > 100 = large project)
      Write to .planning/research/SUMMARY.md with YOLO header marker: `> Mode: YOLO (autonomous)`.

  ### Phase Y4 — Auto-Generate Requirements
  <!-- Replaces interactive requirements gathering -->

  Y4. Infer requirements from scan + research with concrete derivation rules:
      a. Must-have (minimum 3): requirements the existing codebase already implies:
         - If test script exists in package.json → REQ: "Maintain and extend test suite"
         - If TypeScript with strict mode → REQ: "Maintain TypeScript strict compilation"
         - If CI config exists → REQ: "Maintain CI pipeline passing"
         - If existing CLI commands → REQ: "Preserve existing CLI interface"
         - Fallback: "Establish core project structure", "Set up development tooling", "Create initial test infrastructure"
      b. Nice-to-have (minimum 2): requirements inferred from README aspirations (TODO sections, "future" mentions) or common patterns for the detected project type
      c. Constraints: inferred from tsconfig `strict: true` (strictness), CI config (automation), existing test patterns (coverage expectations)
      d. Non-goals: standard exclusions for the detected project type (library = no GUI, CLI = no web server, web app = no native mobile)
      e. Each requirement tagged with confidence and gets REQ-{NN} ID (zero-padded)
      Write to .planning/REQUIREMENTS.md following LOCKED template.

  ### Phase Y5 — Auto-Generate Roadmap
  <!-- Same as interactive Phase C but auto-approved -->

  Y5. Generate roadmap from inferred requirements with deterministic structure:
      a. Phase 1 is always "Project Setup & Infrastructure"
      b. Subsequent phases: one per must-have requirement group, ordered by dependency (infra first, features second, quality/docs last)
      c. Estimate complexity per phase: S = single concern/few files, M = 2-5 file changes, L = 6+ files or cross-cutting
      d. Assign dependency ordering: every phase depends on Phase 1; feature phases depend on their infrastructure prerequisites
      e. Output as markdown table: | # | Phase | Complexity | Status | Dependencies |
      f. Write to .planning/ROADMAP.md following LOCKED template with YOLO header marker
      g. Auto-approve (no user confirmation needed in YOLO mode)

  ### Phase Y6 — Write Remaining Artifacts
  <!-- Produces STATE.md, config.json -->

  Y6. Write remaining artifacts:
      a. .planning/STATE.md — initialized state with milestone 1, following LOCKED template
      b. .specnode/config.json — default configuration following LOCKED template
      c. Display confidence summary and flag LOW decisions

  Y7. RETURN APPROVED_YOLO
  <!-- Session Learning: Update — @specnode/references/session-learning.md -->
  <!-- After agent return, check findings against session-learnings.json patterns.
       If match: increment occurrences, update last_seen per SL-PATTERN-1.
       If new: add entry with occurrences=1.
       Write updated session-learnings.json. -->

</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', drift_score)"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before SPAWN sn-project-researcher, before SPAWN sn-roadmapper",
    payload: "{ agent_id, model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'new-project', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each SPAWN AWAIT resolution",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after research phase, after roadmap generation, after user approval",
    payload: "{ workflow: 'new-project', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Project researcher returns SWARM_FAILED",
    action: "RETURN FAILED(research, reason) — command will offer retry or manual research",
    rollback: "Delete .planning/research/ contents"
  }

  PHASE_C_FAILURE: {
    trigger: "Roadmapper fails or iteration limit exceeded",
    action: "RETURN FAILED(roadmap, reason) — preserve research for retry",
    rollback: "Delete ROADMAP.md draft only. Keep research and requirements."
  }

  PHASE_D_FAILURE: {
    trigger: "User cancels",
    action: "RETURN CANCELLED",
    rollback: "Delete all produced artifacts"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Workflow exceeds reasonable limit",
    action: "Snapshot to .planning/debug/new-project-timeout.md. RETURN FAILED(timeout, reason)",
    rollback: "Preserve completed phase artifacts. Delete in-progress."
  }
</error_protocol>

## <success_criteria>
  - [ ] .planning/research/SUMMARY.md exists with substantiated findings
  - [ ] .planning/REQUIREMENTS.md exists with categorized requirements
  - [ ] .planning/ROADMAP.md exists with phased breakdown
  - [ ] User approved the roadmap
  - [ ] Return value matches declared RETURNS
  - [ ] Decision Journal populated for requirements and roadmap approval steps

  ### YOLO Mode
  - [ ] All foundational questions auto-answered from codebase scan with explicit source mapping
  - [ ] Every auto-answer tagged [AUTO | confidence: HIGH/MEDIUM/LOW] per concrete criteria
  - [ ] LOW confidence decisions collected in output summary
  - [ ] .planning/research/SUMMARY.md written with YOLO header and 4 mandatory sections
  - [ ] Roadmap auto-approved without user interaction
  - [ ] Return value is APPROVED_YOLO (distinct from interactive APPROVED)
</success_criteria>
