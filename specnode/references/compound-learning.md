---
name: compound-learning
version: 1.0.0
description: "Rules governing lesson extraction, injection into future planning, and estimation calibration"
domain: framework
authority: "Compound learning philosophy, lesson lifecycle, estimation accuracy tracking, and knowledge accumulation patterns"
token-estimate: 1100
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Post-phase lesson extraction and categorization",
    "Lesson injection into future planning",
    "Estimation calibration tracking",
    "Knowledge accumulation across phases"
  ]
  DOES_NOT_COVER: [
    "Verification patterns (see verification-patterns.md)",
    "Phase lifecycle modes (see FRAMEWORK.md Lifecycle section)",
    "AI agent memory and context (see ai-as-participant.md)"
  ]
  CONSULT_WHEN: "A workflow extracts lessons from completed phases, injects prior lessons into planning, or tracks estimation accuracy."
</scope>

## <rules>
  ### LEARN-1: Every phase that reaches RETROSPECTED mode MUST generate a LESSONS.md capturing categorized findings
  **Rationale:** Lessons not captured at retrospection are lost. Future phases repeat the same mistakes because the system has no memory of what went wrong.

  ### LEARN-2: Lessons MUST be categorized as process, technical, or estimation — with severity (critical, important, minor)
  **Rationale:** Categories enable targeted querying. A planner researching a technical domain needs technical lessons, not process observations. Severity ensures critical lessons surface first.

  ### LEARN-3: Phase research SHOULD inject the top-N most relevant lessons from prior phases into the research document
  **Rationale:** Injected lessons prevent repeated mistakes. A phase that ignores a critical lesson from a prior phase is likely to reproduce the failure.

  ### LEARN-4: Estimation calibration MUST track predicted vs actual for plan count, file count, budget, and duration per phase
  **Rationale:** Without calibration data, estimation never improves. Tracking predicted vs actual creates a feedback loop where future estimates are grounded in historical accuracy.

  ### LEARN-5: Compound learning MUST NOT expand the scope of the current phase — lessons inform, they do not authorize new work
  **Rationale:** A lesson suggesting "we should also add X" is valuable for future planning but violates phase-locked scope if acted on immediately. Capture as a todo, not as a new task.

  ### LEARN-6: Lessons SHOULD be stored in a queryable format (SQLite table) so automated injection can filter by relevance
  **Rationale:** Markdown-only lessons require full-text search or manual reading. Structured storage enables dimension-based filtering (phase, category, severity, tags) for precise injection.
</rules>

## <examples>
  ### Example: Lesson Injection During Research
  **Context:** Phase 22 (Risk Gate) is being researched. Phase 20 had a critical lesson: "PriorityScorer effort/risk dimensions use inverted scoring (10 - rawScore)."
  **Action:** Per LEARN-3, the researcher queries phase_lessons for tags matching "scoring" and "risk". The inverted scoring lesson surfaces and is included in RESEARCH.md under "Prior Lessons."
  **Result:** The Phase 22 planner avoids repeating the scoring inversion bug.

  ### Example: Anti-Pattern — Scope Expansion from Lessons
  **Context:** During Phase 25 planning, a lesson from Phase 24 suggests "LifecycleManager should support custom mode definitions."
  **Action:** Per LEARN-5, this lesson is captured as a todo for future consideration. It does NOT become a Phase 25 task because Phase 25's scope is documentation, not lifecycle extension.
  **Result:** Phase-locked scope is preserved. The idea is not lost (it's a todo) but does not expand Phase 25.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "FRAMEWORK.md",
      via: "inline reference link",
      uses: "Narrative description of Compound Learning principle"
    },
    {
      file: "sn doctor --framework",
      via: "validation check",
      uses: "Verifies this reference file exists and conforms to template"
    }
  ]
</consumers>