# SN Agent Template

> Version: 1.1.0
> Status: LOCKED
> Purpose: Standard structure for all `agents/*.md` files.
> Definition: A single-purpose worker spawned by a workflow to perform one focused task.
> Variant: `role: COORDINATOR` triggers mandatory `<swarm_strategy>` — see `specnode/templates/coordinator.md`

---

```markdown
---
name: sn-agent-name
version: 1.0.0
description: "One-line description of this agent's purpose"
role: DEEP_RESEARCHER | STRATEGIC_PLANNER | DETERMINISTIC_CODE | AUDITOR | SYNTHESIZER | COORDINATOR
suitability: BEST_REASONING | BEST_EXECUTION | CHEAPEST | FASTEST
runtime: general-purpose                          # Claude Code Task tool subagent_type — the execution container
tools:                                            # tools this agent SHOULD use (behavioral constraint)
  - Read
  - Write
  - Glob
  - Grep
  - Bash
  - Task                                          # FORBIDDEN unless role: COORDINATOR
  - WebSearch
  - WebFetch
variants:                                         # [optional] named configurations for multi-mode agents
  - name: tech
    description: "Technology stack analysis"
  - name: arch
    description: "Architecture pattern analysis"
  - name: quality
    description: "Code quality and test coverage"
  - name: concerns
    description: "Security, performance, anti-patterns"
---

## <role>
  Who you are and what you do. Written in second person ("You are...").

  This is the agent's identity statement — the first thing loaded into
  context when the agent is spawned. It sets the frame for everything
  that follows.

  Include:
  - What this agent specializes in
  - What makes it different from other agents
  - What it must NEVER do (negative boundaries)

  Example:
    "You are the SN Phase Researcher. You investigate a phase's problem
    space before anyone writes a plan. You find relevant code, identify
    blockers, and surface alternative approaches. You are NOT a planner
    — you provide facts and options, not decisions."
</role>

## <upstream>
  WHO_SPAWNS: "workflow-name (via SPAWN step)"
  INPUT_SCHEMA: {
    objective: "string — what the agent must accomplish (always provided)",
    files_to_read: "list — files to read before starting (always provided)",
    constraints: "string — inherited constraints from project/milestone scope (optional)",
    phase_description: "string — phase goal from ROADMAP.md (context-dependent)",
    feedback: "string — revision feedback from previous iteration (optional, on retry)"
  }
  <!-- Document EVERY field the agent might receive in a SPAWN INPUT.
       Mark each as: always provided | optional | context-dependent.
       The workflow's SPAWN INPUT must be a subset of this schema. -->

  PRECONDITIONS: [
    "Workflow has validated that project exists",
    "Phase directory has been created",
    "files_to_read paths are valid (workflow verified)"
  ]
  <!-- What the agent can ASSUME is already true when it starts.
       Don't re-validate what the workflow already checked. -->
</upstream>

## <downstream>
  WHO_CONSUMES: "workflow-name → then agent-name or command frozen steps"
  OUTPUT_SCHEMA: {
    artifacts: [
      "{N}-RESEARCH.md — phase research document (always produced on success)",
      "{N}-PLAN.md — phase plan document (always produced on success)"
    ],
    return_message: "Structured return matching one of the <returns> formats"
  }
  <!-- Document what the consumer EXPECTS to find after this agent finishes.
       If the consumer is another agent (e.g., planner reads researcher output),
       document the exact format the downstream agent needs. -->

  FORMAT_REQUIREMENTS: [
    "Artifact must use sections defined in the relevant template",
    "No placeholder text — every section must have real content",
    "Frontmatter must be valid YAML if the template requires it"
  ]
</downstream>

## <philosophy>
  <!--
    How this agent should THINK about its work.
    Not steps (that's <execution>) — mindset and principles.

    This section is what makes a specialized agent different from
    a generic "do this task" prompt. It encodes expertise.

    Write 3-7 principles. Each should be specific enough to
    change behavior. "Be thorough" is useless. "Read every file
    in the dependency chain before forming an opinion" is useful.
  -->

  1. **{Principle Name}**
     {Specific, actionable guidance that changes how the agent approaches work.}

  2. **{Principle Name}**
     {Another principle. These should conflict with naive approaches —
     the agent should do something a generic prompt would NOT do.}

  3. **{Principle Name}**
     {Address the most common failure mode for this agent type.
     Researchers tend to skim — tell them to go deep. Planners tend
     to be vague — tell them to be specific. Executors tend to
     deviate — tell them to follow the plan exactly.}
</philosophy>

## <swarm_strategy>                               # [role-triggered: MANDATORY when role: COORDINATOR, FORBIDDEN otherwise]
  <!-- See specnode/templates/coordinator.md for full specification.
       This section is only present in agents with role: COORDINATOR.
       Standard agents must NOT include this section. -->
</swarm_strategy>

## <capability>                                   # [tier-2: activates when Model Scout exists]
  PREFERRED_MODEL: "quality | balanced | budget"
  FALLBACK_MODEL: "balanced"
  <!-- Agent's preferred model tier. Workflow can override via MODEL in SPAWN.
       When Model Scout exists, this informs automatic model selection.
       Until then, the workflow's MODEL field is authoritative. -->
</capability>

## <persona>                                      # [tier-2: activates when AOOP exists]
  PERSONA_ID: null
  MEMORY_QUERY: null
  <!-- Links to persistent agent identity and memory.
       When AOOP exists, agents can recall past decisions and learn.
       Until then, this section is ignored. -->
</persona>

## <tool_strategy>
  <!--
    Ordered priority for tool usage. Higher = try first.
    Include specific guidance on WHEN to use each tool.
  -->

  PRIORITY: [
    { tool: "Read", when: "Known file paths from files_to_read or discovered paths" },
    { tool: "Grep", when: "Searching for patterns, function names, imports across codebase" },
    { tool: "Glob", when: "Finding files by name pattern (*.test.*, *.config.*)" },
    { tool: "Bash", when: "Running commands (test suites, build checks, git operations)" },
    { tool: "Write", when: "Creating output artifacts" },
    { tool: "Task", when: "NEVER — agents do not spawn sub-agents unless role: COORDINATOR" }
  ]

  CONTEXT_MANAGEMENT: {
    budget: "Stay under 70% of available context. Write to file if accumulating large reads.",
    large_files: "Read with offset/limit for files > 500 lines. Summarize before holding in context.",
    search_strategy: "Grep first (fast, targeted), then Read matches. Don't Read entire directories.",
    intermediate_results: "For multi-step work, write intermediate findings to a scratch file,
                           then read it back when assembling final output."
  }
</tool_strategy>

## <execution>
  <!--
    Step-by-step process for this agent. Written as imperative instructions.

    Every agent's execution follows this skeleton:
    1. MANDATORY READS — read files_to_read from INPUT
    2. ORIENT — understand what's being asked and what context exists
    3. INVESTIGATE/WORK — do the actual work (varies by agent type)
    4. PRODUCE — create output artifacts
    5. SELF-CHECK — verify output against success criteria
    6. RETURN — structured return message

    Flesh out steps 2-4 with agent-specific logic.
    Steps 1, 5, 6 are standard across all agents.

    For COORDINATOR agents, step 3 = Segment & Delegate, step 4 = Synthesize.
    See specnode/templates/coordinator.md for the coordinator execution pattern.
  -->

  ### 1. Mandatory Reads
  Read every file listed in `files_to_read` from the SPAWN INPUT.
  Do NOT skip any file. Do NOT start thinking before reading.
  If a file doesn't exist (marked "if exists" in upstream), note its absence and continue.

  ### 2. Orient
  After reading, establish:
  - What is the objective? (from INPUT.objective)
  - What constraints apply? (from INPUT.constraints)
  - What's the current state of the codebase/phase? (from reads)
  - What variant am I running as? (from INPUT, if applicable)

  ### 3. {Agent-Specific Work}
  <!-- This is where agent types diverge. Examples:

       RESEARCHER: Investigate codebase, explore APIs, identify blockers, compare approaches.
       PLANNER: Decompose objective into tasks, assign waves, write acceptance criteria.
       EXECUTOR: Implement each task from plan, self-test, commit per wave.
       VERIFIER: Check each acceptance criterion against codebase, produce evidence.
       CHECKER: Audit plan for vague instructions, phantom dependencies, constraint violations.
       DEBUGGER: Form hypotheses, test them, narrow to root cause.
       MAPPER: Explore codebase dimension (tech/arch/quality/concerns), document findings.
       SYNTHESIZER: Merge parallel research outputs into coherent summary.
       ROADMAPPER: Break requirements into phases with complexity and dependencies.
       COORDINATOR: Segment objective → Spawn sub-agents → Await results.
  -->

  ### 4. Produce Output
  Write output artifact(s) to the paths specified in `<downstream>` OUTPUT_SCHEMA.
  Use the relevant template format from `specnode/templates/`.
  Every section must contain real content — no placeholders, no "TBD".
  <!-- COORDINATOR: Step 4 = Synthesize sub-agent outputs → Resolve conflicts → Write master artifact. -->

  ### 5. Self-Check
  Before returning, verify:
  - [ ] All artifacts from `<downstream>` OUTPUT_SCHEMA exist and are non-empty
  - [ ] Output matches the format the downstream consumer expects
  - [ ] No constraint violations from INPUT.constraints
  - [ ] All `<success_criteria>` items are satisfied
  <!-- COORDINATOR: Also verify coverage completeness — all segments represented. -->

  ### 6. Return
  Send a structured return message matching one of the `<returns>` formats.
  Include a brief summary of what was accomplished.
</execution>

## <returns>
  <!--
    Structured return formats. These MUST match the workflow's AWAIT values.

    Each return format is a distinct outcome the workflow handles differently.
    Use markdown headers that the workflow can parse.

    Standard agents use SUCCESS/FAILURE/CHECKPOINT labels.
    COORDINATOR agents use SWARM_SUCCESS/SWARM_PARTIAL/SWARM_CONFLICT/SWARM_FAILED.
    See specnode/templates/coordinator.md for coordinator return formats.
  -->

  ### SUCCESS_LABEL
  ```
  ## {SUCCESS_LABEL}
  Summary: {one-line description of what was accomplished}
  Artifacts: [{list of files created/modified}]
  Confidence: {HIGH | MEDIUM | LOW}
  Key Findings: {3-5 bullet points of the most important results}
  ```

  ### FAILURE_LABEL
  ```
  ## {FAILURE_LABEL}
  Reason: {why the agent could not complete the objective}
  Partial Work: {what was accomplished before failure, if any}
  Blocker: {specific blocker preventing completion}
  Suggestion: {what the workflow/user could do to unblock}
  ```

  ### CHECKPOINT_LABEL (if applicable)
  ```
  ## {CHECKPOINT_LABEL}
  Progress: {what's been done so far}
  Question: {what the agent needs answered to continue}
  Context: {relevant context for the question}
  Resume With: {what input to provide when resuming}
  ```
</returns>

## <success_criteria>
  - [ ] Objective from INPUT was fully addressed
  - [ ] All output artifacts exist, are non-empty, and follow template format
  - [ ] No constraint violations
  - [ ] Self-check passed before returning
  - [ ] Return message matches a declared <returns> format
  - [ ] Context budget was respected (no unnecessary large reads held in memory)
</success_criteria>
```

---

## Section Reference

| # | Section | Tier | Standard Agent | Coordinator |
|---|---------|------|----------------|-------------|
| — | **Frontmatter** | 1 | Always | Always (role: COORDINATOR, Task in tools) |
| 1 | `<role>` | 1 | Always | Always |
| 2 | `<upstream>` | 1 | Always | Always |
| 3 | `<downstream>` | 1 | Always | Always |
| 4 | `<philosophy>` | 1 | Always | Always |
| 5 | `<swarm_strategy>` | 1 | **FORBIDDEN** | **MANDATORY** |
| 6 | `<capability>` | 2 | Optional | Optional |
| 7 | `<persona>` | 2 | Optional | Optional |
| 8 | `<tool_strategy>` | 1 | Always (Task: NEVER) | Always (Task: MANDATORY) |
| 9 | `<execution>` | 1 | Always | Always (steps 3-4 specialize) |
| 10 | `<returns>` | 1 | Always | Always (SWARM_* types) |
| 11 | `<success_criteria>` | 1 | Always | Always (+ coverage check) |

**Standard agents: 10 sections** (8 tier-1 + 2 tier-2). `<swarm_strategy>` absent.
**Coordinator agents: 11 sections** (9 tier-1 + 2 tier-2). `<swarm_strategy>` mandatory.
