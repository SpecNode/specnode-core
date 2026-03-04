---
name: retrospective
version: 1.0.1
description: "Orchestrates milestone retrospective analysis — spawns sn-retrospective-analyst for structured lesson extraction"
triggered-by: sn:milestone-retro
pulse: true
budget-sensitivity: standard
agents:
  - sn-retrospective-analyst
---

## <purpose>
  Analyze all completed phases in a milestone to produce structured lessons learned. The workflow collects phase artifact paths, dispatches sn-retrospective-analyst for cross-phase pattern analysis, and returns structured retrospective content for the calling command to write as RETROSPECTIVE-v{version}.md. Without this workflow, retrospective analysis runs as monolithic command logic without agent behavioral hardening, trait composition, or structured response contracts.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (milestone version, validated by command)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/ROADMAP.md",
      "@.planning/REQUIREMENTS.md"
    ],
    inheritance: "Project constraints from calling command"
  }

  RETURNS: {
    success: "RETROSPECTIVE_COMPLETE(section_data)",
    failure: "RETROSPECTIVE_FAILED(reason)",
    blocked: "BLOCKED(reason)"
  }

  PRODUCES: []
  <!-- Workflow returns structured retrospective content to the calling command.
       The command writes RETROSPECTIVE-v{version}.md using the retrospective template.
       This keeps artifact writing in the command where format is frozen. -->
</contract>

## <context_load>
  PROJECT:    ["@.planning/ROADMAP.md", "@.planning/STATE.md", "@.planning/REQUIREMENTS.md"]
  PHASE:      ["@.planning/phases/{N}-{slug}/{N}-SUMMARY.md (for each SHIPPED phase)", "@.planning/phases/{N}-{slug}/{N}-VERIFICATION.md (for each SHIPPED phase, if exists)"]
  REFERENCES: []
  AGENTS:     ["@agents/sn-retrospective-analyst.md"]
</context_load>

## <preflight>
  REQUIRED_ARTIFACTS: [
    ".planning/ROADMAP.md — milestone phase listing and status",
    ".planning/STATE.md — current milestone and progress metrics"
  ]
  REQUIRED_CONTEXT: [
    ".planning/REQUIREMENTS.md — milestone requirements for coverage analysis (optional)"
  ]
  PHASE_STATUS_CHECK: {
    expected: "at least 1 SHIPPED phase in milestone",
    halt_on_mismatch: true
  }
  HANDOFF_VALIDATION: []
