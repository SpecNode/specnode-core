---
name: brainstorm-workspace-spec
version: 1.0.0
description: "Canonical workspace directory structure, SESSION.yaml schema, note frontmatter format, and naming conventions for the brainstorm engine"
domain: brainstorm
authority: "Brainstorm workspace structure and file format definitions"
token-estimate: 1500
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Workspace directory structure at .specnode/brainstorms/{name}/",
    "SESSION.yaml schema with all required fields",
    "Note file naming with decimal hierarchy (01, 02, 02.1, 02.2.1)",
    "Note YAML frontmatter schema (type, status, spawned_from, spawns, tags, connections)",
    "Process file format with step numbering",
    "Research, analysis, decision, and visual file naming conventions",
    "Status indicators for tree view rendering",
    "PROGRESS.md auto-generation format",
    "Cross-session link format in note frontmatter"
  ]
  DOES_NOT_COVER: [
    "Command logic or execution steps (see individual command specs)",
    "REPORT.md template (defined in sn:brainstorm-close command spec)",
    "Analysis framework content (defined in sn:brainstorm-analyze command spec)"
  ]
  CONSULT_WHEN: "Building or modifying any brainstorm command spec. All 13 brainstorm commands reference this document for file paths and formats."
</scope>

## 1. Workspace Directory Structure

```
.specnode/brainstorms/{name}/
├── SESSION.yaml
├── PROBLEM.md
├── PROGRESS.md
├── notes/
│   ├── 01-{slug}.md
│   ├── 02-{slug}.md
│   ├── 02.1-{slug}.md
├── research/
│   ├── {topic-slug}.md
├── analysis/
│   ├── swot.md
│   ├── risks.md
│   ├── comparison.md
│   ├── dependencies.md
│   ├── impact-effort.md
├── decisions/
│   ├── 001-{slug}.md
├── processes/
│   ├── {process-slug}.md
├── visuals/
    ├── mindmap.md
    ├── architecture.md
    ├── dependency-graph.md
    ├── timeline.md
```

## 2. SESSION.yaml Schema

```yaml
schema_version: 1
name: "{session-name}"
created: "{ISO-8601 timestamp}"
status: "active"          # active | paused | closed
phase: "frame"            # frame | explore | research | analyze | synthesize | closed
last_activity: "{ISO-8601 timestamp}"
note_count: 0
decision_count: 0
tools_used: []            # array of command names invoked
linked_brainstorms: []    # array of session names linked via notes
```

Status transitions:
- active -> paused (via pause or session timeout)
- active -> closed (via sn:brainstorm-close)
- paused -> active (via sn:brainstorm-resume)
- closed -> active (via sn:brainstorm-resume -- reopening)

Phase transitions (progressive but non-blocking):
- frame -> explore (after PROBLEM.md written)
- explore -> research (after initial notes captured)
- research -> analyze (after research files created)
- analyze -> synthesize (after analysis completed)
- synthesize -> closed (after REPORT.md generated)

## 3. Note File Naming and Numbering

- Format: `{number}-{slug}.md` where number is zero-padded decimal (01, 02, 02.1, 02.2.1)
- Slug: kebab-case, lowercase, max 40 characters
- Maximum depth: 4 levels (e.g., 02.2.1.3 is the deepest)
- Numbers are stable identifiers -- no renumbering on deletion
- Next child number determined by scanning parent's `spawns` array (includes killed children) to avoid collisions
- Top-level notes use zero-padded 2-digit numbers (01-99). If more than 99 top-level notes are needed, extend to 3-digit padding (001, 002, ...). The explore and add commands must detect when the next number exceeds 99 and switch to 3-digit padding for ALL new top-level notes going forward.

## 4. Note Frontmatter Schema

```yaml
---
type: "idea"              # idea | observation | question | concern | opportunity
status: "raw"             # raw | expanded | researched | evaluated | decided | killed
spawned_from: null        # parent note number (string) or null for top-level
spawns: []                # array of child note numbers (strings)
tags: []                  # array of freeform tag strings
connections:              # array of connection objects
  - type: "related-to"    # related-to | conflicts-with | enables | blocks
    target: "03"          # note number
links_to: []              # cross-session links
  # - session: "other-session"
  #   note: "02"
  #   reason: "Related approach"
---
```

## 5. Status Indicators (Tree View)

- raw: ○ (Unicode: U+25CB WHITE CIRCLE)
- expanded: ◆ (Unicode: U+25C6 BLACK DIAMOND)
- researched: ● (Unicode: U+25CF BLACK CIRCLE)
- decided: ✓ (Unicode: U+2713 CHECK MARK)
- killed: ✗ (Unicode: U+2717 BALLOT X)
- evaluated: ● (same as researched — BLACK CIRCLE)

## 6. Process File Format

Steps use decimal numbering: 1, 1.1, 1.2, 2, 2.1, 2.1.1.
Each step: number, description, actor, conditions (IF/ELSE), links to notes (discovered-from), links to processes (leads-to).
Process files include embedded Mermaid flowcharts auto-generated from step structure.

## 7. Decision Record Format

Sequential numbering: 001, 002, 003.
Filename: `{NNN}-{slug}.md`.
Content: context, options evaluated, rationale, consequences, references to notes/research/analysis.

## 8. PROGRESS.md Auto-Generation Format

Updated on every brainstorm command. Contains:
- Session name and status
- Current phase
- Note count by status (raw, expanded, researched, evaluated, decided, killed)
- Research file count
- Analysis file count
- Decision count
- Process count
- Last command executed
- Last activity timestamp

## 9. Workspace Naming

- Session names: kebab-case, lowercase letters, numbers, hyphens only
- Length: 2-60 characters
- Validated at creation time by sn:brainstorm-new
- Regex: `^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$`
