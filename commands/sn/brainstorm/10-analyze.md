---
name: sn:brainstorm-analyze
cli: sn brainstorm analyze
version: 1.0.0
description: "Run structured analysis frameworks (SWOT, risks, comparison, dependencies, impact-effort) on brainstorm session data"
scope: PROJECT
argument-hint: "<name> [--swot|--risks|--comparison|--dependencies|--impact-effort]"
argument-instructions: |
  First argument is the session name.
  Optional flag selects the analysis framework:
    --swot: Strengths, Weaknesses, Opportunities, Threats
    --risks: Risk register with probability and impact scores
    --comparison: Weighted comparison matrix of alternatives
    --dependencies: Dependency graph with Mermaid visualization
    --impact-effort: Impact/effort matrix for prioritization
  If no flag, present interactive selection with descriptions.
  Example: /sn:brainstorm-analyze feature-idea --swot
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Apply structured analysis frameworks to the brainstorm session data (notes AND
  research), producing formal evaluations that inform decisions.
</intent>

## <capability>
  ROLE: IDEATION_FACILITATOR
  SUITABILITY: BEST_REASONING
</capability>

## <execution_context>
  WORKFLOWS: ["@specnode/workflows/brainstorm-session.md"]
  REFERENCES: ["@specnode/references/brainstorm-workspace-spec.md"]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
</context>

## <logic>
  1. Parse $ARGUMENTS for session name and optional framework flag.
     If no session name: "Usage: `/sn:brainstorm-analyze <name> [--swot|--risks|--comparison|--dependencies|--impact-effort]`" -- exit.

  2. Verify session exists. If missing: "Session '{name}' not found." -- exit.
  3. Read SESSION.yaml. If status is "closed": prompt to resume first -- exit.

  4. If no framework flag provided, present interactive selection:
     ```
     Select analysis framework:
     1. SWOT Analysis (--swot) -- Strengths, Weaknesses, Opportunities, Threats
     2. Risk Register (--risks) -- Identify and score risks by probability and impact
     3. Comparison Matrix (--comparison) -- Score alternatives against weighted criteria
     4. Dependency Graph (--dependencies) -- Map idea dependencies with Mermaid visualization
     5. Impact/Effort Matrix (--impact-effort) -- Prioritize ideas by impact vs effort
     ```
     If running autonomously (YOLO mode) with no framework flag, select --swot and derive all four quadrants (Strengths, Weaknesses, Opportunities, Threats) from the union of all notes and research files. Each quadrant must have at least 2 entries. If the session has fewer than 3 notes AND no research files, display: 'Insufficient data for analysis. Add more notes or run research first.' and exit.

     NOTE: For general idea evaluation without a specific analysis framework, the
     brainstorm-session workflow's Phase B (Evaluation) provides structured
     RECOMMEND/CONSIDER/DEFER/REJECT verdicts using the sn-brainstorm-evaluator
     agent. This complements the 5 specific frameworks above.
     Reference: @specnode/workflows/brainstorm-session.md

  5. Read ALL notes from notes/ directory and ALL research files from research/ directory. Analysis draws from BOTH sources per BRAIN-05.3.

  6. Execute the selected framework:

     **--swot:** Write `analysis/swot.md`:
     ```markdown
     # SWOT Analysis: {session-name}
     > Generated: {timestamp}
     > Source: {N} notes, {N} research files

     ## Strengths
     - {strength} (from note {NN})
     ...

     ## Weaknesses
     - {weakness} (from note {NN})
     ...

     ## Opportunities
     - {opportunity} (from research: {file})
     ...

     ## Threats
     - {threat} (from note {NN} / research: {file})
     ...

     ## Key Takeaways
     {2-3 sentences synthesizing the SWOT into actionable insights}
     ```

     **--risks:** Write `analysis/risks.md`:
     ```markdown
     # Risk Register: {session-name}
     > Generated: {timestamp}

     | # | Risk | Probability | Impact | Score | Mitigation | Source |
     |---|------|-------------|--------|-------|------------|--------|
     | 1 | {risk} | H/M/L | H/M/L | {P*I} | {strategy} | note {NN} |
     ...

     ## Top 3 Risks
     {detailed analysis of the 3 highest-scoring risks}
     ```

     **--comparison:** Write `analysis/comparison.md`:
     First, identify the alternatives to compare (from notes with type "idea" or "opportunity").
     Then derive 3-7 criteria with weights from PROBLEM.md and research (in YOLO mode) or ask the user.
     ```markdown
     # Comparison Matrix: {session-name}
     > Generated: {timestamp}
     > Criteria weights: {list}

     | Alternative | {Criterion 1} (w:{weight}) | {Criterion 2} (w:{weight}) | ... | Weighted Score |
     |-------------|----------------------------|----------------------------|-----|----------------|
     | {idea 1} | {score}/10 | {score}/10 | ... | {weighted total} |
     ...

     ## Recommendation
     {1-2 sentences on the top-scoring alternative and why}
     ```

     **--dependencies:** Write `analysis/dependencies.md`:
     Build a dependency graph from note connections (enables, blocks relationships).
     ```markdown
     # Dependency Graph: {session-name}
     > Generated: {timestamp}

     ## Dependencies
     | From | Relationship | To | Notes |
     |------|-------------|-----|-------|
     | {note NN} | enables | {note MM} | {reason} |
     | {note NN} | blocks | {note MM} | {reason} |

     ## Visualization

     ```mermaid
     graph TD
       N02[02: idea-name] -->|enables| N03[03: idea-name]
       N04[04: idea-name] -.->|blocks| N02
       N02 --- N05[05: idea-name]
     ```

     ## Critical Path
     {Longest dependency chain and its implications}
     ```
     Use solid arrows for `enables`, dashed for `blocks`, plain lines for `related-to`.

     **--impact-effort:** Write `analysis/impact-effort.md`:
     ```markdown
     # Impact/Effort Matrix: {session-name}
     > Generated: {timestamp}

     | Idea | Impact (1-10) | Effort (1-10) | Quadrant | Priority |
     |------|---------------|---------------|----------|----------|
     | {note NN}: {title} | {score} | {score} | {Quick Win/Big Bet/Fill In/Deprioritize} | {1-N} |

     ## Quadrant Summary
     - **Quick Wins (High Impact, Low Effort):** {list}
     - **Big Bets (High Impact, High Effort):** {list}
     - **Fill Ins (Low Impact, Low Effort):** {list}
     - **Deprioritize (Low Impact, High Effort):** {list}

     ## Recommendation
     {Start with quick wins, then evaluate big bets}
     ```

  7. Update SESSION.yaml: update last_activity, append "brainstorm-analyze" to tools_used. If phase is "research" or earlier, advance to "analyze".

  8. Update PROGRESS.md with analysis count and activity entry.

  9. Display summary: framework used, key finding, file path. Suggest next steps.
</logic>

## <contract_out>
  PRODUCED_STATE: "Analysis file created in .specnode/brainstorms/{name}/analysis/"
  ARTIFACTS: ["analysis/{framework}.md"]
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Analysis file exists with framework-specific structure",
    "Analysis draws from both notes AND research",
    "Dependency graph includes valid Mermaid diagram (if --dependencies)",
    "Comparison matrix has weighted scores (if --comparison)",
    "Each finding references its source (note number or research file)",
    "Key takeaways/recommendations section present",
    "Minimum data guard prevents running with insufficient data in YOLO mode"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.25"
  COST_MODEL: "BEST_REASONING"
</budget>
