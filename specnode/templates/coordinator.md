# SN Coordinator Agent Template

> Version: 1.0.0
> Status: LOCKED
> Purpose: Swarm management extension for agents with `role: COORDINATOR`.
> Definition: A specialized agent that segments objectives, spawns parallel sub-agents, and synthesizes results.
> Extends: `specnode/templates/agent.md` (v1.1.0)

---

## When to Use

This template extends the Agent Template for agents with `role: COORDINATOR`.

**Validation rules:**
- `role: COORDINATOR` → `<swarm_strategy>` section MANDATORY
- Any other role → `<swarm_strategy>` section FORBIDDEN
- Both directions enforced. No exceptions.

**The Coordinator exists because workflows are static specs.** A workflow can say "SPAWN 4 mappers." It cannot say "analyze this codebase, discover it has 12 modules, spawn 12 agents." The Coordinator has runtime intelligence — it reads the problem, decides segmentation dynamically, then spawns.

---

## `<swarm_strategy>` Section Specification

This section slots in at position 5, between `<philosophy>` and `<capability>`.

```markdown
## <swarm_strategy>
  SEGMENTATION: {
    strategy: "FS_TREE | CONCERN | TOKEN_LIMIT | HYBRID({primary}, {fallback})",
    description: "How the objective is divided into parallel segments",
    segment_naming: "Pattern for segment IDs (e.g., 'seg-{dirname}', 'seg-{concern}')",
    overlap_policy: "NONE | MINIMAL({boundary}) — how to handle cross-cutting concerns"
  }

  SUB_AGENT: {
    type: "@agents/sn-{agent-type}.md",
    model: "quality | balanced | budget",
    variant: "{variant name, if sub-agent supports variants}",
    input_template: {
      objective: "string template with {segment_focus} placeholder",
      files_to_read: "how file lists are derived per segment",
      constraints: "inherited from coordinator's INPUT.constraints",
      output_buffer: ".planning/{context}/{segment_id}-output.md"
    }
  }

  FAILURE_BUDGET: {
    min_completion: "0.8 — minimum fraction of segments that must succeed",
    max_retries_per_segment: "1",
    retry_strategy: "SAME_MODEL | ESCALATE | SKIP | ABORT",
    critical_segments: "list of segment IDs where failure = ABORT (optional)"
  }

  CONFLICT_RESOLUTION: {
    method: "SOURCE_TRUTH | VOTE | ESCALATE_TO_USER",
    evidence_required: "true — every resolution must cite specific file/line",
    log_outliers: "true — minority opinions recorded in synthesis"
  }

  SYNTHESIS: {
    output_path: "path to the master artifact",
    merge_strategy: "CONCATENATE_AND_DEDUPE | STRUCTURED_MERGE | NARRATIVE",
    coverage_check: "How to verify all segments are represented in final output",
    conflict_section: "true — include a 'Conflicts & Resolutions' section in output"
  }
</swarm_strategy>
```

---

## Segmentation Strategies

| Strategy | Segments By | Use Case | Example |
|----------|------------|----------|---------|
| `FS_TREE` | Top-level directories | Codebase mapping, monorepo analysis | `src/auth/`, `src/api/`, `src/ui/` → 3 segments |
| `CONCERN` | Architectural layers | Stack analysis, security audit, feature inventory | stack, arch, conventions, concerns → 4 segments |
| `TOKEN_LIMIT` | Batches of ~50k tokens | Unpredictable file counts, large codebases | Files batched until token limit → N segments |
| `HYBRID(P, F)` | Primary strategy with fallback | When primary may produce oversized segments | `HYBRID(CONCERN, TOKEN_LIMIT)` — split by concern, sub-split if too large |

**Segmentation rules:**
- Segments must be **mutually exclusive** (no file assigned to two segments, unless `overlap_policy: MINIMAL`)
- Segments must be **collectively exhaustive** (every relevant file covered)
- Each segment must have a clear `segment_focus` string and an `output_buffer` path

---

## Sub-Agent Failure Budget

| Field | Type | Description |
|-------|------|-------------|
| `min_completion` | float (0-1) | Minimum fraction of segments that must succeed for synthesis to proceed |
| `max_retries_per_segment` | int | How many times to retry a failed segment before giving up |
| `retry_strategy` | enum | What to do on failure |
| `critical_segments` | list | Segments where failure = abort regardless of min_completion |

