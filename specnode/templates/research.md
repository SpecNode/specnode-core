# SN Research Template

> Version: 3.0.0
> Status: LOCKED
> Purpose: Standard structure for all `{N}-RESEARCH.md` phase research documents.
> Definition: Phase research findings — codebase analysis, approach options, blockers, confidence-tagged sources, and recommendations with parallel worker attribution and depth scoring.

---

```markdown
---
name: research
version: 3.0.0
research_version: "{3.0.0|2.0.0}"
description: "Phase research findings — codebase analysis, approach options, blockers, and recommendations with parallel worker attribution and depth scoring"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-RESEARCH.md"
produced-by:
  - agent: "sn-research-coordinator"
    when: "During plan-phase workflow Phase A (Research), or standalone via sn:phase:research (primary)"
  - agent: "sn-phase-researcher"
    when: "Fallback when sn-research-coordinator returns SWARM_FAILED"
consumed-by:
  - agent: "sn-planner"
    reads: "User constraints, recommended approach, blockers, codebase patterns, don't-hand-roll — to inform plan construction"
  - agent: "sn-plan-checker"
    reads: "Research findings, confidence levels, sources — to cross-reference against plan claims"
  - agent: "user"
    reads: "Full document — to review research quality before approving plan"
---
```

## <purpose>
  Captures everything discovered about a phase's problem space before
  planning begins. This is the fact base that the planner builds on —
  if the research is shallow, the plan will be wrong. A good RESEARCH.md
  means the planner doesn't have to guess.

  Every finding is tagged with a confidence level (HIGH/MEDIUM/LOW) based on
  source quality so the planner knows what to trust and what to validate.

  v3.0.0 adds worker attribution, cross-validation notes, prior lesson integration,
  and research depth scoring for multi-worker research production. All v2.0.0
  sections and structure preserved.
</purpose>

