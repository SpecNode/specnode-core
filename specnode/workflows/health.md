---
name: health
version: 1.1.0
description: "Orchestrates automated repair of SN project health issues when --fix flag is set"
triggered-by: sn:project:health
pulse: false
budget-sensitivity: low
agents: []
---

## <purpose>
  Automatically repair common SN project health issues: missing STATE.md, orphaned phase directories, malformed config, stale handoff files. The command's frozen steps handle diagnosis — this workflow handles the repair operations when --fix is requested.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (none)",
    flags: ["--fix: enable automatic repair of detected issues"],
    state: "@.planning/STATE.md (may be missing/corrupt)",
    context: [
      "@.planning/PROJECT.md",
      "@.planning/ROADMAP.md"
    ],
    inheritance: "None"
  }

  RETURNS: {
    success: "REPAIRS_MADE(repair_list)",
    failure: "NO_REPAIRS_POSSIBLE(reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "PARTIAL_REPAIRS(repaired, remaining)"
  }

  PRODUCES: [
    "Repaired files (STATE.md, config.json, missing directories)"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md", "@.planning/ROADMAP.md"]
  PHASE:      []
  REFERENCES: []
  AGENTS:     []
</context_load>

## <process>
  ### Phase A — Repair Execution
  <!-- Condition: --fix flag set AND issues detected by command -->

  1. READ: Diagnostic results from command (list of issues with types).

  2. FOR EACH issue (sequential):
     BRANCH by issue type:
     - IF missing STATE.md:
       WRITE: Rebuild STATE.md from phase directory scan and ROADMAP.md
     - IF missing phase directory:
       Create directory matching ROADMAP.md entry
     - IF malformed config.json:
       WRITE: .specnode/config.json with defaults for missing/invalid fields
     - IF stale .continue-here.md:
       READ: Extract context. WRITE: Merge into STATE.md. Delete stale file.
     - IF orphaned files:
       ASK_USER: "Found orphaned files: {list}. Delete them?"

  3. VALIDATE: Re-run diagnostic checks to confirm repairs.

  4. BRANCH:
     - IF all issues fixed: RETURN REPAIRS_MADE(repair_list)
     - IF some remain: RETURN PARTIAL_REPAIRS(repaired, remaining)
     - IF none fixable: RETURN NO_REPAIRS_POSSIBLE(reason)
</process>

## <telemetry_hooks>
  ON_START:    "emit(RUN_ID, 'health', 'started', timestamp)"
  ON_FAIL:     "emit(RUN_ID, 'health', 'failed', error_code)"
  ON_COMPLETE: "emit(RUN_ID, 'health', 'complete', {issues_found, issues_fixed})"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant. v3.0: Orchestrator intercepts. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->
  <!-- Utility workflow — minimal orchestrator surface. -->

  ON_WORKFLOW_INVOKE: {
    timing: "workflow entry",
    payload: "{ workflow: 'health', arguments }",
    v3_action: "Orchestrator logs invocation, applies rate limiting"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Repair operation fails (write permission, disk full)",
    action: "RETURN PARTIAL_REPAIRS with what succeeded",
    rollback: "Revert failed repair file to previous state"
  }
</error_protocol>

## <success_criteria>
  - [ ] All fixable issues addressed
  - [ ] Re-diagnosis confirms improvements
  - [ ] Return value matches declared RETURNS
  - [ ] User consulted before deleting orphaned files
</success_criteria>
