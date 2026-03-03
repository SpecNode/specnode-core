# SN Artifact Template

> Version: 1.0.0
> Status: LOCKED
> Purpose: Standard structure for all artifact scaffold files in `specnode/templates/`.
> Definition: A structured skeleton that agents fill in when producing output documents during execution.

---

```markdown
---
name: artifact-name
version: 1.0.0
description: "One-line description of what this artifact captures"
type: project | phase | codebase | milestone
output-path: ".planning/{path}/{ARTIFACT}.md"
produced-by:
  - agent: "sn-agent-name or command"
    when: "During which workflow step / command execution"
consumed-by:
  - agent: "sn-agent-name or command or 'user'"
    reads: "What they extract from this artifact"
---

## <purpose>
  What this artifact captures and why it exists.
  One paragraph. Answer: "If this artifact didn't exist, what
  would agents/users not be able to do?"
</purpose>

## <scaffold>
  <!--
    The actual document structure that agents fill in.
    This is the skeleton of the output document.

    Rules:
    - Every section header appears verbatim in the output
    - Guidance comments (<!-- -->) are stripped from output
    - No section may be omitted — if a section doesn't apply,
      the agent writes "N/A — {reason}" (not blank, not omitted)
    - Dynamic variables use {curly_braces}
  -->

  # {Document Title}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: DRAFT | COMPLETE
  > Produced by: {agent name}

  ## {Section 1 Name}
  <!-- Guidance: What goes in this section. Be specific about:
       - What information to include
       - What format to use (prose, list, table)
       - What minimum depth is required
       - What to explicitly exclude -->

  ## {Section 2 Name}
  <!-- Guidance: ... -->

  ## {Section 3 Name}
  <!-- Guidance: ... -->
</scaffold>

## <completeness>
  <!--
    Testable assertions for artifact validation.
    Used by: agent self-check (step 5), Ghost Audit, verifier agent.

    Every assertion must be mechanically testable:
    - File exists at output-path
    - Section header X is present
    - Section X contains more than N words/lines
    - No placeholder markers (TBD, TODO, PLACEHOLDER, "...")
    - Specific fields are populated (not empty, not default)

    Minimum: 4 assertions. Maximum: 10.
  -->

  - [ ] File exists at the declared output-path
  - [ ] All section headers from <scaffold> are present
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER, "to be determined")
  - [ ] Frontmatter fields (phase, date, status) are populated
  - [ ] {Artifact-specific assertion}
  - [ ] {Artifact-specific assertion}
</completeness>

## <quality_signals>
  <!--
    Per-section examples of good vs bad content.
    Agents pattern-match against these to calibrate output quality.

    Include signals for the 2-3 sections most prone to low-quality output.
    Not every section needs signals — only the ones where agents tend
    to produce generic, safe, or vague content.
  -->

  ### {Section Name}
  GOOD: "{Specific example of high-quality content for this section}"
  BAD: "{Specific example of low-quality content — vague, generic, placeholder-like}"
  WHY: "{What makes the good example useful to downstream consumers}"

  ### {Section Name}
  GOOD: "{Another good example}"
  BAD: "{Another bad example}"
  WHY: "{Explanation}"
</quality_signals>
```

---

## Section Reference

| # | Section | Required | Purpose |
|---|---------|----------|---------|
| — | **Frontmatter** | Always | Identity: name, version, type, output-path, produced-by, consumed-by |
| 1 | `<purpose>` | Always | WHY — what this artifact captures and why it matters |
| 2 | `<scaffold>` | Always | The actual document skeleton agents fill in |
| 3 | `<completeness>` | Always | Testable assertions for validation (4-10 assertions) |
| 4 | `<quality_signals>` | Always | GOOD/BAD/WHY per section to calibrate agent output |

**4 sections total** (all required). No optional sections, no tier-2 sections.

Artifact templates are the **simplest and lightest** file type.

---

## Frontmatter Field Reference

| Field | Required | Type | Description |
|-------|----------|------|-------------|
| `name` | Always | string | Artifact identifier (matches filename without .md) |
| `version` | Always | string | Semver |
| `description` | Always | string | One-line purpose |
| `type` | Always | enum | `project \| phase \| codebase \| milestone` |
| `output-path` | Always | string | Where the completed artifact is written (supports `{N}`, `{slug}` variables) |
| `produced-by` | Always | list | Agents/commands that create this artifact, with context |
| `consumed-by` | Always | list | Agents/commands/users that read this artifact, with what they extract |

---

## config.json Exception

Since JSON has no frontmatter, pipeline metadata is stored as a `_spn_metadata` top-level key:

```json
{
  "_spn_metadata": {
    "name": "config",
    "version": "1.0.0",
    "type": "project",
    "output-path": ".specnode/config.json",
    "produced-by": "sn:project:new",
    "consumed-by": ["sn:project:settings", "sn:util:profile", "runtime"]
  },
  "model_profile": "balanced",
  "skip_research": false,
  "auto_commit": true
}
```

Runtime code ignores keys starting with `_`. Single file, no companion `.meta` needed.

---

## Design Constraints

1. **All 4 sections required** — no optional sections. Scaffolds are simple enough to always fill completely.
2. **Completeness assertions must be testable** — no vague "make sure it's good." Every check maps to something a validator can mechanically verify.
3. **Quality signals use GOOD/BAD/WHY format** — agents pattern-match better against concrete examples than abstract guidance.
4. **No section may be omitted from output** — if a scaffold section doesn't apply, write "N/A — {reason}" rather than leaving it blank or removing it.
5. **`_spn_metadata` for JSON artifacts** — pipeline metadata inside the JSON, underscore prefix convention.