## <scaffold>

  ```markdown
  # Phase {N} Research: {phase_name}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: COMPLETE
  > Researcher: sn-phase-researcher
  > Domain: {primary technology/problem domain}
  > Confidence: {HIGH/MEDIUM/LOW}
  ```

  ### Conditional: User Constraints
  <!-- MANDATORY when {N}-CONTEXT.md exists in phase directory.
       OMIT entirely when no CONTEXT.md exists.
       Must be the FIRST content section when present. -->

  ```markdown
  <user_constraints>
  ## User Constraints (from CONTEXT.md)

  ### Locked Decisions
  {Copy verbatim from CONTEXT.md ## Decisions}

  ### Claude's Discretion
  {Copy verbatim from CONTEXT.md ## Claude's Discretion}

  ### Deferred Ideas (OUT OF SCOPE)
  {Copy verbatim from CONTEXT.md ## Deferred Ideas}
  </user_constraints>
  ```

  ### Conditional: Phase Requirements
  <!-- MANDATORY when phase_requirement_ids are provided in SPAWN INPUT.
       OMIT entirely when no requirement IDs are provided. -->

  ```markdown
  <phase_requirements>
  ## Phase Requirements

  | ID | Description | Research Support |
  |----|-------------|-----------------|
  | {REQ-ID} | {from REQUIREMENTS.md} | {which research findings enable implementation} |
  </phase_requirements>
  ```

  ### Conditional: Prior Lessons
  <!-- MANDATORY when prior_lessons_xml is non-empty in coordinator input.
       OMIT entirely when no lessons are available or when produced by monolithic fallback.
       Inserted AFTER Phase Requirements, BEFORE Executive Summary. -->

  ```markdown
  ## Prior Lessons
  <!-- Lessons from prior phases injected by LessonInjector.
       Each lesson includes phase number, category, severity, and content.
       Workers reference these where relevant to their domain findings. -->

  | Phase | Category | Severity | Lesson |
  |-------|----------|----------|--------|
  | {phase_number} | {category} | {severity} | {content summary} |

  **Lessons referenced in findings:** {count} of {total}
  ```

  ### Core Sections

  ```markdown
  ## Executive Summary
  <!-- 3-5 sentences covering: what was investigated, what was found,
       what approach is recommended. Written LAST after all other sections.
       This is what a time-pressed reader skims. -->

  ## Codebase Analysis
  <!-- What exists today that's relevant to this phase.
       Include: file paths, function signatures, existing patterns,
       data structures, dependencies. Be specific — "src/lib/auth.ts
       exports verifyToken(token: string): Promise<Claims> (line 42)"
       not "there's an auth module."
       Minimum: 5 concrete findings with file paths. -->

  ## Approach Options

  ### Approach A: {name}
  - **Description:** {what this approach does}
  - **Pros:** {list}
  - **Cons:** {list}
  - **Complexity:** trivial | small | medium | large
  - **Risk:** {specific risks}
  - **Confidence:** {HIGH/MEDIUM/LOW} — {reason}

  ### Approach B: {name}
  - **Description:** {what this approach does}
  - **Pros:** {list}
  - **Cons:** {list}
  - **Complexity:** trivial | small | medium | large
  - **Risk:** {specific risks}
  - **Confidence:** {HIGH/MEDIUM/LOW} — {reason}

  ### Alternatives Considered
  | Instead of | Could Use | Tradeoff |
  |------------|-----------|----------|
  | {standard} | {alternative} | {when alternative makes sense} |

  <!-- Always include at least 2 approach options. Never present only one.
       Per-approach confidence indicates how well-sourced the option is. -->

  ## Recommended Approach
  <!-- Which approach to use and WHY. Must reference specific findings
       from Codebase Analysis that justify the choice. If the recommendation
       has caveats, state them. -->

  ## Blockers & Risks

  ### Hard Blockers (stop execution)
  <!-- Cannot proceed without resolution. Numbered list.
       Example: "1. jsonwebtoken@9.0.0 has CVE-2023-XXXX — must upgrade to 9.0.2+" -->

  ### Soft Blockers (workaround exists)
  <!-- Can proceed but with increased risk. Numbered list.
       Example: "1. No test coverage for auth module — changes are high-risk without tests" -->

  ### Anti-Patterns to Avoid
  <!-- Patterns that look reasonable but lead to problems in this domain.
       Example: "- **Rolling your own JWT validation:** Edge cases around clock skew,
       key rotation, and algorithm confusion make hand-rolled validation dangerous.
       Use the library's built-in verify()." -->

  ## Don't Hand-Roll
  <!-- Solutions that exist for deceptively complex problems.
       OMIT this section if no external libraries/solutions are relevant. -->

  | Problem | Don't Build | Use Instead | Why |
  |---------|-------------|-------------|-----|
  | {problem} | {what you'd build} | {existing solution} | {edge cases, complexity} |

  ## Common Pitfalls

  ### Pitfall 1: {Name}
  - **What goes wrong:** {description}
  - **Why it happens:** {root cause}
  - **How to avoid:** {prevention strategy}
  - **Warning signs:** {how to detect early}

  <!-- Document pitfalls discovered during research. These feed into
       the planner's verification steps and the checker's audit. -->

  ## Cross-Validation Notes
  <!-- CONDITIONAL: MANDATORY when research is produced by sn-research-coordinator (multi-worker).
       OMIT entirely when produced by monolithic sn-phase-researcher fallback.
       Documents how the coordinator reconciled findings across workers. -->

  ### Agreements
  <!-- Findings confirmed by 2+ workers — confidence bumped to HIGH. -->

  ### Contradictions Resolved
  <!-- Findings where workers disagreed — resolution method and evidence cited. -->

  ### Confidence Adjustments
  <!-- Findings where cross-validation changed the confidence level. -->

  ## Open Questions
  <!-- Anything that needs user input or further investigation.
       Format: numbered list with suggested default answer.
       If no open questions, write "None — research is self-contained." -->

  ## Validation Architecture
  <!-- CONDITIONAL: Include only if the phase involves testable behavior.
       OMIT entirely for documentation-only or configuration phases. -->

  ### Test Framework
  | Property | Value |
  |----------|-------|
  | Framework | {name + version} |
  | Quick run | `{command}` |
  | Full suite | `{command}` |

  ### Phase Requirements → Test Map
  | Req ID | Behavior | Test Type | Command | Exists? |
  |--------|----------|-----------|---------|---------|
  | REQ-XX | {behavior} | unit/integration/e2e | `{command}` | yes/no |

  ### Gaps
  <!-- Missing test files, framework config, or fixtures needed before implementation.
       If none: "None — existing test infrastructure covers all phase requirements." -->

  ## Sources

  ### Primary (HIGH confidence)
  - {Official docs URL} — {what was checked}
  - {Codebase file path} — {what was found}

  ### Secondary (MEDIUM confidence)
  - {WebSearch result verified against official source}

  ### Tertiary (LOW confidence)
  - {WebSearch only, single source — marked for validation}

  <!-- If no external sources consulted:
       "None — research was codebase-internal." under Primary,
       and omit Secondary/Tertiary. -->

  ## Metadata

  **Confidence breakdown:**
  - Codebase analysis: {level} — {reason}
  - Approach options: {level} — {reason}
  - Blockers: {level} — {reason}
  - External research: {level} — {reason}

  **Research date:** {YYYY-MM-DD}

  **Worker Attribution:**
  <!-- CONDITIONAL: Only when produced by sn-research-coordinator -->
  | Finding | Source Worker | Confidence |
  |---------|-------------|------------|
  | {finding_reference} | {codebase-analyst|dependency-tracer|pattern-scout|external-researcher} | {HIGH|MEDIUM|LOW} |

  **Research Depth Score:** {1-10}
  <!-- Formula: 30% finding count + 20% source diversity + 30% risk dimension coverage + 20% lesson integration -->

  **Risk-Adaptive Allocation:**
  | Worker | Depth Level | Mapped Dimensions |
  |--------|-------------|-------------------|
  | codebase-analyst | {DEEP|STANDARD|LIGHT} | scope_complexity, blast_radius |
  | dependency-tracer | {DEEP|STANDARD|LIGHT} | dependency_readiness |
  | pattern-scout | {DEEP|STANDARD|LIGHT} | coverage_gap, historical_risk |
  | external-researcher | {DEEP|STANDARD|LIGHT} | (default STANDARD) |
  ```

