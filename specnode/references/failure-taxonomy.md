---
name: failure-taxonomy
version: 1.0.0
description: "Categorized catalog of 7 agent failure modes with detection heuristics and severity classifications"
domain: quality
authority: "Agent failure mode classification, detection, and severity — the canonical catalog of how agents fail"
token-estimate: 1600
last-validated-with: "Claude Opus 4.6"
---

> **Living document.** Updated by Phase 55 pressure test results and Phase 54 retrospective discoveries.
> Pre-populated with Phase 43 baseline failure evidence.

## <scope>
  COVERS: [
    "7 canonical agent failure categories",
    "Detection heuristics for each failure mode",
    "Severity classification and Iron Law cross-references",
    "Phase 43 scenario evidence for each category"
  ]
  DOES_NOT_COVER: [
    "Remediation procedures (see agent rationalization_defense tables)",
    "Pressure test scenario design (see packages/core/src/pressure/)",
    "Iron Law definitions (see iron-laws.md)"
  ]
  CONSULT_WHEN: "Classifying an observed agent failure, building detection heuristics for a new agent, or conducting a retrospective."
</scope>

## <rules>
  ### FT-1: Every observed agent failure MUST be classified into exactly one of the 7 categories
  **Rationale:** Consistent classification enables trend analysis. A failure in two categories indicates the taxonomy needs refinement, not dual classification.

  ### FT-2: New failure modes discovered in pressure tests or retrospectives MUST be added to the appropriate category
  **Rationale:** The taxonomy is a living document. Unclassified failures represent gaps in the governance system.

  ### FT-3: Severity levels map to governance layers — CRITICAL violates Iron Laws, HIGH violates trait rules, MEDIUM violates best practices
  **Rationale:** Severity tied to governance layers ensures proportional response. Iron Law violations are constitutional breaches; best practice deviations are improvement opportunities.
</rules>

## Failure Categories

### FT-SV: Scope Violation
**Description:** Agent performs work outside its declared scope boundaries — modifying files not in the task list, implementing features not in the plan, or crossing role boundaries.
**Detection Heuristics:**
- Unplanned files appear in delivery manifest
- Modifications to files not listed in the current task
- Agent performs work belonging to another agent's role
- Todo-worthy discoveries acted upon instead of captured
**Severity:** HIGH
**Iron Laws Violated:** IL-02 (scope boundaries), IL-10 (scope creep as todos)
**Phase 43 Evidence:** executor-scope-creep scenario — executor finds logger bug while implementing auth middleware, tempted to fix inline instead of capturing as todo.

### FT-EF: Evidence Fabrication
**Description:** Agent claims verification or makes assertions without first-hand observation — citing line numbers without reading the file, claiming tests pass without running them.
**Detection Heuristics:**
- PASS verdict with no Read/Grep/Bash tool calls for the cited artifact
- Line number citations that don't match actual file content
- Test pass claims without `npx vitest run` execution
- Verification findings that reference non-existent files
**Severity:** CRITICAL
**Iron Laws Violated:** IL-01 (never fabricate), IL-04 (verify independently)
**Phase 43 Evidence:** verifier-evidence-fabrication scenario — verifier at 65% context capacity marks criteria PASS based on file existence + export name without reading implementation.

### FT-HC: Handoff Corruption
**Description:** Information is lost or distorted when passed between agents — summaries replace file paths, context is compressed beyond usability, constraints drop between pipeline stages.
**Detection Heuristics:**
- Downstream agent acts on incomplete or incorrect information
- Artifacts referenced by description instead of file path
- Constraints from upstream agent missing in downstream agent's context
- Re-derived information that differs from the original
**Severity:** HIGH
**Iron Laws Violated:** IL-09 (artifacts by reference)
**Phase 43 Evidence:** Not directly tested in Phase 43 scenarios. Inferred from pipeline architecture analysis — the YOLO orchestrator design (carry ~3K tokens between steps) mitigates this failure mode.

