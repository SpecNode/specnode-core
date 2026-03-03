# GSD v1.21.0 → v1.21.1 Comparison Analysis

**Date:** 2026-02-27
**Current installed:** v1.21.0 (installed 2026-02-25)
**New download:** v1.21.1 (released 2026-02-27)
**Source:** `C:\Users\jansi\Downloads\get-shit-done-main (1)\get-shit-done-main`

---

## Executive Summary

GSD v1.21.1 is a **maintenance + minor feature release** focused on:
1. **Windows cross-platform fixes** — All hardcoded `C:/Users/jansi/` paths → portable `$HOME`/`~`
2. **3 new agent capabilities** — Analysis paralysis guard, task-level TDD, exhaustive cross-check
3. **Codebase-aware discuss-phase** — New "scout codebase" step + Context7 MCP integration
4. **Bug fixes** — getMilestoneInfo `<details>` stripping, milestone-scoped stats, regex escaping
5. **428 tests + CI pipeline** — 13 test files, 9-matrix GitHub Actions

**Regression risks for SpecNode:** 2 runtime files and 2 workflows would lose Phase 14 todo features if blindly overwritten.

---

## Change Inventory

### Runtime Modules (`get-shit-done/bin/`)

| File | Status | Impact |
|------|--------|--------|
| `gsd-tools.cjs` | IDENTICAL | — |
| `lib/commands.cjs` | **CHANGED** | Enhanced todo metadata, refactored model resolution, `done` dir |
| `lib/config.cjs` | IDENTICAL | — |
| `lib/core.cjs` | **CHANGED** | `toPosixPath()`, `nyquist_validation`, `<details>` fix, `model_overrides` |
| `lib/frontmatter.cjs` | IDENTICAL | — |
| `lib/init.cjs` | **CHANGED** | Windows paths + **REGRESSION: simplified cmdInitTodos** |
| `lib/milestone.cjs` | **CHANGED** | Milestone-scoped stats, reverse-chronological, scoped archiving |
| `lib/phase.cjs` | **CHANGED** | XML task counting + **REGRESSION: removed auto-complete todos** |
| `lib/roadmap.cjs` | IDENTICAL | — |
| `lib/state.cjs` | **CHANGED** | Regex escaping fix in `stateExtractField` |
| `lib/template.cjs` | IDENTICAL | — |
| `lib/verify.cjs` | IDENTICAL | — |

### Agents (11 files)

| File | Status | Change |
|------|--------|--------|
| `gsd-codebase-mapper.md` | IDENTICAL | — |
| `gsd-debugger.md` | CHANGED | Path portability (2 fixes) |
| `gsd-executor.md` | **CHANGED** | **NEW: `<analysis_paralysis_guard>`** + paths + skills dir |
| `gsd-integration-checker.md` | IDENTICAL | — |
| `gsd-phase-researcher.md` | CHANGED | Paths + skills dir |
| `gsd-plan-checker.md` | **CHANGED** | **NEW: Exhaustive PROJECT.md cross-check** + paths |
| `gsd-planner.md` | **CHANGED** | **NEW: Task-level TDD guidance (20 lines)** + paths |
| `gsd-project-researcher.md` | CHANGED | Path (1 fix) |
| `gsd-research-synthesizer.md` | CHANGED | Paths (3 fixes) |
| `gsd-roadmapper.md` | CHANGED | Paths (2 fixes) |
| `gsd-verifier.md` | CHANGED | Paths + skills dir |

### Workflows (33 files)

| File | Status | Change |
|------|--------|--------|
| `help.md` | IDENTICAL | — |
| `list-phase-assumptions.md` | IDENTICAL | — |
| `add-todo.md` | **CHANGED** | **Removed feature number system** |
| `check-todos.md` | **CHANGED** | **Removed feature-number navigation** |
| `discuss-phase.md` | **CHANGED** | **NEW: Codebase scout step + Context7 MCP** |
| `update.md` | CHANGED | Simplified cache clearing |
| *27 other files* | CHANGED | Path normalization only |

