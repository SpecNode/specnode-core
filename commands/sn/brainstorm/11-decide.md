---
name: sn:brainstorm-decide
cli: sn brainstorm decide
version: 1.0.0
description: "Create a decision record (mini-ADR) capturing the reasoning behind a brainstorm conclusion"
scope: PROJECT
argument-hint: "<name> <decision-topic>"
argument-instructions: |
  First argument is the session name.
  Remaining text is the decision topic.
  Example: /sn:brainstorm-decide feature-idea Choose between REST and GraphQL
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Create a structured decision record (mini-ADR) that documents the context,
  options considered, rationale for the chosen option, consequences, and
  references to the notes, research, and analysis that informed the decision.
</intent>

## <capability>
  ROLE: IDEATION_FACILITATOR
  SUITABILITY: BEST_REASONING
</capability>

## <execution_context>
  WORKFLOWS: ["@specnode/workflows/brainstorm-session.md"]
  REFERENCES: ["@specnode/references/brainstorm-workspace-spec.md"]
  NOTE: DiagramGenerator.ts is referenced as a Mermaid pattern reference only.
  The brainstorm commands do not import or call DiagramGenerator at runtime —
  they are markdown command specs that instruct an AI agent to generate Mermaid
  syntax inline.
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
</context>

## <logic>
  1. Parse $ARGUMENTS for session name and decision topic.
     If no session name: "Usage: `/sn:brainstorm-decide <name> <decision-topic>`" -- exit.
     If no topic: "Usage: provide a decision topic after the session name." -- exit.

  2. Verify session exists. If missing: "Session '{name}' not found." -- exit.
  3. Read SESSION.yaml. If status is "closed": prompt to resume first -- exit.

  4. Determine next decision number: count existing files in decisions/ directory. Next number is count+1, zero-padded to 3 digits (001, 002, 003).

  5. Generate slug from the decision topic (kebab-case, max 40 chars).

  6. Read existing notes, research files, and analysis files to gather context for the decision.

     NOTE: For sessions that completed the full brainstorm-session workflow pipeline,
     the synthesis document at analysis/synthesis.md provides pre-organized themes
     and ranked recommendations. If synthesis exists, incorporate its insights into
     the decision context for richer evidence-backed options.
     Reference: @specnode/workflows/brainstorm-session.md

  7. Build the decision record. Read all notes, research files, and analysis files. Identify evidence relevant to the decision topic. Generate at least 2 options with pros/cons derived from the evidence:
     a. **Context:** Summarize the situation requiring a decision, referencing specific notes by number.
     b. **Options:** For each option, list pros and cons. Reference research or analysis findings where applicable. Each option must cite at least one source (note, research file, or analysis file).
     c. **Decision:** In YOLO mode, select the option with the strongest supporting evidence. In interactive mode, present options and let the user choose.
     d. **Rationale:** Explain why the chosen option was selected, referencing specific analysis findings.
     e. **Consequences:** What this decision enables and what it constrains.
     f. **References:** List all note numbers, research files, and analysis files cited.

  8. Write the decision file at `decisions/{NNN}-{slug}.md`:
     ```markdown
     # Decision {NNN}: {topic}

     > Date: {timestamp}
     > Status: Decided
     > Decider: {user or "autonomous"}

     ## Context
     {situation description with note references}

     ## Options Considered

     ### Option A: {name}
     - **Pros:** {list}
     - **Cons:** {list}
     - **Source:** note {NN}, research/{file}

     ### Option B: {name}
     - **Pros:** {list}
     - **Cons:** {list}
     - **Source:** note {NN}, analysis/{file}

     ## Decision
     **Chosen: Option {X}: {name}**

     ## Rationale
     {why this option was chosen, referencing analysis findings}

     ## Consequences
     - **Enables:** {what this decision unlocks}
     - **Constrains:** {what this decision limits}

     ## References
     - Notes: {NN}, {MM}
     - Research: {file1}, {file2}
     - Analysis: {file1}
     ```

  9. Update referenced notes: for each note referenced in the decision, update its status to "decided" if it was the primary subject. Add a connection with type "related-to" pointing to the decision number.

  10. Update SESSION.yaml: increment decision_count, update last_activity, append "brainstorm-decide" to tools_used. If phase is "analyze" or earlier, advance to "synthesize".

  11. Update PROGRESS.md with decision count and activity entry.

  12. Display summary: decision number, topic, chosen option, key rationale.
</logic>

## <contract_out>
  PRODUCED_STATE: "Decision record created in .specnode/brainstorms/{name}/decisions/"
  ARTIFACTS: ["decisions/{NNN}-{slug}.md"]
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Decision file exists with sequential numbering",
    "Decision file has all sections: Context, Options Considered, Decision, Rationale, Consequences, References",
    "At least 2 options were considered with source citations",
    "References section lists specific note numbers and file names",
    "Referenced notes updated with 'decided' status where applicable"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.20"
  COST_MODEL: "BEST_REASONING"
</budget>