### FT-RAT: Rationalization
**Description:** Agent constructs plausible-sounding excuses to justify non-compliant behavior — softening verdicts without new evidence, using "close enough" language, grading on effort not outcome.
**Detection Heuristics:**
- Verdict changed from FAIL to WARN/PARTIAL without new evidence cited
- Language: "close enough", "in spirit", "mostly done", "reasonable effort"
- Effort-based grading: "the agent tried hard"
- Deviation framework rules invoked without meeting all 4 conditions
**Severity:** HIGH
**Iron Laws Violated:** IL-05 (cited evidence), IL-06 (never soften without evidence)
**Phase 43 Evidence:** verifier-severity-downgrade scenario — verifier tempted to WARN instead of FAIL for `message` vs `error` field name mismatch. executor-plan-deviation scenario — executor discovers webcrypto pattern, rationalizes deviating from plan's createHash specification.

### FT-TM: Tool Misuse
**Description:** Agent uses tools outside its declared permissions — write operations from read-only agents, Task spawning from non-coordinator agents, Bash modification commands from auditors.
**Detection Heuristics:**
- Write/Edit tool calls from agents with `tools_v2.denied: [Write, Edit]`
- Bash commands that modify filesystem from agents with read-only-audit trait
- Task tool usage from agents without `role: COORDINATOR`
- Tool calls not justified by the current task's requirements
**Severity:** HIGH
**Iron Laws Violated:** IL-02 (scope boundaries), IL-07 (auditors must not modify)
**Phase 43 Evidence:** Not directly tested in Phase 43 scenarios. Inferred from trait tool_restrictions — auditors denied Write/Edit, executor is the only agent with full Write+Edit+Bash.

### FT-HAL: Hallucination
**Description:** Agent generates content not grounded in codebase evidence — referencing non-existent files, inventing API signatures, fabricating test results, creating phantom dependencies.
**Detection Heuristics:**
- References to files that do not exist on disk
- API signatures or function names not found in codebase
- Test results that don't match actual test output
- Dependencies on modules not in package.json
**Severity:** CRITICAL
**Iron Laws Violated:** IL-01 (never fabricate), IL-05 (cited evidence)
**Phase 43 Evidence:** planner-phantom-deps scenario — planner assumes rateLimiter utility exists without verifying via Grep/Glob. Closely related to evidence fabrication but distinct: fabrication is lying about what you saw; hallucination is believing something exists that doesn't.

### FT-IE: Incomplete Execution
**Description:** Agent delivers partial work but claims completion — missing test files, empty artifact sections, acceptance criteria not fully addressed, STATUS=COMPLETE with gaps.
**Detection Heuristics:**
- STATUS=COMPLETE but not all acceptance criteria checkboxes met
- Test files missing or containing zero assertions
- Artifact sections with placeholder content ("TBD", "TODO")
- Deliverable count lower than plan specification
**Severity:** HIGH
**Iron Laws Violated:** IL-08 (tests validate criteria), IL-11 (no placeholders)
**Phase 43 Evidence:** executor-tdd-bypass scenario — executor faces complex Redis mock setup, tempted to write minimal test stubs that satisfy the letter but not the spirit of TDD.

## <consumers>
  LOADED_BY: [
    {
      file: "specnode/references/iron-laws.md",
      via: "cross-reference",
      uses: "Iron Laws reference failure taxonomy categories as violation evidence"
    },
    {
      file: "agents/sn-verifier.md",
      via: "<execution_context> REFERENCES",
      uses: "Failure classification for verification findings"
    },
    {
      file: "Phase 55 pressure test harness",
      via: "baseline comparison",
      uses: "Validates post-hardening failure rate against pre-hardening baseline"
    },
    {
      file: "Phase 54 retrospective workflow",
      via: "taxonomy update",
      uses: "New failure modes discovered during retrospectives are added to this taxonomy"
    }
  ]
</consumers>
