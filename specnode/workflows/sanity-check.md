---
name: sanity-check
version: 1.1.0
description: "Orchestrates 4-phase sequential sanity check pipeline — Mirror (workflow step), StripTest, Linchpin, ROI, Executioner (4 agent spawns) — producing a feature tracking file with final verdict"
triggered-by: sn:sanity-check
pulse: false
budget-sensitivity: standard
agents:
  - sn-sanity-striptest
  - sn-sanity-linchpin
  - sn-sanity-roi
  - sn-sanity-executioner
---

## <purpose>
  Evaluate a feature proposal through a 4-agent sequential pipeline. Phase 0 (Mirror) is a workflow step that structures the input; Phases 1-4 each spawn a specialized agent. Each phase evaluates a different dimension (necessity, feasibility, economics, synthesis). Only survivors of each phase pass to the next. Produces a feature tracking file in `.planning/features/approved/` or `.planning/features/rejected/` with the full evaluation record.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (feature description, free-text)",
    flags: [],
    state: "@.planning/ROADMAP.md",
    context: [
      "@.planning/ROADMAP.md",
      "@.planning/REQUIREMENTS.md",
      "@specnode/references/anti-pattern-catalog.md"
    ]
  }

  RETURNS: {
    success: "VERDICT(feature_name, verdict, confidence)",
    failure: "FAILED(phase, reason)",
    partial: "PARTIAL(completed_phases, feature_file_path)"
  }

  PRODUCES: [
    ".planning/features/{approved|rejected}/{date}-{slug}.md"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/ROADMAP.md", "@.planning/REQUIREMENTS.md"]
  REFERENCES: ["@specnode/references/anti-pattern-catalog.md"]
  AGENTS:     ["@agents/sn-sanity-striptest.md", "@agents/sn-sanity-linchpin.md", "@agents/sn-sanity-roi.md", "@agents/sn-sanity-executioner.md"]
  TEMPLATES:  ["@.planning/features/FEATURE-TEMPLATE.md"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase 0 — Mirror
  (Workflow step, not agent spawn)

  1. Parse the free-text feature description from $ARGUMENTS.
  2. If empty or too vague (fewer than 10 words): RETURN FAILED("mirror", "Feature description too vague. Provide at least 10 words describing the feature, its purpose, and expected benefit. Usage: /sn:sanity-check <feature-description>")
  3. Extract structured fields:
     - **Name:** derived from first noun phrase
     - **Abstract:** 1-2 sentences summarizing the feature
     - **Claimed benefit:** what value this delivers to users or developers
     - **Estimated complexity:** S if <5 files touched, M if 5-20, L if 20+ based on description scope
     - **Dependencies:** explicit prerequisites mentioned or inferred from description
  4. Display the Mirror output as structured markdown with bold labels for each field (Name, Abstract, Claimed benefit, Estimated complexity, Dependencies), each on its own line. In YOLO mode, display and proceed automatically without pausing. In interactive mode, display and proceed (no user gate — Mirror is informational, not a confirmation step).
  5. Store the Mirror extraction as an in-memory workflow variable (`mirror_extraction`). This variable is passed to each subsequent SPAWN call's `feature_description` field. No file I/O is performed for the Mirror output — it exists only in workflow process context.

  ### Phase 1 — Strip Test
  6. SPAWN: @agents/sn-sanity-striptest.md
     MODEL: quality
     INPUT: {
       objective: "Evaluate feature necessity: {feature_name}",
       files_to_read: [".planning/ROADMAP.md", ".planning/REQUIREMENTS.md"],
       feature_description: "{mirror_extraction}",
       anti_pattern_catalog: "@specnode/references/anti-pattern-catalog.md"
     }
     AWAIT: STRIPTEST_COMPLETE | STRIPTEST_VETO

  7. BRANCH:
     - IF STRIPTEST_VETO: Create feature file from FEATURE-TEMPLATE.md format. Populate Phase 0 (Mirror) and Phase 1 (Strip Test) sections. Set verdict to KILLED, confidence to HIGH. Set Phases 2-4 to "**Status:** NOT REACHED". Write to `.planning/features/rejected/{date}-{slug}.md`. RETURN VERDICT(feature_name, "KILLED", "HIGH").
     - IF STRIPTEST_COMPLETE: continue to Phase 2.

  ### Phase 2 — Stress Test
  8. SPAWN: @agents/sn-sanity-linchpin.md
     MODEL: quality
     INPUT: {
       objective: "Evaluate feature feasibility: {feature_name}",
       files_to_read: [".planning/ROADMAP.md"],
       feature_description: "{mirror_extraction}",
       striptest_assessment: "{phase_1_output}",
       anti_pattern_catalog: "@specnode/references/anti-pattern-catalog.md"
     }
     AWAIT: LINCHPIN_COMPLETE | LINCHPIN_VETO

  9. BRANCH:
     - IF LINCHPIN_VETO: Create feature file from FEATURE-TEMPLATE.md format. Populate Phase 0 (Mirror), Phase 1 (Strip Test with StripTest assessment), and Phase 2 (Stress Test) sections. Set verdict to KILLED, confidence to HIGH. Set Phases 3-4 to "**Status:** NOT REACHED". Write to `.planning/features/rejected/{date}-{slug}.md`. RETURN VERDICT(feature_name, "KILLED", "HIGH").
     - IF LINCHPIN_COMPLETE: continue to Phase 3.

  ### Phase 3 — Price Test
  10. SPAWN: @agents/sn-sanity-roi.md
      MODEL: quality
      INPUT: {
        objective: "Evaluate feature economics: {feature_name}",
        files_to_read: [".planning/ROADMAP.md"],
        feature_description: "{mirror_extraction}",
        striptest_assessment: "{phase_1_output}",
        linchpin_assessment: "{phase_2_output}",
        anti_pattern_catalog: "@specnode/references/anti-pattern-catalog.md"
      }
      AWAIT: ROI_COMPLETE | ROI_VETO

  11. BRANCH:
      - IF ROI_VETO: Create feature file from FEATURE-TEMPLATE.md format. Populate Phases 0-3 with all completed assessments. Set verdict to KILLED, confidence to HIGH. Set Phase 4 to "**Status:** NOT REACHED". Write to `.planning/features/rejected/{date}-{slug}.md`. RETURN VERDICT(feature_name, "KILLED", "HIGH").
      - IF ROI_COMPLETE: continue to Phase 4.

  ### Phase 4 — Verdict
  12. SPAWN: @agents/sn-sanity-executioner.md
      MODEL: quality
      INPUT: {
        objective: "Produce final verdict for feature: {feature_name}",
        files_to_read: [".planning/ROADMAP.md"],
        feature_description: "{mirror_extraction}",
        striptest_assessment: "{phase_1_output}",
        linchpin_assessment: "{phase_2_output}",
        roi_assessment: "{phase_3_output}",
        anti_pattern_catalog: "@specnode/references/anti-pattern-catalog.md"
      }
      AWAIT: VERDICT_COMPLETE

  13. BRANCH on verdict:
      - SHIP NOW: Write feature file to `.planning/features/approved/`
      - SIMPLIFY: Write feature file to `.planning/features/approved/`
      - LATER: Write feature file to `.planning/features/rejected/`
      - KILLED: Write feature file to `.planning/features/rejected/`

  14. Display summary:
      ```
      ## Sanity Check Complete

      Feature: {feature_name}
      Verdict: {SHIP NOW | SIMPLIFY | LATER | KILLED}
      Confidence: {HIGH | MEDIUM | LOW}
      Anti-Patterns Flagged: {count}
      Complexity Saved: {estimate, if SIMPLIFY/KILLED}
      Time Saved: {estimate, if SIMPLIFY/KILLED}

      Tracking file: .planning/features/{approved|rejected}/{date}-{slug}.md
      ```
  <!-- Session Learning: Update — @specnode/references/session-learning.md -->
  <!-- After agent return, check findings against session-learnings.json patterns.
       If match: increment occurrences, update last_seen per SL-PATTERN-1.
       If new: add entry with occurrences=1.
       Write updated session-learnings.json. -->

</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, 'sanity-check', 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_NAME, 'running', agent_id)"
  ON_STEP_COMPLETE:  "emit(RUN_ID, STEP_NAME, 'complete', {phase_verdict})"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_NAME, 'failed', error_reason)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, 'sanity-check', 'complete', {verdict, confidence, phases_completed})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before step 6 SPAWN sn-sanity-striptest, step 8 SPAWN sn-sanity-linchpin, step 10 SPAWN sn-sanity-roi, step 12 SPAWN sn-sanity-executioner",
    payload: "{ agent_id, model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'sanity-check', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each SPAWN AWAIT resolution",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step or short-circuit on VETO, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after each sanity phase (1-4) completion",
    payload: "{ workflow: 'sanity-check', phase_step, completed_steps, verdict_so_far }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_FAILURE: {
    trigger: "Any agent spawn fails or returns unexpected result",
    action: "Create feature file from FEATURE-TEMPLATE.md format. Populate all completed phase sections with their assessments. Set uncompleted phases to '**Status:** NOT REACHED'. Set verdict to 'INCOMPLETE'. Set confidence to 'LOW'. Write to .planning/features/rejected/{date}-{slug}.md. RETURN PARTIAL(completed_phases, file_path).",
    rollback: "None — partial results are preserved for debugging."
  }

  EMPTY_INPUT: {
    trigger: "Feature description is empty or fewer than 10 words",
    action: "RETURN FAILED('mirror', 'Feature description too vague. Provide at least 10 words. Usage: /sn:sanity-check <feature-description>')",
    rollback: "None — no files created."
  }
</error_protocol>

## <success_criteria>
  - [ ] Phase 0 (Mirror) produces structured extraction from free-text input
  - [ ] Phases 1-3 spawn correct agents sequentially with cumulative context
  - [ ] VETO at any phase short-circuits pipeline with KILLED verdict and creates a feature file with completed assessments
  - [ ] Phase 4 produces one of: SHIP NOW, SIMPLIFY, LATER, KILLED
  - [ ] Feature tracking file written to correct directory (approved or rejected)
  - [ ] Feature file follows FEATURE-TEMPLATE.md format
  - [ ] Summary output includes verdict, confidence, anti-pattern count, and time saved
</success_criteria>