### Commands (32 files)

| File | Status | Change |
|------|--------|--------|
| `join-discord.md` | IDENTICAL | — |
| `new-project.md.bak` | IDENTICAL | — |
| `debug.md` | CHANGED | Path + quoting + variable casing |
| `discuss-phase.md` | **CHANGED** | **NEW: Context7 tools + codebase scout steps** |
| `research-phase.md` | CHANGED | Path + quoting |
| *27 other files* | CHANGED | Path normalization only |

### Templates (36 files)

| File | Status | Change |
|------|--------|--------|
| `context.md` | **CHANGED** | **NEW: `<code_context>` section** (reusable assets, patterns, integration points) |
| `codebase/structure.md` | CHANGED | Path normalization |
| `phase-prompt.md` | CHANGED | Path normalization (10 fixes) |
| *33 other files* | IDENTICAL | — |

### References (13 files)

| File | Status | Change |
|------|--------|--------|
| `checkpoints.md` | IDENTICAL | — |
| `continuation-format.md` | IDENTICAL | — |
| `model-profiles.md` | IDENTICAL | — |
| `questioning.md` | IDENTICAL | — |
| `tdd.md` | IDENTICAL | — |
| `ui-brand.md` | IDENTICAL | — |
| *7 other files* | CHANGED | Path normalization only |

### Hooks (3 files)

| File | Status |
|------|--------|
| `gsd-check-update.js` | IDENTICAL |
| `gsd-context-monitor.js` | IDENTICAL |
| `gsd-statusline.js` | IDENTICAL |

---

## New Features (Worth Adopting)

### 1. Analysis Paralysis Guard (gsd-executor.md)
Prevents executor from endlessly reading files. After 5+ consecutive Read/Grep/Glob calls without any Edit/Write/Bash action, it must stop and either write code or report "blocked."

### 2. Task-Level TDD Guidance (gsd-planner.md)
Explicit 20-line section teaching the planner when to use `tdd="true"` on tasks, with XML examples and exception list (config-only, docs, migration scripts, glue code, styling).

### 3. Exhaustive Cross-Check (gsd-plan-checker.md)
Plan checker now reads PROJECT.md requirements and verifies no relevant requirement is silently dropped. Unmapped requirements = automatic blockers.

### 4. Codebase Scout Step (discuss-phase.md workflow + command)
New step 3 inserted before gray area analysis:
- Scans existing code for reusable assets (~10% context budget)
- Checks `.planning/codebase/*.md` maps first
- Builds `<codebase_context>` with assets, patterns, integration points
- Gray areas become "code-informed" — e.g., "You already have a Card component"

### 5. Context7 MCP Integration (discuss-phase.md command)
Two new tools added: `mcp__context7__resolve-library-id` and `mcp__context7__query-docs` for library documentation lookups during gray area discussions.

### 6. `<code_context>` Template Section (context.md)
New section in context template prompting documentation of:
- Reusable Assets (components, hooks, utilities)
- Established Patterns (constraints/enablers)
- Integration Points (where new code connects)

### 7. XML Task Counting (phase.cjs)
`cmdPhasePlanIndex` now counts `<task>` XML tags (canonical) in addition to `## Task N` markdown headers. Prefers XML count.

### 8. `<objective>` Extraction (phase.cjs)
Objective parsing now checks `<objective>` XML tags in plan content, not just frontmatter.

### 9. Skills Directory Broadening (5 agents)
Agent skill discovery now checks `.claude/skills/` OR `.agents/skills/` (previously only `.agents/skills/`).

---

## Bug Fixes (Worth Adopting)

### 1. getMilestoneInfo `<details>` Fix (core.cjs)
Strips `<details>...</details>` blocks before detecting current milestone version. Prevents shipped milestones from being detected as current. **Directly relevant to SpecNode** which wraps shipped milestones in `<details>`.

### 2. Milestone-Scoped Stats (milestone.cjs)
`cmdMilestoneComplete` now only counts phases listed in ROADMAP.md, not all phases on disk. Prevents inflated stats from prior milestone phases.