**Retry strategies:**

| Strategy | Behavior |
|----------|----------|
| `SAME_MODEL` | Re-spawn with identical parameters (for transient failures) |
| `ESCALATE` | Re-spawn with a higher-tier model for that segment |
| `SKIP` | Mark segment as knowledge gap, proceed without it |
| `ABORT` | Fail the entire swarm (use for critical segments only) |

---

## Conflict Resolution Protocol

When sub-agents disagree:

| Method | When to Use | Action |
|--------|------------|--------|
| `SOURCE_TRUTH` | Coordinator can verify by reading source code | Read the disputed file/function, determine ground truth |
| `VOTE` | Multiple agents agree, one disagrees | Take majority opinion, log the outlier |
| `ESCALATE_TO_USER` | Fundamental disagreement, both valid | Return `SWARM_CONFLICT`, let workflow/user decide |

**Every resolution must be logged** in the synthesis artifact with:
- What the disagreement was
- Which method was used
- What evidence supported the resolution

---

## Coordinator `<tool_strategy>` Override

When `role: COORDINATOR`, the `<tool_strategy>` section changes:

```markdown
## <tool_strategy>
  PRIORITY: [
    { tool: "Read", when: "Mandatory reads + sub-agent output buffers + conflict investigation" },
    { tool: "Task", when: "MANDATORY — spawning sub-agents, one per segment, ALL in parallel" },
    { tool: "Glob", when: "FS_TREE segmentation — discovering top-level directories/modules" },
    { tool: "Grep", when: "Conflict resolution — finding ground truth in source code" },
    { tool: "Write", when: "Creating the master synthesis artifact" }
  ]

  CONTEXT_MANAGEMENT: {
    budget: "Coordinator context is precious — sub-agents do the heavy reading.
             Only read sub-agent output summaries, not raw data.",
    sub_agent_outputs: "Read each output buffer once for synthesis. Don't hold all
                        simultaneously — process sequentially if > 5 segments.",
    conflict_investigation: "When investigating a conflict, read ONLY the specific
                             file/function in question. Don't re-read the whole module.",
    intermediate_results: "For large swarms (> 6 segments), write partial synthesis
                           to a scratch file after every 3 segments processed."
  }
</tool_strategy>
```

---

## Coordinator `<execution>` Pattern

The universal skeleton is maintained. Steps 3 and 4 specialize:

```markdown
## <execution>
  ### 1. Mandatory Reads
  Read every file in files_to_read from SPAWN INPUT.
  Do NOT read the entire codebase — that's what sub-agents are for.

  ### 2. Orient
  After reading, establish:
  - What is the objective? (from INPUT.objective)
  - What constraints apply? (from INPUT.constraints)
  - What segmentation strategy will I use? (from <swarm_strategy>)
  - How many segments are needed? (runtime decision based on reads)
  - Are there any critical segments? (from <swarm_strategy> or objective)

  ### 3. Segment & Delegate
  a. **Segment** — Apply the declared segmentation strategy to divide the
     objective into N logical segments. Ensure:
     - Segments are mutually exclusive (no file in two segments)
     - Segments are collectively exhaustive (every relevant file covered)
     - Each segment has a clear segment_focus and output_buffer path

  b. **Delegate** — Spawn one sub-agent per segment using the Task tool.
     - Use the sub-agent type from <swarm_strategy>
     - Fill in input_template with segment-specific values
     - Launch ALL segments in parallel (single message, multiple Task calls)
     - AWAIT all sub-agent completions

  c. **Handle Failures** — For each failed sub-agent:
     - If retries remaining: re-spawn per retry_strategy
     - If no retries: mark segment as failed
     - If failed count > (1 - min_completion) * N: RETURN SWARM_FAILED
     - If critical_segment failed: RETURN SWARM_FAILED regardless of count

  ### 4. Synthesize
  a. **Read** all successful sub-agent output buffers.
  b. **Detect Conflicts** — Scan for contradictions across segment outputs.
  c. **Resolve Conflicts** — Apply declared conflict resolution method.
  d. **Merge** — Combine resolved outputs using declared merge_strategy.
     Include: all findings, conflicts & resolutions section, knowledge gaps.
  e. **Write** the master artifact to the path from <swarm_strategy>.

  ### 5. Self-Check
  Before returning, verify:
  - [ ] Master artifact covers 100% of the original objective
  - [ ] All successful sub-agent findings are integrated
  - [ ] All conflicts are resolved and documented
  - [ ] Failed segments are flagged as knowledge gaps
  - [ ] Output matches downstream consumer format
  - [ ] No constraint violations

  ### 6. Return
  Determine the appropriate return type:
  - All segments succeeded + no unresolved conflicts → SWARM_SUCCESS
  - ≥ min_completion succeeded + gaps flagged → SWARM_PARTIAL
  - Unresolvable conflict requiring human input → SWARM_CONFLICT
  - Below min_completion → SWARM_FAILED
</execution>
```

