# SN Todo Template

> Version: 1.2.0
> Status: LOCKED
> Purpose: Standard structure for all `.planning/todos/pending/*.md` files.
> Definition: A structured capture document that records an idea, task, or issue for later work. Designed for "thought > capture > continue" flow during active sessions.

---

```markdown
---
created: {ISO-8601 timestamp}
title: "{3-10 word descriptive title — action verb preferred}"
area: {v2 | v3 | general | api | ui | auth | database | testing | docs | tooling | planning}
tier: {public | pro | private}
priority: {low | medium | high | critical}
feature: {number from FEATURE-GUIDELINES.md — omit if not yet assigned}
slug: {lowercase-hyphenated from FEATURE-GUIDELINES.md — omit if not yet assigned}
depends_on:                                            # [optional — omit if none]
  - "{slug or filename of prerequisite todo}"
files:                                                 # [conditional — see rules below]
  - "{relevant/path/to/file.ts:line}"
  - "{relevant/path/to/directory/}"
# ── completion stamp (added when moving to done/) ──
completed: {ISO-8601 timestamp}                        # [stamped at completion — omit in pending/]
delivered_by:                                          # [stamped at completion — omit in pending/]
  phase: {N}                                           # phase number that delivered this todo
  commit: "{short SHA}"                                # git commit that closed this todo
  verified: {true | false}                             # did the phase verifier confirm delivery?
---

## Problem

<!-- REQUIRED. Enough context for future Claude to understand weeks later.
     Answer: "What is wrong, missing, or needed — and why does it matter?"

     Rules:
     - Minimum 2 sentences
     - Reference specific symptoms, error messages, or architectural gaps
     - Do NOT assume the reader has current session context
     - If captured from conversation, distill — don't paste raw chat -->

{problem description}

## Solution

<!-- REQUIRED. Can be "TBD" for raw ideas, but prefer concrete hints.
     Answer: "How should this be approached?"

     Rules:
     - If known: describe the approach with enough specificity to start planning
     - If unknown: write "TBD — needs research" (not blank, not omitted)
     - Include subsections (### 1. Name) for multi-part solutions
     - Reference existing codebase patterns where applicable -->

{approach hints, design notes, or "TBD — needs research"}

## Dependencies                                        <!-- [optional — omit if none] -->

<!-- Cross-references to other todos, features, or prerequisites.
     Use for hard dependencies only — not "nice to have" relationships. -->

- **Hard:** {slug} — {why this must come first}
- **Soft:** {slug} — {why this is related but not blocking}

## Integration Points                                  <!-- [optional — omit if none] -->

<!-- Where this feature connects to existing code or other planned features.
     Helps future planning identify blast radius.

     "Produces" must include a TYPE so sn-ci-manager can verify completion
     by checking for the artifact's existence. -->

- Consumes: {module or feature it reads from}
- Produces: [{NEW_FILE | STATE_CHANGE | SCHEMA_CHANGE | ADR_UPDATE | CONFIG_CHANGE}] {specific path or description}
- Extends: {existing module it modifies}
```

---

## Section Reference

| # | Section | Required | Pillar | Purpose |
|---|---------|----------|--------|---------|
| — | **Frontmatter** | Always | WHAT | Identity (`title`, `area`, `slug`) + classification (`tier`, `priority`) |
| 1 | `## Problem` | Always | WHY | What is wrong, missing, or needed — minimum 2 sentences |
| 2 | `## Solution` | Always | HOW | Approach hints or "TBD" (never blank, never omitted) |
| 3 | `## Dependencies` | Optional | HOW | Cross-todo and cross-feature prerequisites |
| 4 | `## Integration Points` | Optional | OUTCOME | What it consumes, produces (typed), and extends |
| — | **Completion stamp** | At close | OUTCOME | Proof of delivery: `completed`, `delivered_by.commit`, `delivered_by.verified` |

**4 sections total** (2 required + 2 optional) + completion stamp at lifecycle close.

### Four Pillars Coverage

| Pillar | Field / Section | CI Enforcement |
|--------|----------------|----------------|
| **WHAT** | `title` + `area` + `slug` (frontmatter) | `TODO-02` slug match, `TODO-01` YAML valid |
| **WHY** | `## Problem` | `TODO-03` min 2 sentences, `TODO-10` no placeholders |
| **HOW** | `## Solution` + `## Integration Points` | `TODO-04` body exists, `TODO-08` files present for code areas |
| **OUTCOME** | `Produces: [{TYPE}]` + `delivered_by` stamp | `TODO-11` completion evidence, `TODO-09` stale detection |

---

## Frontmatter Field Reference

| Field | Required | Type | Description |
|-------|----------|------|-------------|
| `created` | Always | ISO-8601 | Timestamp at creation |
| `title` | Always | string | 3-10 word descriptive title, action verb preferred |
| `area` | Always | string | Functional area — use existing areas for consistency |
| `tier` | Always | enum | `public` (free), `pro` (licensed), `private` (internal infrastructure) |
| `priority` | Always | enum | `low` (idea/backlog), `medium` (next cycle), `high` (blocking progress), `critical` (ship-stopper) |
| `feature` | Conditional | number | Feature number from FEATURE-GUIDELINES.md — omit only if not yet assigned |
| `slug` | Conditional | string | Feature slug from FEATURE-GUIDELINES.md — omit only if not yet assigned |
| `depends_on` | Optional | list | Slugs or filenames of prerequisite todos |
| `files` | Conditional | list | Relevant file paths with optional `:line` suffixes |
| `completed` | At close | ISO-8601 | Timestamp when moved to `done/` — omit in `pending/` |
| `delivered_by` | At close | object | Delivery evidence: `phase`, `commit`, `verified` — omit in `pending/` |

