---
name: sn:phase-assess-plan
cli: sn phase assess-plan
version: 2.0.0
description: Red-team audit phase plans and produce hardened plan
scope: PHASE
argument-hint: "<phase-number>"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
---

## <intent>
  Subject a phase's plan to adversarial scrutiny before execution. Find every
  assumption, phantom dependency, vague instruction, and security hole — then
  produce a hardened plan that addresses every finding. The executor should
  receive a plan that has survived its worst-case audit.
</intent>

## <capability>
  ROLE: AUDITOR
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
    "@specnode/workflows/assess-plan.md"
  ]
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/verification-patterns.md"
  ]
  <!-- v2.0: Audit checks are now implemented by sn-red-teamer agent
       via assess-plan.md workflow. The command delegates to the workflow
       and handles output formatting (PLAN-AUDIT.md + HARDENED-PLAN.md). -->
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
     If no phase number: "Usage: `/sn:phase-assess-plan <number>`" — exit.

  2. Discover phase plans:
     ```bash
     ls .planning/phases/{N}-*/{N}-*-PLAN.md 2>/dev/null   # multi-plan: 15-01-PLAN.md, 15-02-PLAN.md, ...
     ls .planning/phases/{N}-*/{N}-PLAN.md 2>/dev/null      # single-plan fallback
     ```
     If multi-plan files found (e.g., {N}-01-PLAN.md, {N}-02-PLAN.md): read ALL, audit as a set.
     If only {N}-PLAN.md: audit single plan (existing behavior).
     If neither: "No plan for phase {N}. Run `/sn:phase-plan {N}` first." — exit.

  3. Read all phase artifacts:
     - All discovered plan files — the plan(s) to audit
     - `{N}-RESEARCH.md` — the research the plan was built from (if exists)
     - `{N}-CONTEXT.md` — user context from discussion (if exists)
     - `.planning/PROJECT.md` — project-level constraints
     - `.planning/REQUIREMENTS.md` — milestone requirements

  ### Frozen Steps — The 6-Check Red-Team Audit
  <!-- Steps 4-8.5 (the 6 audit checks) are implemented by sn-red-teamer agent
       via @specnode/workflows/assess-plan.md. The command reads the agent's
       structured findings and produces PLAN-AUDIT.md and HARDENED-PLAN.md.
       The checks below document the framework for reference. -->

  4. **Check 1 — Cross-Reference (Impossible Promises):**
     Compare every claim in PLAN.md against RESEARCH.md.
     For each plan step, verify:
     - Does the research confirm this capability exists?
     - Does the research mention limitations the plan ignores?
     - Does the plan assume APIs, libraries, or features the research didn't validate?
     Output: list of "Impossible Promises" where plan assumes capabilities
     research proved are missing or restricted.
     Severity per finding: CRITICAL | MAJOR | MINOR.

  5. **Check 2 — Fragility Scan (Phantom Dependencies):**
     For every file path, endpoint, state variable, or external resource
     referenced in PLAN.md:
     - Verify it exists in the codebase right now (for files):
       ```bash
       test -f "{path}" && echo "exists" || echo "PHANTOM"
       ```
     - For endpoints: check if route is defined
     - For state: check if the variable/config is initialized
     - For external resources: check if dependency is in package manifest
     Output: list of "Phantom Dependencies" — things the plan assumes exist
     but are not yet defined.
     Severity per finding: CRITICAL | MAJOR | MINOR.

  6. **Check 3 — Logic Stress-Test:**
     Analyze the plan for:
     - **Race conditions:** parallel tasks that modify the same files or state
     - **Security vulnerabilities:** user input handling, auth gaps, injection points
     - **Performance bottlenecks:** O(n^2) loops, unbounded queries, missing pagination
     - **Error path gaps:** what happens when a step fails mid-execution?
     - **State corruption:** partial writes that leave inconsistent state
     Output: list of findings with specific code/logic locations.
     Severity per finding: CRITICAL | MAJOR | MINOR.

  7. **Check 4 — The Lazy Pass (Vague Instructions):**
     Scan every instruction in PLAN.md for vague language:
     - "handle error" → must specify: which error types, what recovery action
     - "implement auth" → must specify: auth method, token format, expiry
     - "add validation" → must specify: which fields, what rules, error messages
     - "update the UI" → must specify: which component, what changes, which states
     - "ensure performance" → must specify: target metric, measurement method
     - Any adjective without a number: "fast", "secure", "robust", "clean"
     For each vague instruction, provide the specific technical decision.
     Output: list of vague instructions with forced specifics.
     Severity: all MAJOR (vague instructions always cause execution drift).

  8. **Check 5 — Inheritance Check (Constraint Violations):**
     Read `.planning/PROJECT.md` constraints section.
     Read `.specnode/config.json` for project-level settings.
     For each constraint:
     - Does the plan respect it?
     - Does any plan step contradict or ignore it?
     Output: list of constraint violations.
     Severity per finding: CRITICAL (constraints are non-negotiable).

  8.5. **Check 6 — Acceptance Criteria Completeness:**
      For each acceptance criterion in the plan, verify:
      - Is it mechanically testable? (can an automated command verify it?)
      - Does it have a measurable threshold? (not just "it works")
      - Does it have an automated verification command?
      - Does the set of criteria sufficiently cover the phase goal?
      - Are there goal aspects not covered by any criterion?
      Output: list of incomplete/missing criteria.
      Severity: MAJOR for untestable criteria. MAJOR for missing goal coverage. MINOR for imprecise criteria.

  ### Frozen Steps — Write Audit Report

  9. Compile findings into PLAN-AUDIT.md:
     ```markdown
     # Plan Audit: Phase {N} — {slug}
     > Audited: {ISO timestamp}
     > Auditor: SN Red-Team Architect

     ## Summary
     - Total findings: {count}
     - Critical: {critical_count}
     - Major: {major_count}
     - Minor: {minor_count}

     ## Check 1: Cross-Reference (Impossible Promises)
     | # | Finding | Severity | Plan Reference | Research Evidence |
     |---|---------|----------|---------------|-------------------|
     | 1 | {finding} | {severity} | {plan section} | {research contradiction} |

     ## Check 2: Fragility Scan (Phantom Dependencies)
     | # | Finding | Severity | Referenced In | Exists? |
     |---|---------|----------|--------------|---------|
     | 1 | {finding} | {severity} | {plan section} | {yes/no/partial} |

     ## Check 3: Logic Stress-Test
     | # | Finding | Severity | Category | Location |
     |---|---------|----------|----------|----------|
     | 1 | {finding} | {severity} | {race/security/perf/error/state} | {plan step} |

     ## Check 4: The Lazy Pass (Vague Instructions)
     | # | Vague Instruction | Forced Specific | Plan Step |
     |---|-------------------|----------------|-----------|
     | 1 | "{vague text}" | {specific decision} | Step {N} |

     ## Check 5: Inheritance Check (Constraint Violations)
     | # | Constraint | Violation | Severity |
     |---|-----------|-----------|----------|
     | 1 | {constraint} | {how plan violates it} | CRITICAL |
     ```
     Save to `.planning/phases/{N}-{slug}/{N}-PLAN-AUDIT.md`.

  ### Frozen Steps — Produce Hardened Plan

  10. For every finding in the audit, apply a specific fix to the plan:
      - Impossible Promises → remove or replace with validated capability
      - Phantom Dependencies → add creation steps or prerequisite checks
      - Logic issues → add guards, locks, validation, or error handling steps
      - Vague instructions → replace with the forced specific from Check 4
      - Constraint violations → rewrite steps to comply

  11. Write HARDENED-PLAN.md:
      - If source was multi-plan: structure the hardened file with one section per mini plan,
        using `# Hardened Plan {N}-0X: {title}` as top-level heading separators.
        Each section preserves the original mini plan's frontmatter, interfaces, tasks,
        verification, and success_criteria — with audit fixes applied inline.
      - If source was single-plan: start from original PLAN.md content (existing behavior).
      - Add `[H:XX-N]` traceability markers at each modified section.
      - Preserve original task numbering and wave structure within each mini plan.
      Save to `.planning/phases/{N}-{slug}/{N}-HARDENED-PLAN.md`.

  12. Commit:
      ```
      git add .planning/phases/{N}-{slug}/{N}-PLAN-AUDIT.md
      git add .planning/phases/{N}-{slug}/{N}-HARDENED-PLAN.md
      git commit -m "audit(phase-{N}): red-team assessment — {finding_count} findings, hardened plan produced"
      ```

  13. Display summary:
      ```
      ## Red-Team Audit Complete: Phase {N}

      Findings: {total} ({critical} critical, {major} major, {minor} minor)

      ### By Check
      1. Impossible Promises: {count}
      2. Phantom Dependencies: {count}
      3. Logic Stress-Test: {count}
      4. Vague Instructions: {count}
      5. Constraint Violations: {count}

      Files produced:
      - {N}-PLAN-AUDIT.md — full audit report
      - {N}-HARDENED-PLAN.md — plan with all fixes applied

      → Use the hardened plan for execution: `/sn:phase-execute {N}`
      → Or freeze it first: `/sn:phase-freeze-plan {N}`
      ```

  14. **STOP.** Do NOT execute the phase. Do NOT write implementation code.
      This command produces audit and hardened plan artifacts only.
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} plan audited and hardened with specific fixes for every finding"
  ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-PLAN-AUDIT.md",
    ".planning/phases/{N}-{slug}/{N}-HARDENED-PLAN.md"
  ]
  NEXT_PHASE_EXPECTATION: "sn:phase:execute uses HARDENED-PLAN.md instead of PLAN.md, or sn:phase:freeze-plan freezes it"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "All 6 audit checks were executed with findings documented",
    "PLAN-AUDIT.md contains severity ratings for every finding",
    "HARDENED-PLAN.md addresses every finding from the audit",
    "Every vague instruction was replaced with a specific technical decision",
    "No implementation code was written — only audit and plan artifacts",
    "Git commit succeeded"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.60"
  COST_MODEL: "BEST_REASONING"
</budget>