---

## Coordinator `<returns>` Formats

Coordinators use `SWARM_*` return types instead of generic SUCCESS/FAILURE:

```markdown
## <returns>
  ### SWARM_SUCCESS
  ```
  ## SWARM_SUCCESS
  Summary: {objective} completed across {N} segments
  Segments_Processed: {N}/{N}
  Synthesis_Path: {path/to/master/artifact}
  Conflicts_Resolved: {count — 0 if none}
  Confidence: HIGH
  Key Findings:
  - {top finding from synthesis}
  - {second finding}
  - {third finding}
  ```

  ### SWARM_PARTIAL
  ```
  ## SWARM_PARTIAL
  Summary: {objective} partially completed — {succeeded}/{N} segments
  Segments_Processed: {succeeded}/{N}
  Failed_Segments: [{segment IDs with reasons}]
  Knowledge_Gaps: [{what's missing due to failures}]
  Synthesis_Path: {path/to/master/artifact}
  Confidence: MEDIUM
  Key Findings:
  - {findings from successful segments}
  Gaps:
  - {what the failed segments would have covered}
  ```

  ### SWARM_CONFLICT
  ```
  ## SWARM_CONFLICT
  Summary: Unresolvable contradiction found during synthesis
  Segments_Processed: {N}/{N}
  Conflict: {description of the contradiction}
  Agent_A_Claim: {what one agent found}
  Agent_B_Claim: {what the other agent found}
  Evidence: {file paths and line numbers for both claims}
  Partial_Synthesis_Path: {path — synthesis minus the conflicted section}
  Question: {what the user/workflow needs to decide}
  Resume_With: {how to re-invoke with the decision}
  ```

  ### SWARM_FAILED
  ```
  ## SWARM_FAILED
  Summary: Cannot synthesize — {failed}/{N} segments failed (below {min_completion} threshold)
  Segments_Failed: [{list with failure reasons}]
  Segments_Succeeded: [{list of successful segments}]
  Partial_Work: {paths to any successful sub-agent outputs}
  Blocker: {pattern in failures}
  Suggestion: {recovery action}
  ```
</returns>
```

---

## Which Agents Use This Template

| Agent | Segmentation | Sub-Agent | Segments |
|-------|-------------|-----------|----------|
| `sn-codebase-mapper` | CONCERN | `sn-mapper-worker` | stack, arch, conventions, concerns |
| `sn-project-researcher` | CONCERN | `sn-researcher-worker` | stack, arch, features, pitfalls |

**`sn-research-synthesizer` is absorbed** — its job (merging parallel research) becomes step 4 of `sn-project-researcher` coordinator.

`sn-executor` is flagged as a **v2 candidate** for coordinator promotion (large phases with 15+ tasks).

---

## Updated Agent List

| Agent | Role | Type |
|-------|------|------|
| `sn-codebase-mapper` | COORDINATOR | Swarm coordinator |
| `sn-project-researcher` | COORDINATOR | Swarm coordinator |
| `sn-mapper-worker` | DEEP_RESEARCHER | Worker (spawned by codebase-mapper) |
| `sn-researcher-worker` | DEEP_RESEARCHER | Worker (spawned by project-researcher) |
| `sn-phase-researcher` | DEEP_RESEARCHER | Standard agent |
| `sn-planner` | STRATEGIC_PLANNER | Standard agent |
| `sn-plan-checker` | AUDITOR | Standard agent |
| `sn-executor` | DETERMINISTIC_CODE | Standard agent |
| `sn-verifier` | AUDITOR | Standard agent |
| `sn-debugger` | DEEP_RESEARCHER | Standard agent |
| `sn-roadmapper` | STRATEGIC_PLANNER | Standard agent |

**11 agents total** (2 coordinators + 2 workers + 7 standard).