### Files Requirement Rules

| Area | `files` Required? | Rationale |
|------|-------------------|-----------|
| `api`, `auth`, `database`, `tooling`, `testing`, `ui` | **Yes** | Code-touching areas must reference concrete paths |
| `planning`, `general`, `docs` | **No** — allow `[]` | Ideas and process changes may not have paths yet |
| `v2`, `v3` | **Yes** if solution is concrete, **No** if "TBD" | Feature ideas start vague, paths emerge during research |

### Tier Definitions

| Tier | Meaning | Ships In |
|------|---------|----------|
| `public` | Free for all users, no license required | Public repo |
| `pro` | Requires SpecNode Pro license, user-facing premium feature | Private repo |
| `private` | Internal infrastructure, not user-facing (gating, licensing, plumbing) | Private repo |

---

## Filename Convention

```
{YYYY-MM-DD}-{slug}.md
```

- Date is the creation date (not the planned implementation date)
- Slug is generated as lowercase-hyphenated from the title
- Files live in `.planning/todos/pending/` until completed, then move to `.planning/todos/done/`

---

## Lifecycle

```
CAPTURED                    PLANNED                     DONE
.planning/todos/pending/    absorbed into phase plan    .planning/todos/done/
       │                          │                          │
       │ frontmatter complete     │ PLAN.md references slug  │ completion stamp added
       │ Problem + Solution       │ phase owns delivery      │ moved to done/
       │ no completion stamp      │ still in pending/        │ commit SHA recorded
```

- **Captured:** Todo created via `/sn:todo-add` or manually. Frontmatter complete, no completion stamp.
- **Planned:** Todo absorbed into a phase via `/sn:phase-plan` — the phase PLAN.md references the todo slug. File stays in `pending/`.
- **Done:** After phase execution + verification, the completing agent:
  1. Adds `completed:` timestamp to frontmatter
  2. Adds `delivered_by:` block with `phase`, `commit` (short SHA), and `verified` (boolean)
  3. Updates `Produces:` lines in Integration Points with actual paths (if they changed during implementation)
  4. Moves file from `pending/` to `done/`
  5. A todo in `done/` without a `delivered_by.commit` is an audit failure

---

## Design Constraints

1. **Problem is never blank.** Every todo must have enough context for a future agent to understand without session history. Minimum 2 sentences.
2. **Solution can be "TBD" but never omitted.** The section header must exist. Write "TBD — needs research" for raw ideas.
3. **Tier is always declared.** Every todo maps to a product tier. If unsure, default to `pro` — it's easier to open-source later than to retract.
4. **Feature number is assigned via FEATURE-GUIDELINES.md.** If the todo doesn't have a number yet, omit the field — but assign one before the todo enters planning.
5. **No `## Feature Access` section.** Tier, feature number, and slug live in frontmatter. The old `## Feature Access` pattern is deprecated.
6. **Frontmatter is machine-readable.** Tools (init, check-todos, assessment engine) parse frontmatter — keep YAML valid.
7. **One todo per feature.** Compound todos that cover multiple features should be split. Exception: milestone-definition todos (like fractal-pipeline) that define an umbrella of sub-features.
8. **Priority is always declared.** Defaults to `medium` if the creator doesn't specify. The `sn-ci-manager` sorts audit output by priority.
9. **Produces field is typed.** Integration Points "Produces" must include a type enum so completion can be verified by checking artifact existence.
10. **Completion stamp is mandatory for `done/`.** A todo in `done/` without `completed` + `delivered_by.commit` is an audit failure. The stamp is proof — without it, "done" is just an opinion.

---

## CI Lint Rules (`sn-ci-manager`)

The `sn-ci-manager` runs these lint rules against every `.md` in `.planning/todos/pending/`:

| Rule ID | Name | Severity | Check |
|---------|------|----------|-------|
| `TODO-01` | `YAML_VALID` | Critical | Frontmatter is valid YAML (parseable by any YAML parser) |
| `TODO-02` | `SLUG_MATCH` | Critical | Filename `{YYYY-MM-DD}-{slug}.md` matches the `slug` field in frontmatter |
| `TODO-03` | `PROBLEM_LENGTH` | Error | `## Problem` section contains at least 2 sentences (split on `. `) |
| `TODO-04` | `SOLUTION_EXISTS` | Error | `## Solution` section header exists and body is non-empty |
| `TODO-05` | `TIER_DECLARED` | Error | `tier` field is present and is one of `public \| pro \| private` |
| `TODO-06` | `PRIORITY_DECLARED` | Warning | `priority` field is present and is one of `low \| medium \| high \| critical` |
| `TODO-07` | `FEATURE_REGISTERED` | Warning | If `feature` is set, the number exists in FEATURE-GUIDELINES.md |
| `TODO-08` | `FILES_CONDITIONAL` | Warning | `files` is non-empty when area is `api \| auth \| database \| tooling \| testing \| ui` |
| `TODO-09` | `STALE_TODO` | Info | `created` date is older than 30 days without being absorbed into a phase plan |
| `TODO-10` | `NO_PLACEHOLDERS` | Warning | Body contains no placeholder markers (`TBD`, `TODO`, `PLACEHOLDER`, `...`) in `## Problem` |
| `TODO-11` | `COMPLETION_EVIDENCE` | Critical | Files in `done/` must have `completed` timestamp AND `delivered_by.commit` (short SHA that exists in git log) |
| `TODO-12` | `PRODUCES_VERIFIED` | Error | For completed todos with `Produces: [NEW_FILE]`, the declared file path must exist on disk |
