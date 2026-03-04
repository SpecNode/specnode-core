---
name: research-phase
version: 3.1.0
description: "Orchestrates standalone phase research via coordinator + parallel domain workers with monolithic fallback"
triggered-by: sn:phase:research
pulse: true
budget-sensitivity: standard
agents:
  - sn-research-coordinator
  - sn-phase-research-worker (implicit sub-agent)
  - sn-phase-researcher (fallback)
---

## <purpose>
  Produce a RESEARCH.md for a single phase when research is run independently (not as part of the plan-phase pipeline). This allows users to front-load research before planning, or re-run research with different parameters.

  v2.0.0: Researcher now receives CONTEXT.md constraints, phase requirement IDs, and produces confidence-tagged findings with tiered source attribution.

  v3.0.0: Research is now orchestrated by sn-research-coordinator which spawns 4 parallel domain workers (codebase-analyst, dependency-tracer, pattern-scout, external-researcher), enriched with prior lessons and risk-adaptive depth. Monolithic sn-phase-researcher is preserved as fallback.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (phase number, validated by command)",
    flags: [],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/PROJECT.md",
      "@.planning/ROADMAP.md",
      "@.planning/REQUIREMENTS.md",
      "@.planning/research/SUMMARY.md",
      "@.planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists)"
    ],
    inheritance: "Project constraints",
    phase_requirement_ids: "[REQ-XX, ...] extracted from REQUIREMENTS.md by command (optional)"
  }

  RETURNS: {
    success: "RESEARCH_COMPLETE",
    failure: "FAILED(research, reason) | BLOCKED(reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "CHECKPOINT(details)"
  }

  PRODUCES: [
    ".planning/phases/{N}-{slug}/{N}-RESEARCH.md (research_version: 3.0.0 from coordinator, 2.0.0 from fallback)"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md", "@.planning/REQUIREMENTS.md", "@.planning/ROADMAP.md"]
  PHASE:      ["@.planning/research/SUMMARY.md", "@.planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists)"]
  REFERENCES: []
  AGENTS:     ["@agents/sn-research-coordinator.md", "@agents/sn-phase-research-worker.md (implicit)", "@agents/sn-phase-researcher.md (fallback)"]
</context_load>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A.0 — Enrichment Pre-computation
  <!-- Condition: always (runs before coordinator spawn) -->
  <!-- These pre-computed values are passed in the coordinator's SPAWN INPUT -->

  0a. PRE_COMPUTE: LessonInjector.getRelevantLessons(phase_description, phase_tags)
      RESULT: prior_lessons_xml (string — may be empty if no lessons exist)
      ON_FAIL: prior_lessons_xml = "" (non-fatal — research proceeds without lessons)

  0b. PRE_COMPUTE: RiskCollector.collect(phase_number) → RiskScorer.compute(inputs)
      RESULT: risk_assessment (RiskAssessment object — serialized as structured data)
      ON_FAIL: risk_assessment = null (non-fatal — coordinator uses STANDARD depth for all workers)

  ### Phase A — Research
  <!-- Condition: always -->

  1. SPAWN: @agents/sn-research-coordinator.md
     MODEL: quality
     INPUT: {
       objective: "Research phase {N}: {phase_description}",
       files_to_read: [
         ".planning/PROJECT.md",
         ".planning/ROADMAP.md",
         ".planning/REQUIREMENTS.md",
         ".planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists)"
       ],
       constraints: "from inheritance",
       phase_description: "{from ROADMAP.md}",
       phase_requirement_ids: "[REQ-XX, ...] (if extracted by command, empty list otherwise)",
       prior_lessons_xml: "{from Phase A.0 step 0a}",
       risk_assessment: "{from Phase A.0 step 0b}",
       context_md_path: ".planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists, null otherwise)"
     }
     AWAIT: RESEARCH_COMPLETE | RESEARCH_FAILED

  2. BRANCH:
     - IF RESEARCH_COMPLETE: continue
     - IF RESEARCH_FAILED: continue to step 2b

  2b. FALLBACK_BRANCH:
      - IF RESEARCH_FAILED AND error_type == "SWARM_FAILED":
        SPAWN: @agents/sn-phase-researcher.md (monolithic fallback)
        MODEL: quality
        INPUT: {
          objective: "Research phase {N}: {phase_description}",
          files_to_read: [
            ".planning/PROJECT.md",
            ".planning/ROADMAP.md",
            ".planning/REQUIREMENTS.md",
            ".planning/phases/{N}-{slug}/{N}-CONTEXT.md (if exists)"
          ],
          constraints: "from inheritance",
          phase_description: "{from ROADMAP.md}",
          phase_requirement_ids: "[REQ-XX, ...] (if extracted by command, empty list otherwise)"
        }
        AWAIT: RESEARCH_COMPLETE | RESEARCH_FAILED
        NOTE: "Fallback produces RESEARCH.md following v2.0.0 template (without v3.0.0 enrichment sections). Fallback RESEARCH.md MUST set research_version: 2.0.0 in frontmatter."
      - IF RESEARCH_FAILED (from fallback): RETURN BLOCKED("Both coordinator and fallback researcher failed — {blocker}")
      - IF RESEARCH_COMPLETE (from fallback): continue

  ### Phase B — Review
  <!-- Condition: always -->

  3. PRESENT confidence breakdown from RESEARCH_COMPLETE return:
     ```
     | Area | Level | Reason |
     |------|-------|--------|
     | Codebase analysis | {level} | {why} |
     | Approach options | {level} | {why} |
     | Blockers | {level} | {why} |
     | External research | {level} | {why} |

     Open questions: {count}
     ```

  4. ASK_USER: "Research for phase {N} is complete. Review findings?"
     OPTIONS: [
       "Looks good" → RETURN RESEARCH_COMPLETE,
       "Re-research" → ITERATE Phase A,
       "Cancel" → delete RESEARCH.md, RETURN FAILED(research, "User cancelled")
     ]
  <!-- Session Learning: Update — @specnode/references/session-learning.md -->
  <!-- After agent return, check findings against session-learnings.json patterns.
       If match: increment occurrences, update last_seen per SL-PATTERN-1.
       If new: add entry with occurrences=1.
       Write updated session-learnings.json. -->

</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, 'research-phase', 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_NAME, 'running', agent_id)"
  ON_STEP_COMPLETE:  "emit(RUN_ID, STEP_NAME, 'complete', {research_version, confidence})"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_NAME, 'failed', error_reason)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, 'research-phase', 'complete', {approach_count, confidence_avg, fallback_used})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before step 1 SPAWN sn-research-coordinator (or step 2b SPAWN sn-phase-researcher fallback)",
    payload: "{ agent_id, model_tier: 'BEST_REASONING', input_context_tokens, workflow: 'research-phase', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after step 1 AWAIT resolution (or step 2b fallback AWAIT)",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after Phase A research, after Phase B review",
    payload: "{ workflow: 'research-phase', phase_step, completed_steps }",
    v3_action: "Orchestrator persists state for crash recovery"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Researcher returns RESEARCH_FAILED",
    action: "RETURN BLOCKED(reason)",
    rollback: "Delete incomplete RESEARCH.md"
  }
</error_protocol>

## <success_criteria>
  - [ ] {N}-RESEARCH.md exists with all sections from research template v3.0.0 (or v2.0.0 if fallback)
  - [ ] At least 2 approaches documented with per-approach confidence
  - [ ] Blockers classified as hard vs soft
  - [ ] All findings have confidence levels (HIGH/MEDIUM/LOW)
  - [ ] Sources use 3-tier hierarchy (Primary/Secondary/Tertiary)
  - [ ] If CONTEXT.md exists, user constraints section is first content section
  - [ ] Confidence breakdown presented to user before review
  - [ ] User reviewed findings
  - [ ] Return value matches declared RETURNS
  - [ ] Coordinator spawn includes pre-computed prior_lessons_xml and risk_assessment
  - [ ] Fallback to monolithic researcher is explicitly branched on SWARM_FAILED
  - [ ] RESEARCH.md frontmatter includes research_version field
</success_criteria>
