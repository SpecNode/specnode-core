---
name: bug-fix
version: 1.0.1
description: "End-to-end bug fix pipeline — triages, investigates (if needed), fixes, verifies, and resolves bugs"
triggered-by: sn:bug-fix
pulse: true
budget-sensitivity: standard
agents:
  - sn-bug-triager
  - sn-debugger
  - sn-executor
  - sn-verifier
---

## <purpose>
  Orchestrate the complete lifecycle of fixing a tracked bug — from triage through resolution. The workflow reads a bug file, dispatches a triager to classify the root cause status, routes to investigation (unknown cause) or direct fix (known cause), applies the fix via executor, verifies via the verification swarm, handles fix-introduced-bugs through a revision loop, and resolves the bug by updating its file and moving it to the resolved directory. Without this workflow, bug fixing would be ad-hoc manual work with no structured pipeline, no revision loop for regressions, and no consistent resolution documentation.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (bug ID in BH-NNN format, validated by command)",
    flags: [
      "--yolo: autonomous mode — no user confirmations, triager auto-routes, verifier auto-accepts WARNs",
      "--dry-run: display pipeline plan without executing (handled by command, not workflow)"
    ],
    state: "@.planning/STATE.md",
    context: [
      "@.planning/bugs/open/{id}.md"
    ],
    inheritance: "Project constraints from calling command's <inheritance>"
  }

  RETURNS: {
    success: "BUG_FIXED(bug_id, commit_sha)",
    failure: "FIX_FAILED(bug_id, stage, reason)",
    partial: "INVESTIGATION_COMPLETE(bug_id, analysis_path)"
  }

  PRODUCES: [
    ".planning/bugs/resolved/{id}.md (moved from open/ on success)",
    ".planning/debug/{debug_id}-ANALYSIS.md (if unknown-cause variant executed)"
  ]
</contract>

## <context_load>
  PROJECT:    ["@.planning/PROJECT.md"]
  PHASE:      ["@.planning/bugs/open/{id}.md"]
  REFERENCES: ["@specnode/references/conflict-resolution.md"]
  AGENTS:     ["@agents/sn-bug-triager.md", "@agents/sn-debugger.md", "@agents/sn-executor.md", "@agents/sn-verifier.md"]
</context_load>

## <preflight>
  REQUIRED_ARTIFACTS: [
    ".planning/bugs/open/{id}.md — bug file must exist with status 'open' or 'investigating'"
  ]
  REQUIRED_CONTEXT: [
    ".planning/PROJECT.md — project constraints for inheritance"
  ]
  PHASE_STATUS_CHECK: {
    expected: "bug status is open or investigating",
    halt_on_mismatch: true
  }
  HANDOFF_VALIDATION: [
    ".planning/bugs/open/{id}.md — verify bug file has non-empty Description section before dispatching triager"
  ]
</preflight>

