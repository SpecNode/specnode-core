---
name: sn:brainstorm-research
cli: sn brainstorm research
version: 1.0.0
description: "Run research tools (web search, codebase analysis) to produce actionable findings for the brainstorm"
scope: PROJECT
argument-hint: "<name> [--web|--code|--competitors|--tech-landscape]"
argument-instructions: |
  First argument is the session name.
  Optional flags select the research type:
    --web: general web search on the brainstorm topic
    --code: scan the codebase for related existing code
    --competitors: research competitor approaches
    --tech-landscape: survey available technologies and tools
  If no flag, present interactive selection with descriptions.
  Example: /sn:brainstorm-research feature-idea --web
  Example: /sn:brainstorm-research feature-idea (interactive selection)
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - WebSearch
---

## <intent>
  Execute targeted research using available tools (web search, codebase analysis)
  and produce actionable research files that inform the brainstorm session with
  concrete findings, not raw data dumps.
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
  1. Parse $ARGUMENTS for session name and optional research type flag.
     If no session name: "Usage: `/sn:brainstorm-research <name> [--web|--code|--competitors|--tech-landscape]`" -- exit.

  2. Verify session exists. If missing: "Session '{name}' not found." -- exit.
  3. Read SESSION.yaml. If status is "closed": prompt to resume first -- exit.

  4. If no research type flag provided, present interactive selection:
     ```
     Select research type:
     1. Web Search (--web) -- Search the web for relevant information about your brainstorm topic
     2. Codebase Analysis (--code) -- Scan this codebase for related existing code, patterns, and implementations
     3. Competitor Research (--competitors) -- Research how competitors or similar projects approach this problem
     4. Technology Landscape (--tech-landscape) -- Survey available technologies, libraries, and tools relevant to your topic
     ```
     If running autonomously (YOLO mode) with no research type flag, select --web and construct the search query from PROBLEM.md: extract the problem statement keywords and domain terms, then search for '{problem keywords} {domain} approaches solutions best practices'. Example: if PROBLEM.md says 'exploring WebSocket-based real-time updates for dashboard', the query would be 'WebSocket real-time dashboard approaches solutions best practices'.

  5. Read PROBLEM.md and existing notes to build research context (what is the brainstorm about, what has been explored so far).

  6. Execute the selected research type:

     **--web:** Use WebSearch tool with queries derived from PROBLEM.md and existing notes. Write findings to `research/web-search-{topic}.md` with sections:
     - Key Findings (3-5 bullet points)
     - Sources (with URLs)
     - Relevant Quotes/Data
     - What This Means for Your Brainstorm (2-3 sentences connecting findings to the session topic)

     **--code:** Use Grep and Glob tools to scan the codebase for files, patterns, and implementations related to the brainstorm topic. Write findings to `research/codebase-analysis.md` with sections:
     - Related Files (paths and what they do)
     - Existing Patterns (code patterns already in use)
     - Reusable Components (what can be reused)
     - What This Means for Your Brainstorm

     **--competitors:** Use WebSearch tool to research competitor approaches. Write findings to `research/competitor-analysis.md` with sections:
     - Competitors Identified (name, approach, strengths)
     - Common Patterns (what most competitors do)
     - Differentiators (what makes some stand out)
     - What This Means for Your Brainstorm

     **--tech-landscape:** Use WebSearch tool to survey technologies. Write findings to `research/tech-landscape.md` with sections:
     - Technologies Surveyed (name, purpose, maturity)
     - Recommendations (best fits for the brainstorm topic)
     - Risks and Trade-offs
     - What This Means for Your Brainstorm

  6b. Error handling for web-dependent research types: If the selected research type requires WebSearch (--web, --competitors, --tech-landscape) and the WebSearch tool returns an error or is unavailable, display: 'Web search requires network access. Use `--code` for offline codebase analysis, or retry when connected.' Do not fail silently — always inform the user which research types are available offline (only --code).

  7. Add tags to the research file linking it to relevant notes. Use tags that match note tags where applicable.

  8. Update SESSION.yaml: update last_activity, append "brainstorm-research" to tools_used. If phase is "explore", advance to "research".

  9. Update PROGRESS.md with research file count and activity entry.

  10. Display summary: research type completed, key findings count, file path. Suggest next steps (run another research type, analyze findings).
</logic>

## <contract_out>
  PRODUCED_STATE: "Research file created in .specnode/brainstorms/{name}/research/"
  ARTIFACTS: ["research/{topic}.md"]
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "Research file exists with actionable findings",
    "File includes 'What This Means for Your Brainstorm' section",
    "Findings are specific and actionable, not raw data dumps",
    "Sources cited where applicable (web research)",
    "SESSION.yaml updated with research tool usage",
    "Offline fallback message displayed when WebSearch unavailable"
  ]
</gate>

## <budget>
  ESTIMATED_COST: "$0.30"
  COST_MODEL: "BEST_REASONING"
</budget>
