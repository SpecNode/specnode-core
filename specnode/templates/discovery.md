---
name: discovery
version: 1.0.0
description: "Lightweight library/option research — evaluates options, recommends a choice with confidence level"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-DISCOVERY.md"
produced-by:
  - agent: "sn-todo-research command"
    when: "During todo research — when a todo needs option evaluation before planning"
consumed-by:
  - agent: "user"
    reads: "Recommendation, confidence level — to approve or override the suggested option"
  - agent: "sn-planner"
    reads: "Selected option, external references — to inform plan construction with the chosen approach"
---

## <purpose>
  Captures lightweight option evaluation for a specific technical decision. Unlike
  the full RESEARCH.md (which analyzes the entire phase problem space), DISCOVERY.md
  answers a single question: "Which option should we pick and why?" Without this
  artifact, option evaluation happens in the planner's head with no audit trail,
  and the user cannot review or override the choice before it becomes a plan.
</purpose>

## <scaffold>
  # Discovery: {research_question_short}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: COMPLETE
  > Produced by: sn-todo-research

  ## Research Question
  <!-- The specific question this discovery answers.
       Format: a single question sentence.
       Must be answerable with a concrete choice, not open-ended.
       Example: "Which HTTP client library should we use for OAuth token exchange?"
       NOT: "How should we handle authentication?" (too broad — use RESEARCH.md). -->

  ## Options Evaluated
  <!-- Table comparing all options considered.
       Format:
       | Option | Pros | Cons | Confidence |
       |--------|------|------|------------|
       | {name} | {pros} | {cons} | {1-5} |

       Confidence scale:
       1 = barely viable, major unknowns
       2 = possible but risky
       3 = reasonable choice, some caveats
       4 = strong choice, minor caveats
       5 = obvious best fit, no meaningful downsides

       Minimum: 2 options. Maximum: 5 (more than 5 means the question is too broad).
       Each option must have at least 1 pro and 1 con — nothing is perfect. -->

  ## Recommendation
  <!-- The selected option with rationale.
       Format: "{option_name} — {1-2 sentence rationale referencing specific pros/cons from table}"
       Must reference the table above — not introduce new reasoning.
       If no option is clearly best, state which tradeoff drove the choice. -->

  ## Confidence Level
  <!-- Overall confidence in the recommendation.
       Format: "{HIGH|MEDIUM|LOW} — {explanation}"
       HIGH = strong evidence, low risk, clear winner in the table.
       MEDIUM = reasonable choice but alternatives are close; user should review.
       LOW = insufficient data or all options have significant downsides; user MUST review.
       If LOW, the Open Questions section in CONTEXT.md should capture what's missing. -->

  ## External References
  <!-- Links to documentation, benchmarks, examples, or discussions consulted.
       Format: bulleted list with URL and one-line description.
       Each: "- [{title}]({url}) — {what was learned from this source}"
       Only include sources actually consulted during evaluation.
       If none, write "None — evaluation was based on codebase analysis and prior experience." -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-DISCOVERY.md`
  - [ ] All 5 section headers are present (Research Question through External References)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Research Question is a single question sentence (ends with ?)
  - [ ] Options Evaluated table has at least 2 rows with pros, cons, and confidence scores
  - [ ] Recommendation references a specific option from the table
  - [ ] Confidence Level uses the HIGH/MEDIUM/LOW scale with explanation
</completeness>

## <quality_signals>
  ### Options Evaluated
  GOOD: "| undici (Node built-in) | Zero dependencies, Node-native, HTTP/2 support | API is lower-level than axios, less community middleware | 4 |
        | axios | Familiar API, interceptors, wide ecosystem | 45KB bundle, one more dependency, no HTTP/2 | 3 |
        | node-fetch | Fetch API parity, lightweight | Maintenance uncertain post-Node 18 native fetch | 2 |"
  BAD: "| Library A | Good | Bad | 3 |
        | Library B | Also good | Also bad | 3 |"
  WHY: "The user and planner need enough detail to evaluate whether the recommendation
        is sound. Generic pros/cons provide no basis for agreement or disagreement."

  ### Recommendation
  GOOD: "undici — Zero-dependency HTTP client native to Node, which aligns with the
        locked decision to minimize new npm packages. HTTP/2 support future-proofs
        the OAuth flow. The lower-level API is acceptable since we only need
        POST for token exchange (not complex request chains)."
  BAD: "Library A seems like the best choice."
  WHY: "The recommendation must be traceable back to the evaluation table and any
        locked decisions from CONTEXT.md. Without rationale, the user cannot assess
        whether the recommendation accounts for their constraints."

  ### Confidence Level
  GOOD: "HIGH — undici scored 4/5 in evaluation, the only con (lower-level API) is
        mitigated by our narrow use case (single POST endpoint). No competing option
        scored above 3."
  BAD: "MEDIUM — seems fine."
  WHY: "Confidence level determines whether the user needs to actively review.
        LOW confidence without explanation wastes user time; HIGH confidence
        without justification breeds false trust."
</quality_signals>