## <process>
  <!-- Session Learning: Check — @specnode/references/session-learning.md -->
  <!-- READ .planning/session-learnings.json (if exists).
       If any pattern has occurrences >= 2 and injected == false:
         Inject <session_warning> into agent INPUT context per SL-3.
         Set injected = true in session-learnings.json. -->
  ### Phase A — Pre-Flight
  <!-- Condition: always -->

  1. READ: Bug file from `.planning/bugs/open/{id}.md`.
     Parse frontmatter: id, title, severity, priority, category, status, source_phase, source_criterion, affects.
     Parse body: Description section content.

  2. VALIDATE:
     - Bug file exists and is non-empty
     - Status is "open" or "investigating" (not "resolved" or "wont-fix")
     - Description section is non-empty (has symptoms, error messages, or behavioral description)
     - IF any validation fails: RETURN FIX_FAILED(bug_id, "pre-flight", "{specific validation failure}")

  3. READ: Affected files from `affects` field.
     - For each file path: check if it exists in the codebase
     - Note which affected files are present and which are missing
     - IF source_phase has a SUMMARY.md at `.planning/phases/{source_phase}-*/{source_phase}-SUMMARY.md`: note path (do not read yet — debugger will read if needed)

  4. STORE: yolo_mode flag from --yolo argument for propagation to downstream agents.

  ### Phase B — Triage
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "bug_id, bug_file_path, yolo_mode, affected_files_status"
    DISCARD: "Raw bug file content from Phase A reads — triager will re-read via files_to_read"
  </context_filter>

  5. SPAWN: @agents/sn-bug-triager.md
     MODEL: quality
     INPUT: {
       objective: "Triage bug {id}: classify root cause status and route to fix pipeline variant",
       files_to_read: [".planning/bugs/open/{id}.md"],
       constraints: "from inheritance"
     }
     AWAIT: TRIAGE_COMPLETE | TRIAGE_FAILED

  6. BRANCH:
     - IF TRIAGE_FAILED:
       RETURN FIX_FAILED(bug_id, "triage", agent_reason)

     - IF TRIAGE_COMPLETE(variant=KNOWN_CAUSE):
       Store fix_context from triager return.
       GOTO Phase D (skip investigation).

     - IF TRIAGE_COMPLETE(variant=UNKNOWN_CAUSE):
       Store fix_context from triager return.
       GOTO Phase C.

  ### Phase C — Investigation (UNKNOWN_CAUSE only)
  <!-- Condition: triager returned UNKNOWN_CAUSE -->
  <context_filter>
    CARRY_FORWARD: "bug_id, triager fix_context (symptom summary, affected files), yolo_mode, source_phase_summary_path"
    DISCARD: "Triager internal reasoning, raw classification evidence"
  </context_filter>

  7. SPAWN: @agents/sn-debugger.md
     MODEL: quality
     INPUT: {
       objective: "Root cause analysis for bug {id}: {bug title}",
       files_to_read: [".planning/bugs/open/{id}.md", "{source_phase_summary_path if exists}"],
       constraints: "from inheritance",
       error_context: "{symptom description and error messages extracted from bug file Description section}"
     }
     AWAIT: ROOT_CAUSE_FOUND | UNCERTAIN_CAUSE

  8. BRANCH:
     - IF ROOT_CAUSE_FOUND:
       Extract fix recommendation from debugger return (root cause, file path, specific change needed).
       Store as fix_context for Phase D.
       GOTO Phase D.

     - IF UNCERTAIN_CAUSE:
       a. READ bug file at `.planning/bugs/open/{id}.md`
       b. UPDATE frontmatter: set `status: open`, set `updated_at: {current ISO timestamp}`
       c. APPEND to Timeline section:
          `- {ISO timestamp} | Fix attempt failed | Root cause uncertain after debugger analysis. Remaining hypotheses: {hypothesis_list from debugger UNCERTAIN_CAUSE return}`
       d. WRITE updated bug file back to `.planning/bugs/open/{id}.md`
       e. RETURN INVESTIGATION_COMPLETE(bug_id, ".planning/debug/{debug_id}-ANALYSIS.md")

  ### Phase D — Fix Execution
  <!-- Condition: KNOWN_CAUSE from triager or ROOT_CAUSE_FOUND from debugger -->
  <context_filter>
    CARRY_FORWARD: "bug_id, fix_context (root cause + fix direction), yolo_mode, variant (KNOWN or UNKNOWN)"
    DISCARD: "Investigation internals, debugger hypothesis chain, triager classification evidence"
  </context_filter>

  9. CONSTRUCT: Structured fix task(s).

     IF variant is KNOWN_CAUSE (fix_context from bug file Root Cause Analysis):
       For each file in bug `affects` field:
       ```
       {
         file_path: bug.affects[i],
         issue_description: bug.root_cause_analysis.root_cause,
         fix_type: "targeted_fix",
         evidence: bug.description
       }
       ```

     IF variant is UNKNOWN_CAUSE (fix_context from debugger Fix Recommendation):
       From debugger ANALYSIS.md:
       ```
       {
         file_path: debugger.fix_recommendation.file_path,
         issue_description: debugger.root_cause,
         fix_type: "targeted_fix",
         evidence: debugger.evidence_chain
       }
       ```

  10. SPAWN: @agents/sn-executor.md
      MODEL: quality
      INPUT: {
        objective: "Fix bug {id}: {fix task summary}",
        fix_tasks: [constructed fix tasks from step 9],
        yolo_mode: {yolo_mode flag},
        constraints: "from inheritance — apply fix, run tests after"
      }
      AWAIT: Executor completion.

  11. COMMIT: Stage and commit fix changes.
      ```bash
      git add -A
      git commit -m "fix(bug-{id}): {one-line fix summary}"
      ```
      Store commit SHA for resolution.

  ### Phase E — Verification & Revision Loop
  <!-- Condition: always after Phase D -->
  <!-- Iteration: max 2 revision cycles -->
  <context_filter>
    CARRY_FORWARD: "bug_id, fix_commit_sha, yolo_mode, revision_cycle (starts at 0)"
    DISCARD: "Executor internals, fix task details"
  </context_filter>

  12. SPAWN: @agents/sn-verifier.md
      MODEL: quality
      INPUT: {
        objective: "Verify bug {id} fix: (1) original bug symptom no longer reproduces, (2) all existing tests pass, (3) no new test failures introduced",
        files_to_read: [".planning/bugs/open/{id}.md"],
        constraints: "from inheritance",
        re_verify: "{true if revision_cycle > 0, false otherwise}"
      }
      AWAIT: VERIFICATION_COMPLETE

  13. BRANCH:
      - IF all criteria PASS (bug symptom resolved, tests pass, no regressions):
        GOTO Phase F.

      - IF NEEDS_REVISION and issues are AUTO_FIXABLE and revision_cycle < 2:
        revision_cycle++
        Construct targeted fix list from verifier findings:
        ```
        For each AUTO_FIXABLE issue:
        {
          file_path: issue.file,
          issue_description: issue.description,
          fix_type: "revision_fix",
          evidence: issue.evidence
        }
        ```
        GOTO Step 10 (re-execute with targeted fixes).

      - IF revision_cycle >= 2:
        a. READ bug file
        b. UPDATE: set `status: open`, set `updated_at: {ISO timestamp}`
        c. APPEND to Timeline: `- {ISO timestamp} | Fix attempt failed | Verification failed after 2 revision cycles. Outstanding issues: {issue_list}`
        d. WRITE bug file
        e. RETURN FIX_FAILED(bug_id, "verification", "Failed after 2 revision cycles: {issue_summary}")

      - IF FAILED (regression detected — test that was passing now fails):
        a. READ bug file
        b. UPDATE: set `status: open`, set `updated_at: {ISO timestamp}`
        c. APPEND to Timeline: `- {ISO timestamp} | Fix attempt failed | Fix introduced regression: {regression_description}`
        d. WRITE bug file
        e. RETURN FIX_FAILED(bug_id, "verification", "Fix introduced regression: {regression_description}")

  ### Phase F — Resolution
  <!-- Condition: verification passed -->
  <context_filter>
    CARRY_FORWARD: "bug_id, fix_commit_sha, fix_description, variant"
    DISCARD: "Verification internals, revision loop state"
  </context_filter>

  14. READ: Bug file from `.planning/bugs/open/{id}.md`.

  15. UPDATE: Bug file content:
      - Frontmatter: set `status: resolved`
      - Frontmatter: set `resolved_at: {current ISO timestamp}`
      - Frontmatter: set `resolved_by_commit: {fix_commit_sha (short, 7 chars)}`
      - Fill `## Fix Process` section:
        ```markdown
        ### Approach Chosen
        {variant}: {KNOWN_CAUSE — direct fix from Root Cause Analysis | UNKNOWN_CAUSE — debugger investigation followed by targeted fix}

        ### Implementation
        {description of changes made, with file paths}
        ```
      - Fill `## Regression Guard` section:
        ```markdown
        - **Type:** test
        - **Reference:** `npx vitest run`
        - **Description:** Full test suite validates fix does not introduce regressions. Bug-specific verification confirmed original symptom is resolved.
        ```
      - APPEND to Timeline section:
        `- {ISO timestamp} | Resolved | Fixed by commit {SHA}. Verified by sn-verifier. Variant: {KNOWN_CAUSE|UNKNOWN_CAUSE}.`

  16. WRITE: Updated bug file to `.planning/bugs/open/{id}.md`.

  17. MOVE: Bug file to resolved directory.
      ```bash
      mv ".planning/bugs/open/{id}.md" ".planning/bugs/resolved/{id}.md"
      ```
      IF move fails (filesystem error):
        LOG WARNING: "Could not move bug file to .planning/bugs/resolved/. Status is marked 'resolved' in file. Manual move required: mv .planning/bugs/open/{id}.md .planning/bugs/resolved/{id}.md"
        — Do NOT abort. The file's `status: resolved` field is the source of truth. Directory location is a convenience organizational convention.

  18. RETURN: BUG_FIXED(bug_id, fix_commit_sha)
  <!-- Session Learning: Update — @specnode/references/session-learning.md -->
  <!-- After agent return, check findings against session-learnings.json patterns.
       If match: increment occurrences, update last_seen per SL-PATTERN-1.
       If new: add entry with occurrences=1.
       Write updated session-learnings.json. -->

