---
name: sn:session-debug
cli: sn session debug
version: 1.0.0
description: Systematic debugging with scientific method and subagent isolation
scope: PHASE
argument-hint: "[issue description]"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
  - AskUserQuestion
---

## <intent>
  Find and fix bugs using a structured, scientific approach. Isolate investigation
  into subagents so the main context stays clean for user interaction. The user
  should get a root cause and a fix, not a guessing game.
</intent>

## <capability>
  ROLE: DEEP_RESEARCHER
  SUITABILITY: BEST_REASONING
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/debug.md"
  ]
  TEMPLATES: []
  REFERENCES: []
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
  ### Frozen Steps

  1. Check for active debug sessions:
     ```bash
     ls .planning/debug/*.md 2>/dev/null | grep -v resolved | head -5
     ```

  2. **If active sessions exist AND no $ARGUMENTS:**
     - List sessions with status, current hypothesis, next action.
     - Ask user: pick a session to resume OR describe a new issue.

  3. **If $ARGUMENTS provided OR user describes new issue:**
     - Continue to symptom gathering (step 4).

  ### Frozen Steps — Symptom Gathering

  4. Gather symptoms via AskUserQuestion (one prompt, multiple questions):
     - **Expected behavior** — What should happen?
     - **Actual behavior** — What happens instead?
     - **Error messages** — Any errors? (paste or describe)
     - **Reproduction** — How do you trigger it?

  5. Generate issue slug from description (lowercase, hyphens, max 40 chars).

  6. Create debug session file:
     ```bash
     mkdir -p .planning/debug
     ```
     Write `.planning/debug/{slug}.md` with initial state:
     ```markdown
     # Debug: {slug}
     > Started: {ISO timestamp}
     > Status: investigating

     ## Symptoms
     - Expected: {expected}
     - Actual: {actual}
     - Errors: {errors}
     - Reproduction: {reproduction}

     ## Hypotheses
     (populated by debugger agent)

     ## Investigation Log
     (populated by debugger agent)

     ## Root Cause
     (populated when found)
     ```

  ### Workflow Delegation

  7. DELEGATE: @specnode/workflows/debug.md
     <!-- Spawns sn-debugger subagent with:
          - Debug session file path
          - Symptom context
          - Project state
          Agent investigates, forms hypotheses, tests them,
          updates the debug session file with findings.
          Returns: ROOT_CAUSE_FOUND | CHECKPOINT | INCONCLUSIVE -->

  ### Frozen Steps — Handle Agent Return

  8. **If `ROOT_CAUSE_FOUND`:**
     - Display root cause and evidence summary from debug file.
     - Offer options via AskUserQuestion:
       a. "Fix now" — spawn fix subagent
       b. "Plan fix" — suggest `/sn:phase-plan --gaps`
       c. "Manual fix" — mark session as resolved, done

  9. **If `CHECKPOINT`:**
     - Display checkpoint details to user.
     - Get user response.
     - Re-delegate to workflow with checkpoint response for continuation.

  10. **If `INCONCLUSIVE`:**
      - Display what was checked and eliminated.
      - Offer options:
        a. "Continue investigating" — re-delegate with additional context
        b. "Add more context" — gather more symptoms, re-delegate
        c. "Manual investigation" — mark session as paused, done

  11. When issue is resolved, update debug file:
      - Set status to `resolved`
      - Record resolution summary
      - Commit: `fix: resolve {slug}`
</logic>

## <contract_out>
  PRODUCED_STATE: "Bug investigated with structured evidence trail"
  ARTIFACTS: [
    ".planning/debug/{slug}.md"
  ]
  NEXT_PHASE_EXPECTATION: "If root cause found, user can fix directly or plan a fix phase"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.8
  VALIDATION: [
    "Debug session file exists with symptoms documented",
    "At least one hypothesis was formed and tested",
    "User was given clear next action options"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.30"
  COST_MODEL: "BEST_REASONING"
</budget>