### 3. Milestone-Scoped Archiving (milestone.cjs)
`--archive-phases` only moves phases belonging to current milestone. Prevents accidentally archiving other milestones' phases.

### 4. Reverse-Chronological Milestones (milestone.cjs)
MILESTONES.md entries now insert after header (newest first) instead of appending at end.

### 5. Regex Escaping (state.cjs)
`stateExtractField` now escapes regex-special characters in field names. Prevents crashes on fields like `Status (current)`.

### 6. Windows Path Portability (core.cjs, init.cjs, ~60+ files)
New `toPosixPath()` utility converts all backslash paths to forward slashes. Applied throughout `findPhaseInternal`, `searchPhaseInDir`, and all init output paths.

### 7. Model Override Support (core.cjs, commands.cjs)
`resolveModelInternal` now reads `config.model_overrides` for per-agent model selection. `loadConfig` returns `model_overrides` and `nyquist_validation` fields.

---

## Regression Risks (DO NOT Blindly Overwrite)

### RISK 1: `init.cjs` — `cmdInitTodos` Simplified
| | v1.21.0 (SpecNode) | v1.21.1 (upstream) |
|---|---|---|
| Feature/slug/number extraction | YES | NO |
| next_feature_number computation | YES | NO |
| Done directory scanning | YES | NO |
| FEATURE-GUIDELINES.md scanning | YES | NO |
| Lines of code | ~130 | ~57 |
| completed_dir value | `.planning/todos/done` | `.planning/todos/completed` |

**Impact:** SpecNode's Phase 14 todo assessment engine depends on `feature`, `slug`, `number`, and `next_feature_number` fields. Overwriting would break `/sn-todo-add`, `/sn-todo-assess`, `/sn-todo-plan`.

### RISK 2: `phase.cjs` — `cmdPhaseComplete` Auto-Complete Removed
| | v1.21.0 (SpecNode) | v1.21.1 (upstream) |
|---|---|---|
| Auto-complete matching todos | YES (70 lines) | NO |
| auto_completed_todos output | YES | NO |
| Feature/slug matching | YES | NO |

**Impact:** After phase completion, SpecNode auto-moves matching todos to `done/`. Overwriting would silently remove this feature.

### RISK 3: `add-todo.md` Workflow — Feature Numbers Removed
v1.21.1 removes the feature number system from todo creation: no `feature:` field, no `slug:` field, filename changes from `${feature}-${date}-${slug}.md` to `${date}-${slug}.md`.

**Impact:** SpecNode's todo system uses feature numbers for cross-referencing with phases and ROADMAP.md entries.

### RISK 4: `check-todos.md` Workflow — Feature Navigation Removed
v1.21.1 replaces feature-number-based selection with sequential numbered list.

**Impact:** Cosmetic but changes user experience for `/sn-todo-check`.

### RISK 5: `init.cjs` Inconsistency
v1.21.1 has an internal bug: `cmdTodoComplete` uses `done` directory but `cmdInitTodos` references `completed` directory. This inconsistency doesn't exist in SpecNode's v1.21.0.

---

## SpecNode Layer (NOT Affected by Update)

These SpecNode-specific components live outside GSD's installation scope:

| Layer | Count | Location |
|-------|-------|----------|
| Skills | 45 | `/skills/sn-*/SKILL.md` |
| Command Specs | 43 | `/commands/sn/*/` |
| Agents | 12 | `/agents/sn-*.md` |
| Workflows | 14 | `/specnode/workflows/` |
| Templates | 22 | `/specnode/templates/` |
| References | 8 | `/specnode/references/` |
| Runtime | 5 | `/specnode/bin/lib/` |
| Reports | 4 | `/specnode/reports/` |
| CLI | 15+ | `/src/cli/` |
| Tests | 90 files | `/tests/` |
| Config | 3 | `CLAUDE.md`, `specnode.config.json`, `.claude/settings.local.json` |

---

## Recommended Update Strategy