</scaffold>

## <section_reference>

  | # | Section | Condition | Consumer |
  |---|---------|-----------|----------|
  | — | Frontmatter (incl. research_version) | Always | All |
  | 1 | User Constraints | CONTEXT.md exists | sn-planner (MUST honor) |
  | 2 | Phase Requirements | Requirement IDs provided | sn-planner (maps to tasks) |
  | 2.5 | Prior Lessons | Coordinator + lessons available | sn-planner (context), sn-plan-checker |
  | 3 | Executive Summary | Always | User, sn-plan-checker |
  | 4 | Codebase Analysis | Always | sn-planner (task targets) |
  | 5 | Approach Options | Always (min 2) | sn-planner (selects approach) |
  | 6 | Recommended Approach | Always | sn-planner (default choice) |
  | 7 | Blockers & Risks | Always | sn-planner (wave ordering), sn-plan-checker |
  | 8 | Don't Hand-Roll | External deps relevant | sn-planner (prevents custom solutions) |
  | 9 | Common Pitfalls | Always | sn-planner (verification steps), sn-plan-checker |
  | 9.5 | Cross-Validation Notes | Coordinator (multi-worker) | sn-plan-checker, audit trail |
  | 10 | Open Questions | Always | User (decision needed) |
  | 11 | Validation Architecture | Testable behavior | sn-planner (Wave 0 tasks) |
  | 12 | Sources | Always | sn-plan-checker (verifies claims) |
  | 13 | Metadata (+ Worker Attribution, Depth Score, Risk-Adaptive Allocation) | Always | Audit trail |

</section_reference>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-RESEARCH.md`
  - [ ] Frontmatter includes Domain and Confidence fields
  - [ ] If CONTEXT.md exists: `<user_constraints>` is the first content section
  - [ ] If requirement IDs provided: `<phase_requirements>` table maps all IDs
  - [ ] Executive Summary is 3-5 sentences (not a single line, not a wall of text)
  - [ ] Codebase Analysis contains at least 5 findings with file paths
  - [ ] Approach Options contains at least 2 approaches with pros/cons and per-approach confidence
  - [ ] Recommended Approach references specific findings from Codebase Analysis
  - [ ] Blockers & Risks distinguishes hard blockers from soft blockers
  - [ ] Common Pitfalls includes root cause and prevention for each
  - [ ] All findings have confidence levels (HIGH/MEDIUM/LOW)
  - [ ] Sources section uses 3-tier hierarchy (Primary/Secondary/Tertiary)
  - [ ] Metadata includes per-area confidence breakdown
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] If produced by coordinator: Prior Lessons section present (when lessons available)
  - [ ] If produced by coordinator: Cross-Validation Notes section present with Agreements, Contradictions, Adjustments
  - [ ] If produced by coordinator: Metadata includes Worker Attribution table, Depth Score, and Risk-Adaptive Allocation table
</completeness>

## <quality_signals>
  ### Codebase Analysis
  GOOD: "src/lib/auth/jwt.ts exports `verifyToken(token: string): Promise<Claims>` (line 42).
         Uses jsonwebtoken@9.0.0. Token expiry is hardcoded to 24h (line 58). No refresh
         token support. Called by middleware in src/middleware/auth.ts:requireAuth()."
  BAD: "There is an authentication module that handles JWT tokens."
  WHY: "The planner needs specific file paths, function signatures, and implementation
        details to write precise task instructions. Vague summaries force the planner to guess."

  ### Approach Options
  GOOD: "Approach A: Extend existing JWT handler. Adds refresh token support to jwt.ts.
         Pros: minimal new files, reuses existing verify logic. Cons: jwt.ts is already
         180 lines, adding refresh may violate SRP. Complexity: medium.
         Confidence: HIGH — verified against jsonwebtoken Context7 docs."
  BAD: "We could either extend the existing code or rewrite it."
  WHY: "The planner needs enough detail to decompose the approach into tasks. A one-line
        option description doesn't provide that. Per-approach confidence tells the planner
        how much to trust each option."

  ### Blockers & Risks
  GOOD: "### Hard Blockers
         1. jsonwebtoken@9.0.0 has a known vulnerability (CVE-2023-XXXX).
            Must upgrade to 9.0.2+ before adding refresh token support.
         ### Soft Blockers
         1. No existing test coverage for auth module — changes are high-risk
            without adding tests first."
  BAD: "There might be some security concerns."
  WHY: "Vague risks are impossible to plan around. Hard/soft classification tells the
        planner what MUST be resolved in Wave 0 vs what can be mitigated during execution."

  ### Sources
  GOOD: "### Primary (HIGH confidence)
         - https://github.com/auth0/node-jsonwebtoken#readme — verified verify() API
         - src/lib/auth/jwt.ts — current implementation read at line level
         ### Tertiary (LOW confidence)
         - Blog post on refresh token rotation — single source, needs validation"
  BAD: "## External References
        - jsonwebtoken docs"
  WHY: "Tiered sources let the plan-checker distinguish verified facts from claims
        that need validation. A flat reference list hides confidence gaps."
</quality_signals>
