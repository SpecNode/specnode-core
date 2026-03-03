---
name: project
version: 1.0.0
description: "Root context document — project identity, problem, architecture, constraints"
type: project
output-path: ".planning/PROJECT.md"
produced-by:
  - agent: "sn:project:new"
    when: "During project initialization after deep research completes"
consumed-by:
  - agent: "sn-phase-researcher"
    reads: "Problem statement, constraints, tech stack — to scope phase research"
  - agent: "sn-planner"
    reads: "Architecture, constraints, success metrics — to align plans with project goals"
  - agent: "sn-plan-checker"
    reads: "Constraints — to verify plans don't violate project-level rules"
  - agent: "sn-verifier"
    reads: "Success metrics — to validate phase output against project goals"
  - agent: "user"
    reads: "Full document — the single source of truth for what this project is"
---

## <purpose>
  The root context document for the entire project. Every agent, command, and
  workflow reads PROJECT.md to understand what the project is, what constraints
  govern it, and what success looks like. Without it, agents have no grounding —
  plans would be written in a vacuum with no architectural constraints, no tech
  stack awareness, and no success criteria to validate against.
</purpose>

## <scaffold>
  # {project_name}

  > Created: {YYYY-MM-DD}
  > Last updated: {YYYY-MM-DD}
  > Status: ACTIVE
  > Produced by: sn:project:new

  ## Project Identity
  <!-- One paragraph: what this project is, who it's for, what problem it solves.
       Written for someone who has never seen the codebase.
       Avoid marketing language — state facts. -->

  ## Problem Statement
  <!-- What specific problem does this project solve?
       Format: 2-3 paragraphs.
       Include: who experiences the problem, what the current state is,
       what the desired state is, why existing solutions fall short.
       Do NOT describe the solution here — that's Architecture. -->

  ## Core Value Proposition
  <!-- One sentence that completes: "This project exists because ___."
       This is the immutable anchor — if a feature doesn't serve this,
       it doesn't belong. -->

  ## Architecture Overview
  <!-- High-level system design.
       Include: major components, how they connect, data flow direction.
       Format: numbered list of components with one-line descriptions,
       followed by a data flow summary.
       Reference specific directories (e.g., "src/core/execution/").
       Do NOT include implementation details — keep at component level. -->

  ## Tech Stack
  <!-- Concrete technology choices.
       Format: table with columns: Category | Technology | Version | Why.
       Categories: Language, Runtime, Database, Key Libraries, Build Tools.
       Every entry must have a "Why" — no technology without justification. -->

  ## Constraints
  <!-- Non-negotiable rules that all phases must obey.
       Format: numbered list with rule IDs (e.g., C-01, C-02).
       Each constraint has: ID, rule statement, rationale.
       These are inherited by every phase via Constraint Inheritance.
       Minimum: 3 constraints. -->

  ## Success Metrics
  <!-- How do we know the project is working?
       Format: numbered list with metric IDs (e.g., SM-01, SM-02).
       Each metric has: ID, metric name, target value, measurement method.
       Must be measurable — "fast" is not a metric, "p95 response < 200ms" is.
       Minimum: 3 metrics. -->

  ## Scope Boundaries
  <!-- What this project explicitly does NOT do.
       Format: bulleted list of out-of-scope items.
       Each item: "{thing} — {why it's out of scope}".
       Prevents scope creep by making exclusions explicit. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/PROJECT.md`
  - [ ] All 8 section headers are present (Project Identity through Scope Boundaries)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Core Value Proposition is a single sentence
  - [ ] Constraints section has at least 3 entries with rule IDs (C-01, C-02, ...)
  - [ ] Success Metrics section has at least 3 entries with metric IDs (SM-01, SM-02, ...)
  - [ ] Tech Stack uses table format with Category, Technology, Version, Why columns
  - [ ] Scope Boundaries contains at least 2 explicit exclusions
</completeness>

## <quality_signals>
  ### Problem Statement
  GOOD: "Developers using AI code generators spend 40-60% of their time babysitting
        LLM outputs — re-prompting on failures, manually validating generated code,
        and debugging hallucinated imports. The current state requires a human in
        every loop iteration. The desired state: spec in, validated code out, zero
        manual intervention."
  BAD: "This project helps developers write better code with AI."
  WHY: "The planner needs a concrete problem to decompose into phases. Vague problem
        statements produce vague plans that solve nothing specific."

  ### Constraints
  GOOD: "C-01: No auto-rollback on validation failure — use HITL gate instead.
        Rationale: Automated rollback removes user agency and can discard
        intentional changes the validator doesn't understand."
  BAD: "The system should be safe and not delete user code."
  WHY: "Constraints with IDs become citable rules. Agents can reference C-01 in
        plans and the plan-checker can verify compliance. Vague guidelines are
        unenforceable."

  ### Success Metrics
  GOOD: "SM-01: Zero-touch execution — a generated plan runs to completion without
        human intervention in >80% of cases. Measured by: (completed_runs / total_runs)
        over 50-run sample."
  BAD: "The tool should work most of the time."
  WHY: "Measurable metrics let the verifier produce pass/fail verdicts. Unmeasurable
        goals produce 'looks good to me' verifications that catch nothing."
</quality_signals>