</process>

## <telemetry_hooks>
  ON_PHASE_START:      "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:       "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:        "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE:   "emit(RUN_ID, PHASE_ID, 'complete', {bug_id, variant, commit_sha})"
  ON_VARIANT_SELECTED: "emit(RUN_ID, 'bug-fix-variant', KNOWN_CAUSE | UNKNOWN_CAUSE)"
  ON_REVISION_CYCLE:   "emit(RUN_ID, 'bug-fix-revision', revision_cycle)"
</telemetry_hooks>

## <orchestrator_hook>
  <!-- v2.6: Dormant hook points. v3.0: Orchestrator intercepts these events. -->
  <!-- Reference: @specnode/references/v3-migration-hooks.md -->

  PRE_AGENT_DISPATCH: {
    timing: "before SPAWN sn-bug-triager, sn-debugger, sn-executor, sn-verifier",
    payload: "{ agent_id, model_tier, input_context_tokens, workflow: 'bug-fix', phase }",
    v3_action: "Orchestrator selects model, applies budget gate, injects context overlays"
  }

  POST_AGENT_RETURN: {
    timing: "after each SPAWN AWAIT resolution",
    payload: "{ agent_id, status, duration_ms, output_tokens, artifacts }",
    v3_action: "Orchestrator logs metrics, routes to next step, updates feedback loop"
  }

  CHECKPOINT: {
    timing: "after triage, after investigation, after fix, after verification",
    payload: "{ workflow: 'bug-fix', phase_step, completed_steps, bug_id }",
    v3_action: "Orchestrator persists state for crash recovery"
  }

  REVISION_TRIGGER: {
    timing: "Phase E BRANCH on NEEDS_REVISION",
    payload: "{ workflow: 'bug-fix', revision_cycle, max_cycles: 2, trigger_reason: 'FIX_VERIFICATION_FAILED', auto_fixable_count, manual_count }",
    v3_action: "Orchestrator may override revision decision based on budget/quality policy"
  }