### Phase A: Safe Direct Overwrites
These files can be directly replaced (pure improvements, no SpecNode conflicts):

**Runtime:**
- `lib/core.cjs` — toPosixPath, getMilestoneInfo fix, model_overrides, nyquist_validation
- `lib/milestone.cjs` — Scoped stats, scoped archiving, reverse-chronological
- `lib/state.cjs` — Regex escaping fix

**Agents (all 11):**
- All agent files — path portability, skills directory broadening, 3 new feature sections

**Templates:**
- `context.md` — New `<code_context>` section
- `codebase/structure.md` — Path portability
- `phase-prompt.md` — Path portability

**References (all 7 changed):**
- All path normalization only

**Commands (28 of 32):**
- All path-only changes + `debug.md`, `research-phase.md`

**Workflows (28 of 33):**
- All path-only changes + `update.md`

### Phase B: Cherry-Pick (Merge Required)
These files have BOTH improvements to adopt AND SpecNode features to preserve:

| File | Adopt from v1.21.1 | Preserve from SpecNode |
|------|--------------------|-----------------------|
| `lib/commands.cjs` | Enhanced metadata, model resolution | Verify `done` dir aligns with SpecNode |
| `lib/init.cjs` | `toPosixPath` imports, path fixes | Full `cmdInitTodos` with feature/slug/number |
| `lib/phase.cjs` | XML task counting, `<objective>` extraction | `cmdPhaseComplete` auto-complete todos |

### Phase C: Skip / Review Later
These upstream changes CONFLICT with SpecNode's Phase 14 design:

| File | Reason to Skip |
|------|---------------|
| `add-todo.md` workflow | Removes feature numbers — SpecNode uses them |
| `check-todos.md` workflow | Removes feature navigation — SpecNode uses it |
| `discuss-phase.md` workflow | **Adopt** the scout step, but verify against SN discuss workflow |
| `discuss-phase.md` command | **Adopt** Context7 integration + scout steps |

---

## New GSD Capabilities Not Yet in SpecNode

| Capability | Source | SN Equivalent | Action |
|------------|--------|---------------|--------|
| Analysis paralysis guard | gsd-executor.md | sn-executor.md lacks this | Port to SN agent |
| Task-level TDD guidance | gsd-planner.md | sn-planner.md has partial TDD | Port to SN agent |
| Exhaustive cross-check | gsd-plan-checker.md | sn-plan-checker.md lacks this | Port to SN agent |
| Codebase scout step | discuss-phase workflow | sn discuss workflow lacks this | Port to SN workflow |
| Context7 MCP tools | discuss-phase command | sn-phase-discuss spec lacks this | Add to SN spec |
| `<code_context>` template | context.md | SN context.md lacks this | Already in GSD template, port to SN |
| XML task counting | phase.cjs | Already works (SN uses XML tasks) | Auto-adopted |
| `<objective>` extraction | phase.cjs | Already works (SN uses XML objectives) | Auto-adopted |
| Nyquist validation config | core.cjs | Not in specnode.config.json | Add config field |
| Per-agent model overrides | core.cjs + commands.cjs | Not in SN config | Add config support |

---

## File Count Summary

| Category | Total | Identical | Path-Only | Content Changed | New | Removed |
|----------|-------|-----------|-----------|----------------|-----|---------|
| Runtime | 12 | 6 | 0 | 6 | 0 | 0 |
| Agents | 11 | 2 | 6 | 3 | 0 | 0 |
| Workflows | 33 | 2 | 27 | 4 | 0 | 0 |
| Commands | 32 | 2 | 25 | 3 (+2 backup) | 0 | 0 |
| Templates | 36 | 33 | 2 | 1 | 0 | 0 |
| References | 13 | 6 | 7 | 0 | 0 | 0 |
| Hooks | 3 | 3 | 0 | 0 | 0 | 0 |
| **TOTAL** | **140** | **54** | **67** | **17** | **0** | **0** |

**Bottom line:** 54 files unchanged, 67 path-only fixes, 17 meaningful content changes, 0 new/removed files.
