---
name: sn:brainstorm-close
cli: sn brainstorm close
version: 1.0.0
description: "Consolidate brainstorm workspace into self-contained REPORT.md and close the session"
scope: PROJECT
argument-hint: "<name>"
argument-instructions: |
  First argument is the session name.
  Example: /sn:brainstorm-close feature-idea
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Read the entire brainstorm workspace, synthesize all content (notes, research,
  analysis, decisions, visuals) into a single self-contained REPORT.md, set the
  session status to closed, and suggest next steps (project-new or milestone-new).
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
  1. Parse $ARGUMENTS for session name.
     If empty: "Usage: `/sn:brainstorm-close <name>`" -- exit.

  2. Verify session exists at `.specnode/brainstorms/{name}/`. If missing: "Session '{name}' not found." -- exit.

  3. Read SESSION.yaml. If status is already "closed":
     "Session '{name}' is already closed. REPORT.md exists at `.specnode/brainstorms/{name}/REPORT.md`. Use `/sn:brainstorm-resume {name}` to reopen." -- exit.

  4. Read ALL workspace content. For each file read operation, wrap in error handling:
     - If a note file has corrupted YAML frontmatter (parse error), log a warning: 'Warning: Note {filename} has invalid frontmatter — skipping.' Continue processing remaining notes. Include the skipped note in a 'Skipped Files' footnote at the end of REPORT.md.
     - If a research, analysis, decision, or visual file cannot be read, log a warning and skip it. The report should be generated with whatever data is available.
     - Never fail the entire close operation due to a single corrupted file.

     Read:
     a. PROBLEM.md -- problem framing
     b. All note files from notes/ -- read each file's frontmatter and content
     c. All research files from research/ -- read each file's content
     d. All analysis files from analysis/ -- read each file's content
     e. All decision files from decisions/ -- read each file's content
     f. All visual files from visuals/ -- read Mermaid code blocks
     g. All cross-session links from note frontmatter links_to arrays

  5. Synthesize content into REPORT.md with 13 numbered sections plus an unnumbered 'Cross-Session References' appendix section at the end. The '13 sections' count in BRAIN-08.3 refers to the numbered sections. The Cross-Session References section is present only when `links_to` entries exist in any note.

     Write the report as a SYNTHESIS, not a dump. Target 500-2000 words. Reference individual notes by number but do not reproduce them in full.

     Write `REPORT.md` at `.specnode/brainstorms/{name}/REPORT.md`:

     ```markdown
     # Brainstorm Report: {session-name}

     > Generated: {timestamp}
     > Session: {name}
     > Duration: {created-date} to {close-date}
     > Notes: {count} | Decisions: {count} | Research: {count} | Analysis: {count}

     ## 1. Executive Summary
     {2-3 sentences summarizing the brainstorm outcome. What was explored, what was decided, and what is recommended.}

     ## 2. Problem Statement
     {From PROBLEM.md. The original problem/opportunity that triggered this brainstorm.}

     ## 3. Key Findings
     {Synthesized from notes. 3-7 bullet points covering the most important discoveries and insights. Reference notes by number (e.g., "see note 02.1").}

     ## 4. Ideas & Approaches
     {From explored notes. The main ideas considered, grouped thematically. Brief description of each with note references. Focus on ideas with status "expanded" or "decided", mention "killed" ideas as rejected alternatives.}

     ## 5. Analysis Results
     {From analysis/ files. Summary of each framework that was run. Key numbers and scores. Do not reproduce full analysis -- summarize conclusions.}

     ## 6. Decisions Made
     {From decisions/ files. List each decision with its chosen option and one-sentence rationale. Reference the decision number.}

     ## 7. Recommended Approach
     {Synthesis of findings, ideas, and decisions into a coherent recommended approach. This is the most important section -- it tells the reader what to do next.}

     ## 8. Mermaid Visuals
     {Embed the most relevant Mermaid diagrams from visuals/ directory. Include at minimum the mind map (if generated). Include dependency graph if connections exist. Use inline Mermaid code blocks.}

     ```mermaid
     {embedded diagram source from visuals/}
     ```

     ## 9. Risks & Concerns
     {From risk analysis (if run) and notes with type "concern". List top 3-5 risks with mitigation strategies.}

     ## 10. Dependencies
     {From dependency analysis (if run) and note connections. What must happen before the recommended approach can proceed.}

     ## 11. Open Questions
     {Notes with type "question" and status not "decided" or "killed". Unresolved items that need answers before proceeding.}

     ## 12. Scope Estimate
     {Rough sizing of the recommended approach: S/M/L complexity, estimated number of phases or tasks, key resources needed.}

     ## 13. Next Steps
     {Actionable next steps. Always include:}
     - To create a project from this brainstorm: `/sn:project-new` (reference this report as input)
     - To add this as a milestone: `/sn:milestone-new` (reference this report as input)
     - To continue brainstorming: `/sn:brainstorm-resume {name}`

     ## Cross-Session References
     {If any notes link to other brainstorm sessions, list them here with context. Omit this section entirely if no links_to entries exist.}
     - Session: {linked-session} -- {reason for link} (from note {NN})

     ---
     *This report was generated by `sn:brainstorm-close`. The full workspace is preserved at `.specnode/brainstorms/{name}/` for reference.*
     ```

  6. Handle empty sessions gracefully: if the session has no notes, produce a minimal REPORT.md with just sections 1 (Executive Summary noting no exploration was done), 2 (Problem Statement), and 13 (Next Steps).

  7. Update SESSION.yaml: set status to "closed", set phase to "closed", update last_activity, append "brainstorm-close" to tools_used.

  8. Update PROGRESS.md with final counts and close activity entry.

  9. Display completion summary:
     ```
     ## Brainstorm Closed: {name}

     Report: .specnode/brainstorms/{name}/REPORT.md
     Sections: 13
     Words: ~{word-count}

     Summary:
     {Executive summary from the report}

     Next steps:
     - /sn:project-new     -- create a project from this brainstorm
     - /sn:milestone-new   -- add as a milestone to existing project
     - /sn:brainstorm-resume {name} -- reopen to continue exploring
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Brainstorm session '{name}' closed with REPORT.md generated"
  ARTIFACTS: [".specnode/brainstorms/{name}/REPORT.md"]
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "REPORT.md exists at .specnode/brainstorms/{name}/REPORT.md",
    "REPORT.md contains all 13 numbered sections (or subset for empty sessions)",
    "REPORT.md is self-contained -- readable without workspace files",
    "REPORT.md target length is 500-2000 words (synthesis, not dump)",
    "REPORT.md includes embedded Mermaid visuals (if visuals exist)",
    "Cross-session references included (if links_to entries exist)",
    "SESSION.yaml status set to closed",
    "SESSION.yaml phase set to closed",
    "REPORT.md references /sn:project-new and /sn:milestone-new as next steps",
    "Corrupted files are skipped with warnings, not fatal errors"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.40"
  COST_MODEL: "BEST_REASONING"
</budget>
