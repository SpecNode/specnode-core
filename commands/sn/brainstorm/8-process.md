---
name: sn:brainstorm-process
cli: sn brainstorm process
version: 1.0.0
description: "Create numbered process steps with sub-steps and auto-generated Mermaid flowcharts"
scope: PROJECT
argument-hint: "<name> <process-title>"
argument-instructions: |
  First argument is the session name.
  Remaining text is the process title/topic.
  Example: /sn:brainstorm-process feature-idea User onboarding flow
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Create or extend a process document with numbered steps, sub-steps using
  decimal numbering, actor assignments, conditions, and auto-generated Mermaid
  flowcharts embedded in the file.
</intent>

## <capability>
  ROLE: IDEATION_FACILITATOR
  SUITABILITY: BEST_REASONING
</capability>

## <execution_context>
  REFERENCES: ["@specnode/references/brainstorm-workspace-spec.md"]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
</context>

## <logic>
  1. Parse $ARGUMENTS for session name and process title.
     If no session name: "Usage: `/sn:brainstorm-process <name> <process-title>`" -- exit.
     If no process title: "Usage: provide a process title after the session name." -- exit.

  2. Verify session exists. If missing: "Session '{name}' not found." -- exit.
  3. Read SESSION.yaml. If status is "closed": prompt to resume first -- exit.

  4. Generate process slug from the title (kebab-case, max 40 chars).

  5. Check if process file already exists at `processes/{slug}.md`.
     If exists: read the existing file and extend it with new steps (append mode).
     If new: create fresh process file.

  6. Build the process document. For a new process:
     a. Read all notes in notes/ directory. Identify sequential activities implied by the notes. Organize into 3-8 ordered steps with a clear start-to-finish flow. In YOLO mode, derive all steps entirely from existing notes and PROBLEM.md without user interaction. In interactive mode, present the derived steps and let the user confirm, add, or remove steps.
     b. For each main step, identify sub-steps where applicable (1.1, 1.2, etc.).
     c. For each step, capture:
        - Step number (decimal: 1, 1.1, 1.2, 2, 2.1, 2.1.1)
        - Description (1-2 sentences)
        - Actor (who performs this step)
        - Conditions (IF/ELSE branching logic, if applicable)
        - discovered-from: note number(s) that inspired this step (if any)
        - leads-to: other process file names this step connects to (if any)
     d. Auto-generate a Mermaid flowchart from the step structure. For each step, create a Mermaid node with ID `S{step_number_with_dots_replaced_by_underscores}` (e.g., step 1.1 becomes `S1_1`) and label `[{step_number}: {first 30 chars of description}]`. Connect nodes sequentially: each step's node connects to the next step's node. Steps with IF/ELSE conditions use decision diamond syntax `{description?}` with `|Yes|` and `|No|` edge labels. Maximum 20 nodes per diagram — if more steps exist, group into subgraphs by major step number (subgraph for step 1 and all 1.x sub-steps, subgraph for step 2 and all 2.x sub-steps, etc.).

     Note: Process flowcharts use `flowchart LR` (left-to-right) for horizontal readability. This is an intentional deviation from DiagramGenerator.ts which uses `graph TB`. Both are valid Mermaid syntax.

  7. Write the process file at `processes/{slug}.md`:
     ```markdown
     # Process: {title}
     > Created: {timestamp}
     > Steps: {count}
     > Sub-steps: {count}

     ## Steps

     ### 1. {description}
     **Actor:** {actor}
     **Discovered from:** note {NN}

     #### 1.1 {sub-step description}
     **Conditions:** IF {condition} THEN proceed; ELSE skip to step 2

     ### 2. {description}
     **Actor:** {actor}
     **Leads to:** {other-process}

     ## Flowchart

     ```mermaid
     flowchart LR
       S1[1: Description] --> S1_1[1.1: Sub-step]
       S1 --> S1_2[1.2: Sub-step]
       S1_1 --> S2[2: Description]
       S1_2 --> S2
       S2 --> S3{3: Decision?}
       S3 -->|Yes| S3_1[3.1: If yes]
       S3 -->|No| S3_2[3.2: If no]
     ```
     ```

  8. Update SESSION.yaml: update last_activity, append "brainstorm-process" to tools_used. If phase is "explore", advance to "research" (or keep at current phase if already beyond).

  9. Update PROGRESS.md with process count and activity entry.

  10. Display summary: process title, step count, sub-step count, Mermaid diagram preview.
</logic>

## <contract_out>
  PRODUCED_STATE: "Process file created in .specnode/brainstorms/{name}/processes/"
  ARTIFACTS: ["processes/{slug}.md"]
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Process file exists with numbered steps",
    "Sub-steps use decimal numbering (1.1, 1.2)",
    "Embedded Mermaid flowchart reflects step structure",
    "Mermaid syntax is valid (flowchart LR with correct node/edge syntax)",
    "Steps reference source notes where applicable",
    "Maximum 20 nodes per diagram respected"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.20"
  COST_MODEL: "BEST_REASONING"
</budget>
