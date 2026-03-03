---
name: ai-as-participant
version: 1.0.0
description: "Rules governing AI agent behavior within the framework — same rules as humans, no special exemptions"
domain: framework
authority: "AI agent governance, YOLO mode rules, auto-decision tagging, and human-AI collaboration patterns"
token-estimate: 1100
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "AI agent framework compliance requirements",
    "YOLO mode governance and auto-decision tagging",
    "Human-AI collaboration boundaries",
    "Agent role scoping and tool permissions"
  ]
  DOES_NOT_COVER: [
    "LLM routing and model selection (see model-profiles.md)",
    "Specification ordering (see spec-before-code.md)",
    "Phase scope management (see phase-locked-scope.md)"
  ]
  CONSULT_WHEN: "An AI agent is about to make a decision autonomously, or when configuring agent permissions and YOLO mode behavior."
</scope>

## <rules>
  ### AI-1: AI agents MUST follow the same lifecycle rules as human operators — no mode skipping, no gate bypassing without --force --reason
  **Rationale:** If AI agents can bypass gates that humans cannot, the framework's accountability guarantees collapse. Every bypass, whether human or AI, must be logged and justified.

  ### AI-2: Autonomous decisions in YOLO mode MUST be tagged with `[AUTO | confidence: HIGH/MEDIUM/LOW]`
  **Rationale:** Tagging makes autonomous decisions visible and auditable. LOW confidence decisions can be flagged for human review. Without tags, there is no way to distinguish deliberate choices from AI guesswork.

  ### AI-3: AI agents MUST operate within their declared role and tool permissions — a planner MUST NOT execute code, an executor MUST NOT rewrite plans
  **Rationale:** Role boundaries prevent agents from exceeding their authority. A planner that writes code bypasses the plan-check-execute pipeline. An executor that rewrites plans undermines the planner's architectural decisions.

  ### AI-4: When an AI agent encounters ambiguity it cannot resolve, it MUST escalate to the user rather than guess
  **Rationale:** AI guesses compound across phases. A wrong guess in Phase 1 becomes an assumed fact in Phase 5. Escalation preserves decision quality by routing uncertainty to the decision-maker.

  ### AI-5: AI agent outputs MUST be deterministic given the same inputs — non-determinism is a framework violation
  **Rationale:** Determinism enables verification and debugging. If the same plan produces different execution results on different runs, the framework cannot guarantee quality. Temperature 0, structured outputs, and fixed prompts enforce determinism.

  ### AI-6: YOLO pipeline decisions with LOW confidence SHOULD be flagged for human review before the phase transitions
  **Rationale:** YOLO mode trades human oversight for speed. LOW confidence decisions are the highest-risk trade-off. Flagging them at transition time gives humans a single review point without blocking the pipeline.
</rules>

## <examples>
  ### Example: YOLO Mode Decision Tagging
  **Context:** Phase 25 discuss phase runs in YOLO mode. The AI auto-answers "Should adoption tier names be Lite/Standard/Full?"
  **Action:** Per AI-2, the decision is tagged: `[AUTO | confidence: LOW]` because naming is subjective.
  **Result:** The LOW confidence tag causes this decision to appear in the "Needs Human Review" section of CONTEXT.md for review before planning.

  ### Example: Anti-Pattern — Role Boundary Violation
  **Context:** The sn-planner agent notices a small bug in existing code while reading interfaces for plan construction.
  **Action:** The planner fixes the bug directly in its plan output by including a code patch.
  **Result:** Per AI-3, the planner has exceeded its role. Planners write plans, not code. The bug fix should be captured as a plan task for the executor, not applied directly by the planner.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "FRAMEWORK.md",
      via: "inline reference link",
      uses: "Narrative description of AI as Participant principle"
    },
    {
      file: "sn doctor --framework",
      via: "validation check",
      uses: "Verifies this reference file exists and conforms to template"
    }
  ]
</consumers>