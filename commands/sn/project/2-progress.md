---
name: sn:project-progress
cli: sn project progress
version: 2.0.0
description: Check project progress with full pipeline detection, milestone grouping, and smart routing
scope: PROJECT
allowed-tools:
  - Read
  - Bash
  - Glob
  - Grep
  - AskUserQuestion
---

## <intent>
  Show the user exactly where their project stands and tell them what to do next.
  No ambiguity — a single glance at the output should answer "what should I work on?"
  v2.0.0: Full 8-stage pipeline detection, milestone-aware grouping, recent activity, YOLO awareness.
</intent>

## <capability>
  ROLE: STRATEGIC_PLANNER
  SUITABILITY: CHEAPEST
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: []
  <!-- Fully self-contained. All routing logic is frozen steps. -->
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
  ### Frozen Steps — Gather State

  1. Verify project exists:
     ```bash
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     ```
     If missing: "No SpecNode project found. Run `/sn:project-new` first." — exit.

  2. Read core state files:
     - `.planning/STATE.md` — current milestone, active phase, recent activity, key decisions, blockers
     - `.planning/ROADMAP.md` — full phase list with statuses and milestone groupings
     - `.planning/PROJECT.md` — project name and description (first 10 lines)

  ### Frozen Steps — 8-Stage Pipeline Detection

  3. Scan phase directories for full pipeline state. For each phase directory, detect all 8 artifact types:

     ```bash
     for dir in .planning/phases/*/; do
       name=$(basename "$dir")
       num=$(echo "$name" | grep -oE '^[0-9]+(\.[0-9]+)?')

       has_context=$(ls "$dir"*-CONTEXT.md 2>/dev/null | head -1)
       has_research=$(ls "$dir"*-RESEARCH.md 2>/dev/null | head -1)
       has_plan=$(ls "$dir"*[0-9]-PLAN.md 2>/dev/null | head -1)
       has_hardened=$(ls "$dir"*-HARDENED-PLAN.md 2>/dev/null | head -1)
       has_frozen=$(ls "$dir"*-PLAN-FROZEN.md 2>/dev/null | head -1)
       has_summary=$(ls "$dir"*-SUMMARY.md 2>/dev/null | head -1)
       has_verification=$(ls "$dir"*-VERIFICATION.md 2>/dev/null | head -1)

       echo "$num|$name|${has_context:+1}|${has_research:+1}|${has_plan:+1}|${has_hardened:+1}|${has_frozen:+1}|${has_summary:+1}|${has_verification:+1}"
     done
     ```

     Additionally, check ROADMAP.md `[x]` markers to detect SHIPPED status for each phase.
     A phase is SHIPPED if its line in the ROADMAP Milestones section or Phases section has `[x]`.

     **Stage resolution** — report the HIGHEST completed stage per phase:

     | Priority | Stage | Artifact | Status Label |
     |----------|-------|----------|-------------|
     | 8 | shipped | ROADMAP `[x]` marker | SHIPPED 🚀 |
     | 7 | verified | `{N}-VERIFICATION.md` | VERIFIED ✅ |
     | 6 | executed | `{N}-SUMMARY.md` | EXECUTED 🔨 |
     | 5 | frozen | `{N}-PLAN-FROZEN.md` | FROZEN 🧊 |
     | 4 | hardened | `{N}-HARDENED-PLAN.md` | HARDENED 🛡️ |
     | 3 | planned | `{N}-*-PLAN.md` (numbered) | PLANNED 📋 |
     | 2 | researched | `{N}-RESEARCH.md` | RESEARCHED 🔬 |
     | 1 | discussed | `{N}-CONTEXT.md` | DISCUSSED 💬 |
     | 0 | — | none | PENDING ⬜ |

     **Artifact trail** — build an emoji string showing ALL completed stages (not just highest):
     - 💬 if CONTEXT exists
     - 🔬 if RESEARCH exists
     - 📋 if any numbered PLAN exists
     - 🛡️ if HARDENED-PLAN exists
     - 🧊 if PLAN-FROZEN exists
     - 🔨 if SUMMARY exists
     - ✅ if VERIFICATION exists
     - 🚀 if SHIPPED
     - `—` if no artifacts at all

     **YOLO detection** — A phase was YOLO'd if it has CONTEXT + RESEARCH + PLAN + SUMMARY but does NOT have HARDENED-PLAN and does NOT have PLAN-FROZEN. This means it ran the full discuss→research→plan→execute pipeline without the hardening/freezing steps. If detected, append ` ⚡` to the stage label (e.g., "EXECUTED 🔨 ⚡").

  ### Frozen Steps — Milestone-Aware Counting

  4. Parse milestone groupings from ROADMAP.md:
     - Extract milestones from the `## Milestones` section. Each line has format:
       `- [x] **{version} {name}** -- Phases {range} (status)`
     - Map each phase number to its milestone version.
     - For each milestone, compute:
       - `total`: number of phases in that milestone
       - `shipped`: phases with ROADMAP `[x]` marker
       - `verified`: phases with VERIFICATION.md
       - `executed`: phases with SUMMARY.md
       - `percentage`: shipped / total * 100 (for completed milestones) or highest-stage / total * 100 (for active)
     - Identify the **active milestone** — the first milestone that is NOT fully shipped.
     - Compute overall progress: total shipped across all milestones / total phases across all milestones.

  5. Check for stale handoff:
     ```bash
     test -f .continue-here.md && echo "found" || echo "none"
     ```

  6. Check for pending todos:
     ```bash
     test -f .planning/TODOS.md && grep -c "- \[ \]" .planning/TODOS.md 2>/dev/null || echo "0"
     ```

  ### Frozen Steps — Display Progress

  7. Display milestone-aware progress report:

     ```
     ## {Project Name} — Progress

     Milestone: {active milestone version} — {active milestone name}
     Progress:  {shipped_count}/{total_in_milestone} phases shipped ({percentage}%)
     ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░ {percentage}%
     ```

     **Active milestone detail** — expand with full phase table:
     ```
     ### {version} Phases
     | # | Phase | Stage | Artifacts |
     |---|-------|-------|-----------|
     | {N} | {phase name} | {stage label} | {artifact emoji trail} |
     ```

     **Completed milestones** — collapse into one-liners:
     ```
     ### Completed Milestones
     - {version} {name}: {total}/{total} phases ✅
     ```

     **Future milestones** — collapse into one-liners:
     ```
     ### Upcoming Milestones
     - {version} {name}: {total} phases planned
     ```

     **Recent activity section** — extract from STATE.md:
     ```
     ### Recent Activity
     - Last: {last_updated date} — {last activity description from STATE.md Session Continuity}
     - Decisions: {count from Accumulated Context Key Decisions section, count lines starting with "- ["}
     - Todos: {pending_count} pending
     - Blockers: {blockers from STATE.md Blockers section, or "None"}
     ```

  ### Frozen Steps — Route to Next Action

  8. Determine next action based on project state (first matching rule wins).
     Apply rules against the **active milestone** phases only. Scan phases in order (lowest number first).

     **Rule 1 — Stale handoff exists:**
     → "You have an unfinished session. Run `/sn:session-resume` to pick up where you left off."

     **Rule 2 — A phase has SUMMARY but no VERIFICATION (needs verification):**
     → "Phase {N} is built but not verified. Run `/sn:phase-verify {N}` to validate."

     **Rule 3 — A phase has FROZEN plan but no SUMMARY (needs execution):**
     → "Phase {N} has a frozen plan ready. Run `/sn:phase-execute {N}` to build it."

     **Rule 4 — A phase has HARDENED plan but no FROZEN (needs freezing):**
     → "Phase {N} is hardened but not frozen. Run `/sn:phase-freeze-plan {N}` to lock it."

     **Rule 5 — A phase has PLAN but no HARDENED (needs assessment):**
     → "Phase {N} is planned but not hardened. Run `/sn:phase-assess-plan {N}` to red-team it."

     **Rule 6 — A phase has RESEARCH but no PLAN (needs planning):**
     → "Phase {N} has research but no plan. Run `/sn:phase-plan {N}` to create the plan."

     **Rule 7 — A phase has CONTEXT but no RESEARCH (needs research):**
     → "Phase {N} is discussed but not researched. Run `/sn:phase-research {N}` to investigate."

     **Rule 8 — A phase is VERIFIED but not SHIPPED (needs transition):**
     → "Phase {N} is verified but not shipped. Run `/sn:phase-transition {N}` to mark it complete."

     **Rule 9 — Next unstarted phase exists in ROADMAP:**
     → "Next up: Phase {N} — {description}. Run `/sn:phase-discuss {N}` to start."

     **Rule 10 — All phases in active milestone shipped:**
     → "All {version} phases shipped! Run `/sn:milestone-audit` to review the milestone."

     **Rule 11 — No phases in ROADMAP:**
     → "Roadmap is empty. Run `/sn:roadmap-add` to add work or `/sn:milestone-new` for a fresh cycle."

  9. Display the routed suggestion prominently:
     ```
     ### Next Action
     → {suggestion from step 8}
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "User sees full project status with 8-stage pipeline, milestone grouping, and knows exactly what to do next"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "User runs the suggested next command"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.95
  VALIDATION: [
    "STATE.md and ROADMAP.md were read successfully",
    "All 8 artifact types are detected per phase (not just 4)",
    "Phases are grouped by milestone with per-milestone progress",
    "Completed milestones are collapsed into one-liners",
    "Artifact emoji trail accurately reflects files on disk",
    "YOLO'd phases are detected (has plan+summary but no hardened/frozen)",
    "Exactly one next action was suggested",
    "Routing rules are applied in priority order (1-11)",
    "Progress bar matches actual completion percentage"
  ]
  ALTERNATIVES: []
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.05"
  COST_MODEL: "CHEAPEST"
</budget>
