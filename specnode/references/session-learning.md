---
name: session-learning
version: 1.0.0
description: "Within-session issue tracking and injection protocol — 2+ occurrences trigger warnings"
domain: quality
authority: "Session learning format, injection triggers, and reset rules for within-session issue tracking"
token-estimate: 900
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Session learnings JSON format and schema",
    "Injection trigger rules (2+ occurrences)",
    "Session warning format for agent dispatch",
    "Reset rules for phase and session boundaries"
  ]
  DOES_NOT_COVER: [
    "Cross-session persistent memory (see .planning/memory/)",
    "Milestone-level retrospectives (see Phase 54 retrospective workflow)",
    "Failure taxonomy classification (see failure-taxonomy.md)"
  ]
  CONSULT_WHEN: "Implementing session learning injection in workflows, defining the session-learnings.json format, or determining when to inject session warnings into agent dispatches."
</scope>

## <rules>
  ### SL-1: Session learnings are tracked in `.planning/session-learnings.json`
  **Rationale:** A single file provides a centralized record of issues encountered during the current session. Agents and workflows read this file to detect recurring patterns.

  ### SL-2: An issue appearing 2 or more times in the same session triggers a `<session_warning>` injection
  **Rationale:** A single occurrence may be noise. Two occurrences indicate a pattern. Injecting a warning after the second occurrence prevents the same mistake from compounding through subsequent agent dispatches.

  ### SL-3: The `<session_warning>` is injected as a context header in the next agent dispatch
  **Rationale:** Placing the warning in the agent's input context ensures the agent sees it before starting work. The warning format is structured for machine parsing.
  **Format:**
  ```
  <session_warning>
    PATTERN: {description of the recurring issue}
    OCCURRENCES: {count}
    FIRST_SEEN: {step where first observed}
    ACTION: {what to do differently}
  </session_warning>
  ```

  ### SL-4: Session learnings reset on phase boundary — new phase starts with a clean session
  **Rationale:** Learnings from Phase N may not apply to Phase N+1. Each phase starts fresh. Persistent cross-phase learnings belong in `.planning/memory/` topic files, not session learnings.

  ### SL-5: JSON format uses a structured schema with required fields
  **Rationale:** Consistent schema enables programmatic reading and writing by workflows.
  **Schema:**
  ```json
  {
    "session_id": "string — unique session identifier",
    "phase": "number — current phase number",
    "started": "ISO 8601 timestamp",
    "issues": [
      {
        "pattern": "string — description of the recurring issue",
        "occurrences": "number — count of times observed",
        "first_seen": "string — step/agent where first observed",
        "last_seen": "string — step/agent where most recently observed",
        "severity": "LOW | MEDIUM | HIGH",
        "injected": "boolean — whether a session_warning has been injected"
      }
    ]
  }
  ```

  ### SL-6: Severity is determined by impact on pipeline progress — not by frequency alone
  **Rationale:** A LOW-severity issue occurring 5 times is still LOW severity. Frequency triggers injection; severity determines urgency. HIGH = blocks pipeline progress. MEDIUM = degrades output quality. LOW = cosmetic or minor.
</rules>

## <patterns>
  ### SL-PATTERN-1: Issue Detection and Injection
  **Trigger:** An agent returns with a finding that matches a known pattern in session-learnings.json.
  **Steps:**
  1. After agent return, check if any findings match existing patterns in session-learnings.json
  2. If match: increment occurrences count, update last_seen
  3. If new: add new entry with occurrences=1
  4. If occurrences >= 2 and not yet injected: set injected=true, add `<session_warning>` to next dispatch
  **Outcome:** Recurring issues are automatically surfaced to subsequent agents.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "Phase 57 workflows (all 27+ workflows)",
      via: "<telemetry_hooks> and session learning injection",
      uses: "SL-2 trigger rule and SL-3 injection format for within-session learning"
    },
    {
      file: "specnode/workflows/yolo-phase.md",
      via: "orchestrator session tracking",
      uses: "SL-4 reset rule for phase boundary resets"
    }
  ]
</consumers>
