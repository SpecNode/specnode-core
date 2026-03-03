---
name: debug
version: 1.0.0
description: "Structured debug session tracking — problem, hypotheses, investigation log, root cause, and fix"
type: session
output-path: ".planning/debug/{debug_id}-SESSION.md"
produced-by:
  - agent: "sn-session-debug command"
    when: "When the user initiates a debug session via the debug workflow"
consumed-by:
  - agent: "sn-debugger agent"
    reads: "Problem statement, hypotheses, investigation log — to systematically narrow root cause"
  - agent: "user"
    reads: "Full document — to follow debug progress and review root cause analysis"
---

## <purpose>
  Structures the debugging process so that investigation is systematic, not random.
  Without this artifact, debugging is a stream-of-consciousness search that loses
  track of what was already checked, re-tests eliminated hypotheses, and produces
  no record of how the fix was found. DEBUG-SESSION.md forces hypothesis-driven
  investigation and creates an audit trail from symptom to root cause to fix.
</purpose>

## <scaffold>
  # Debug Session: {debug_id}

  > Started: {YYYY-MM-DD HH:MM}
  > Status: INVESTIGATING | RESOLVED | ABANDONED
  > Produced by: sn-session-debug

  ## Problem Statement
  <!-- What is broken and how it manifests.
       Format: 2-3 sentences covering:
       - What the user expected to happen
       - What actually happens (error message, wrong behavior, crash)
       - When it started or what triggered it (if known)
       Be specific: include error messages verbatim, not paraphrased. -->

  ## Reproduction Steps
  <!-- Minimal steps to trigger the issue.
       Format: numbered list.
       Each: "{action to take}"
       Must be reproducible from a clean state.
       If the issue is intermittent, note the reproduction rate (e.g., "fails ~3/10 times").
       If reproduction is unknown, write "Not yet reproduced — investigating." -->

  ## Environment
  <!-- Relevant versions, configuration, and state.
       Format: bulleted list.
       Include:
       - Runtime versions (Node, npm, OS)
       - Relevant config values
       - Git branch and recent commits
       - Any environment variables that might affect behavior
       Only include what's relevant to the problem — not a full system inventory. -->

  ## Hypotheses
  <!-- Numbered list of potential causes with status tracking.
       Format per hypothesis:
       ### H{N}: {hypothesis statement}
       **Status:** TESTING | CONFIRMED | ELIMINATED
       **Evidence:** {what supports or refutes this hypothesis}
       **Test:** {how to confirm or eliminate this hypothesis}

       Rules:
       - Add hypotheses as they emerge during investigation
       - Update status as evidence is gathered
       - Never delete eliminated hypotheses — they document what was ruled out
       - At least 2 hypotheses before starting investigation (avoid tunnel vision) -->

  ## Investigation Log
  <!-- Timestamped entries recording what was checked and what was found.
       Format per entry:
       ### {HH:MM} — {action taken}
       {what was found — specific output, values, or observations}
       → {conclusion: what this means for the hypotheses}

       Rules:
       - Every check gets an entry, even if it found nothing
       - Reference hypothesis numbers (e.g., "supports H2, eliminates H1")
       - Include exact output, not summaries ("error at line 42" not "there was an error")
       - Entries are append-only — never edit previous entries -->

  ## Root Cause
  <!-- When identified: the specific cause with evidence chain.
       Format:
       **Cause:** {specific technical cause — file, line, function, condition}
       **Evidence chain:** {H{N} confirmed → log entry at {HH:MM} → specific finding}
       **Why it wasn't caught:** {what test/check would have caught this earlier}

       If not yet identified, write "Under investigation — see Hypotheses for current status."
       If abandoned, write "Abandoned — {reason}. Best hypothesis: H{N}." -->

  ## Fix Applied
  <!-- What was changed to resolve the issue, or recommendation if not fixed.
       Format:
       **Fix:** {specific change made — file, line, what was changed}
       **Verification:** {how the fix was verified — test run, manual check}
       **Regression risk:** {what could break as a side effect of this fix}

       If not yet fixed, write "Pending — root cause identified, fix not yet applied."
       If the fix is a recommendation (user must apply), describe the recommended change. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/debug/{debug_id}-SESSION.md`
  - [ ] All 7 section headers are present (Problem Statement through Fix Applied)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Problem Statement includes the actual error message or wrong behavior
  - [ ] Hypotheses has at least 2 entries with status (TESTING/CONFIRMED/ELIMINATED)
  - [ ] Investigation Log has timestamped entries referencing hypothesis numbers
  - [ ] Root Cause includes evidence chain or explicitly states "Under investigation"
  - [ ] Fix Applied includes verification method or states "Pending"
</completeness>

## <quality_signals>
  ### Hypotheses
  GOOD: "### H1: Race condition in async todo loading
        **Status:** ELIMINATED
        **Evidence:** Added mutex logging — all loads are sequential, no overlapping calls
        **Test:** Wrapped loadTodos() in timing log, ran 20 times — always sequential

        ### H2: Stale cache returns previous assessment results
        **Status:** CONFIRMED
        **Evidence:** Cache key uses only file path, not content hash — modified todo
        returns cached score until cache TTL expires
        **Test:** Cleared cache manually → correct results. Confirms cache is the issue."
  BAD: "### H1: Something is wrong with the code
        **Status:** TESTING
        **Evidence:** It doesn't work
        **Test:** Try fixing it"
  WHY: "Hypotheses guide investigation. Vague hypotheses produce random searching.
        Specific hypotheses with concrete tests produce systematic elimination
        that converges on root cause."

  ### Investigation Log
  GOOD: "### 14:23 — Checked cache key generation in TodoAssessor.ts:87
        Cache key is `assess:${filePath}` — does NOT include content hash or mtime.
        → Supports H2: stale cache. A modified todo with the same path returns cached score.

        ### 14:28 — Verified by clearing cache and re-running
        `rm -rf .cache/assess/` then `sn todo assess` — all scores now correct.
        → Confirms H2. Eliminates H1 (issue is deterministic, not timing-related)."
  BAD: "### Sometime — Looked at stuff
        Found some things.
        → Not sure."
  WHY: "The investigation log is the evidence chain. Without timestamps and specific
        findings, the debug session cannot be reviewed, reproduced, or learned from.
        Specific entries with hypothesis references create a provable path from
        symptom to root cause."
</quality_signals>
