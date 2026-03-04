---
name: agent-handoff-protocol
version: 1.0.0
description: "Standardized inter-agent context passing — agents pass artifacts by reference, not by summary"
domain: pipeline
authority: "Agent-to-agent data transfer format, artifact referencing, context inheritance"
token-estimate: 600
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Agent-to-agent handoff message format",
    "Artifact referencing (by file path, not by content)",
    "Context inheritance across pipeline stages",
    "Handoff validation as part of workflow preflight"
  ]
  DOES_NOT_COVER: [
    "Agent internal execution logic",
    "Workflow orchestration step types (see workflow template)",
    "Error recovery after handoff failure"
  ]
  CONSULT_WHEN: "Building multi-agent workflows where one agent's output feeds directly into another agent's input. Especially relevant for 3+ agent pipelines."
</scope>

## <rules>
  ### HAND-1: Agents pass artifacts by FILE PATH reference, never by inline content
  The receiving agent reads the file itself. This preserves full fidelity — no summarization, no truncation, no "telephone game" information loss.
  **Rationale:** Inline content summaries lose detail with each hop. A 500-line PLAN.md becomes a 50-line summary becomes a 5-line description. File references preserve the original.

  ### HAND-2: Handoff messages use structured format
  Every handoff includes these fields:
  ```
  HANDOFF:
    FROM: {sending agent name}
    TO: {receiving agent name}
    CONTEXT_TYPE: artifact_ref | inline_data | file_list
    PAYLOAD: {content — file path, small data block, or list of paths}
    ARTIFACTS: [{list of file paths the receiving agent should read}]
    CONSTRAINTS: {inherited constraints — the receiving agent cannot relax these}
  ```
  **Rationale:** Structured format is machine-parseable and prevents ambiguous free-text handoffs that lose critical context.

  ### HAND-3: CONTEXT_TYPE determines how PAYLOAD is interpreted
  - `artifact_ref`: PAYLOAD is a single file path. The receiving agent reads this file as its primary input.
  - `inline_data`: PAYLOAD is a small structured data block (<500 tokens). Used for metadata, configuration, or status flags.
  - `file_list`: PAYLOAD is a list of file paths. The receiving agent reads all of them.
  **Rationale:** Distinguishing context types lets the receiving agent decide priority — read the main artifact first, scan the file list second, use inline data for routing.

  ### HAND-4: CONSTRAINTS are inherited — agents cannot relax them, only add
  If the sending agent operates under constraint C, the receiving agent also operates under C. The receiving agent can add constraint D, but cannot remove C.
  **Rationale:** Prevents agents from dropping safety constraints during multi-agent pipelines. Security constraints in particular must propagate through the entire chain.

  ### HAND-5: Workflow validates ARTIFACTS paths exist before dispatching next agent
  Before sending the handoff, the workflow checks that every listed ARTIFACT file exists and is non-empty. This is part of the `<preflight>` section in the workflow template.
  **Rationale:** Prevents wasted API calls on agents that will fail because their input doesn't exist. Fail fast, fail cheap.

  ### HAND-6: Handoff protocol is OPT-IN
  Simple 2-agent pipelines can use direct SPAWN INPUT without formal handoff structure. Complex 3+ agent chains SHOULD use handoff for reliability and traceability.
  **Rationale:** Not every pipeline needs the overhead. A simple researcher → planner flow works fine with SPAWN INPUT. A researcher → planner → checker → executor → verifier chain benefits from formal handoff tracking.
</rules>

## <examples>
  ### Example 1: Planner to Executor Handoff
  **Context:** The plan-phase workflow has completed planning. The planner produced PLAN.md. Now the executor needs to receive it.
  **Handoff:**
  ```
  HANDOFF:
    FROM: sn-planner
    TO: sn-executor
    CONTEXT_TYPE: artifact_ref
    PAYLOAD: ".planning/phases/15-auth/15-01-PLAN.md"
    ARTIFACTS: [
      ".planning/phases/15-auth/15-01-PLAN.md",
      ".planning/PROJECT.md",
      ".planning/REQUIREMENTS.md"
    ]
    CONSTRAINTS: "Project constraints from PROJECT.md. Plan is approved — execute faithfully."
  ```
  **Result:** The executor reads PLAN.md directly — no summarization loss. It has the full plan with all task details, acceptance criteria, and wave structure.

  ### Example 2: Executor to Verifier Handoff
  **Context:** Execution is complete. The executor produced SUMMARY.md and modified codebase files. The verifier needs to check the work.
  **Handoff:**
  ```
  HANDOFF:
    FROM: sn-executor
    TO: sn-verifier
    CONTEXT_TYPE: file_list
    PAYLOAD: [
      ".planning/phases/15-auth/15-SUMMARY.md",
      ".planning/phases/15-auth/15-01-PLAN.md"
    ]
    ARTIFACTS: [
      ".planning/phases/15-auth/15-SUMMARY.md",
      ".planning/phases/15-auth/15-01-PLAN.md",
      ".planning/ROADMAP.md",
      ".planning/REQUIREMENTS.md"
    ]
    CONSTRAINTS: "Verify against PLAN.md acceptance criteria. Read-only — do NOT modify any files."
  ```
  **Result:** The verifier reads PLAN.md for acceptance criteria and SUMMARY.md for executor claims, then independently verifies by reading actual code files.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "specnode/workflows/*.md",
      reason: "All multi-agent workflows reference handoff protocol for inter-agent context passing"
    },
    {
      file: "specnode/templates/workflow.md",
      reason: "Workflow template defines HANDOFF step type referencing this protocol"
    },
    {
      file: "specnode/templates/agent.md",
      reason: "Agent template upstream/downstream sections align with handoff schema"
    }
  ]
</consumers>