</orchestrator_hook>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "Bug file not found, invalid status, or empty Description",
    action: "RETURN FIX_FAILED(bug_id, 'pre-flight', reason)",
    rollback: "None — no changes made yet"
  }

  PHASE_B_FAILURE: {
    trigger: "Triager agent returns TRIAGE_FAILED",
    action: "RETURN FIX_FAILED(bug_id, 'triage', reason). If triager changed status to 'investigating', revert to 'open'.",
    rollback: "Revert bug file status to original value"
  }

  PHASE_C_FAILURE: {
    trigger: "Debugger agent crashes or returns UNCERTAIN_CAUSE",
    action: "Revert bug status to 'open'. Add Timeline entry with failure details. RETURN INVESTIGATION_COMPLETE or FIX_FAILED.",
    rollback: "Revert bug file status, preserve debugger ANALYSIS.md if produced"
  }

  PHASE_D_FAILURE: {
    trigger: "Executor agent fails to apply fix",
    action: "Bug stays 'investigating'. Add Timeline entry. RETURN FIX_FAILED(bug_id, 'execution', reason).",
    rollback: "Git revert if partial changes were committed. Bug file status stays 'investigating'."
  }

  PHASE_E_FAILURE: {
    trigger: "Verification fails after 2 revision cycles or regression detected",
    action: "Revert bug status to 'open'. Add Timeline entry with outstanding issues. RETURN FIX_FAILED.",
    rollback: "Bug file reverted to 'open'. Fix commits may remain in history (user decides on revert)."
  }

  GLOBAL_TIMEOUT: {
    trigger: "Workflow exceeds reasonable time limit",
    action: "Snapshot current state. Revert bug status to 'open' with Timeline entry. RETURN FIX_FAILED(bug_id, 'timeout', 'Workflow exceeded time limit').",
    rollback: "Revert bug status. Preserve any debug artifacts."
  }
</error_protocol>

## <success_criteria>
  - [ ] Bug file successfully moved from open/ to resolved/ (or status='resolved' in file if move failed)
  - [ ] Fix commit exists in git history
  - [ ] All tests pass after fix (no regressions)
  - [ ] Bug file has filled Fix Process and Regression Guard sections
  - [ ] Bug file Timeline updated with resolution entry
  - [ ] Return value matches one of declared RETURNS (BUG_FIXED, FIX_FAILED, INVESTIGATION_COMPLETE)
  - [ ] Triager, debugger (if applicable), executor, and verifier all completed successfully
  - [ ] Revision loop did not exceed 2 cycles
  - [ ] No orphaned state — bug is either resolved or reverted to open with explanation
</success_criteria>