</preflight>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Collect Artifacts
  <!-- Condition: always -->

  1. READ: .planning/ROADMAP.md to extract:
     - Milestone phase range (e.g., phases 43-61 for v2.6)
     - SHIPPED phases list with slugs
     - Phase titles for context

  2. VALIDATE: At least 1 SHIPPED phase exists for this milestone.
     - IF shipped_count == 0: RETURN BLOCKED("No SHIPPED phases in milestone {version} — run phases first")

  3. COLLECT: For each SHIPPED phase, build file paths:
     ```
     .planning/phases/{N}-{slug}/{N}-SUMMARY.md
     .planning/phases/{N}-{slug}/{N}-VERIFICATION.md (if exists)
     ```
     Verify each SUMMARY.md exists (mandatory). VERIFICATION.md is optional (some phases may not have run verify step).

  4. BUILD: Complete files_to_read list:
     ```
     [".planning/ROADMAP.md", ".planning/STATE.md", ".planning/REQUIREMENTS.md"] + [all SUMMARY.md paths] + [all existing VERIFICATION.md paths]
     ```

  5. LOCATE: Previous retrospective for trend comparison:
     ```bash
     ls .planning/RETROSPECTIVE-v*.md 2>/dev/null | tail -1
     ```
     If found, add to files_to_read as previous_retrospective.

  ### Phase B — Analyze
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Milestone version, phase range, files_to_read list, shipped phase count"
    DISCARD: "Raw file contents from Phase A reads — agent will re-read via files_to_read"
  </context_filter>

  6. SPAWN: @agents/sn-retrospective-analyst.md
     MODEL: quality
     INPUT: {
       objective: "Analyze milestone {version} phases and produce structured retrospective following the 6-section template",
       files_to_read: ["{collected file paths from Phase A}"],
       milestone_version: "{version}",
       phase_range: "{start}-{end}",
       previous_retrospective: "{path or null}"
     }
     AWAIT: RETROSPECTIVE_COMPLETE | RETROSPECTIVE_PARTIAL | RETROSPECTIVE_FAILED

  7. BRANCH:
     - IF RETROSPECTIVE_FAILED: RETURN RETROSPECTIVE_FAILED(agent_reason)
     - IF RETROSPECTIVE_PARTIAL: RETURN RETROSPECTIVE_FAILED("Analyst produced partial results: " + agent_reason)
     - IF RETROSPECTIVE_COMPLETE: continue to Phase C

  ### Phase C — Return
  <!-- Condition: RETROSPECTIVE_COMPLETE received -->
  <context_filter>
    CARRY_FORWARD: "Agent return message with structured retrospective content"
    DISCARD: "Agent internal file reads, analysis reasoning"
  </context_filter>

  8. EXTRACT: Parse agent return message for 6 retrospective sections:
     - Milestone Summary
     - What Went Well (items with evidence)
     - What Went Poorly (items with root cause + impact)
     - Process Improvements (traceable to poorly items)
     - Technical Debt Incurred (severity + effort)
     - Key Metrics (numeric data)

  9. RETURN: RETROSPECTIVE_COMPLETE with structured payload:
     ```
     {
       milestone_version: "{version}",
       phase_count: {shipped_count},
       sections: {
         milestone_summary: "{text}",
         went_well: [{items}],
         went_poorly: [{items}],
         improvements: [{items}],
         technical_debt: [{items}],
         key_metrics: "{text}"
       },
       raw_content: "{full agent return message for command to format}"
     }
     ```
     Note: The calling command (7-retro.md) writes RETROSPECTIVE-v{version}.md using its post-delegation steps.
     This workflow does not write files.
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
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', {section_counts})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before SPAWN sn-retrospective-analyst",
    payload: "{ agent_id: 'sn-retrospective-analyst', model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'retrospective', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after analyst AWAIT resolution",
    payload: "{ agent_id: 'sn-retrospective-analyst', status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after artifact collection, after analysis",
    payload: "{ workflow: 'retrospective', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "No SHIPPED phases found or ROADMAP.md/STATE.md missing",
    action: "RETURN BLOCKED('No completed phases available for retrospective analysis')",
    rollback: "None — no artifacts created by this workflow"
  }

  PHASE_B_FAILURE: {
    trigger: "Agent spawn fails or agent returns RETROSPECTIVE_FAILED",
    action: "RETURN RETROSPECTIVE_FAILED(reason) — include agent's partial work if available",
    rollback: "None — agent produces no disk artifacts"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Workflow exceeds reasonable time limit (large milestone with 20+ phases)",
    action: "RETURN RETROSPECTIVE_FAILED('Analysis timed out — milestone may have too many phases for single-pass analysis')",
    rollback: "None — no disk artifacts to clean up"
  }

  CONTEXT_OVERFLOW: {
    trigger: "Agent context approaching limit with 15+ phase summaries",
    action: "Agent should prioritize SUMMARY.md reads and selectively read VERIFICATION.md per context_management strategy",
    rollback: "None — prevention strategy"
  }
</error_protocol>

## <success_criteria>
  - [ ] Return value matches one of declared RETURNS (RETROSPECTIVE_COMPLETE, RETROSPECTIVE_FAILED, BLOCKED)
  - [ ] If RETROSPECTIVE_COMPLETE: all 6 retrospective sections present in payload
  - [ ] Preflight validated at least 1 SHIPPED phase before spawning agent
  - [ ] Agent was spawned with correct INPUT matching its upstream INPUT_SCHEMA
  - [ ] No disk artifacts created by workflow (file writing is command's responsibility)
</success_criteria>
