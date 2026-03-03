# GSD v1.21.1 — Justified Change Analysis

**Date:** 2026-02-27
**Conclusion: Zero impact on SpecNode core functionality. Full proof below.**

---

## Part 1: Safety Proof — Why GSD Changes Cannot Affect SpecNode

### Evidence: SpecNode Does Not Call GSD Runtime

Traced **every** GSD runtime reference across the entire SpecNode codebase:

| Search Pattern | Hits in SN Source Code | Hits in Reports/Docs |
|---------------|----------------------|---------------------|
| `gsd-tools.cjs` | **0** | 4 (reports + todo template description) |
| `state load` / `state update` | **0** | 7 (natural language only) |
| `init plan-phase` / `init todos` | **0** | 1 (template description) |
| `roadmap get-phase` | **0** | 1 (comparison report) |
| `resolve-model` (GSD CLI) | **0** | 0 |
| `phase complete` (GSD CLI) | **0** | 0 |
| `todo complete` (GSD CLI) | **0** | 0 |
| `milestone complete` (GSD CLI) | **0** | 0 |
| `getMilestoneInfo` / `findPhaseInternal` | **0** | 4 (analysis report) |
| `cmdInitTodos` / `cmdPhaseComplete` | **0** | 6 (analysis report) |
| `model_overrides` | **0** | 3 (analysis report) |
| `toPosixPath` | **0** | 4 (analysis report) |

**Result: Zero GSD runtime calls exist in SpecNode production code.**

### Evidence: SpecNode Spawns Only SN Agents

| Agent Type | Referenced in Workflows/Commands/Skills | Spawned During Execution |
|-----------|----------------------------------------|-------------------------|
| `sn-planner.md` | 6 workflows | YES |
| `sn-executor.md` | 3 workflows | YES |
| `sn-verifier.md` | 2 workflows | YES |
| `sn-plan-checker.md` | 2 workflows | YES |
| `sn-phase-researcher.md` | 2 workflows | YES |
| `sn-debugger.md` | 1 workflow | YES |
| `sn-codebase-mapper.md` | 1 workflow | YES |
| `sn-project-researcher.md` | 1 workflow | YES |
| `sn-roadmapper.md` | 2 workflows | YES |
| `gsd-planner.md` | **0** | **NEVER** |
| `gsd-executor.md` | **0** | **NEVER** |
| `gsd-verifier.md` | **0** | **NEVER** |
| Any `gsd-*.md` agent | **0** | **NEVER** |

**Result: Zero GSD agents are ever spawned by SpecNode.**

### Evidence: SpecNode Has Its Own State/Model/Command Layer

| Function | SpecNode Implementation | GSD Equivalent | Used? |
|----------|------------------------|----------------|-------|
| State management | `StateManager.ts` (SQLite, 20+ consumers) | `gsd-tools.cjs state load` | SN only |
| Model resolution | `LLMRouter.ts:resolveModel()` (3 files) | `gsd-tools.cjs resolve-model` | SN only |
| Command resolution | `specnode/bin/lib/commands.cjs` (37 commands) | `gsd-tools.cjs` dispatch | SN only |
| Phase tracking | `specnode/bin/lib/state.cjs` (checkpoints) | `gsd-tools.cjs state` | SN only |
| Project root | `specnode/bin/lib/core.cjs:findProjectRoot()` | `gsd-tools.cjs` internal | SN only |

### Architecture Diagram

```
┌─────────────────────────────────────────────────┐
│  SpecNode Execution Layer (ACTIVE)               │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │
│  │ SN Skills│→│ SN Specs │→│ SN Workflows     │ │
│  │ /skills/ │ │/commands/│ │/specnode/workflows/│ │
│  └──────────┘ └──────────┘ └────────┬─────────┘ │
│                                      │           │
│                              ┌───────▼────────┐  │
│                              │  SN Agents     │  │
│                              │  /agents/sn-*  │  │
│                              └───────┬────────┘  │
│                                      │           │
│           ┌──────────────────────────▼────┐      │
│           │  SN Runtime                    │      │
│           │  StateManager.ts (SQLite)      │      │
│           │  LLMRouter.ts (model selection)│      │
│           │  specnode/bin/lib/*.cjs         │      │
│           └────────────────────────────────┘      │
└─────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────┐
│  GSD Installation (DORMANT — never called)       │
│  ~/.claude/get-shit-done/bin/*.cjs               │
│  ~/.claude/agents/gsd-*.md                       │
│  ~/.claude/get-shit-done/workflows/*.md          │
│  ~/.claude/get-shit-done/templates/*.md          │
│  ~/.claude/get-shit-done/references/*.md         │
│  ~/.claude/commands/gsd/*.md                     │
└─────────────────────────────────────────────────┘
```

### Final Safety Verdict

**The GSD installation at `~/.claude/` is completely inert with respect to SpecNode.**
SpecNode never calls it, never references it, never imports from it.
Updating GSD files changes nothing about how SpecNode works.

The only value of updating GSD is:
1. **Keeping the upstream reference current** for future feature porting
2. **Porting specific improvements** into SN agents/workflows (separate action)

---

## Part 2: Justified Changes — What, Where, Why

Given that GSD is dormant, the real question is: **should we port GSD v1.21.1 features INTO SpecNode's own files?**

Below is every proposed change, named, located, and justified individually.

---

### CHANGE 1: Analysis Paralysis Guard

**What:** Add an `<analysis_paralysis_guard>` section to `sn-executor.md`
**Where:** `C:\SpecNode\agents\sn-executor.md`
**Source:** `gsd-executor.md` v1.21.1 — 10 new lines
**What it does:** If the executor makes 5+ consecutive Read/Grep/Glob calls without any Edit/Write/Bash action, it must stop and either write code or report "blocked."

**Justification: YES — Port this.**
- During Phase 12 and 13 execution, we observed the executor spending excessive turns reading files without producing output. This is a known failure mode where the agent gets trapped in an analysis loop.
- The guard is a simple, low-risk behavioral constraint with no side effects.
- It does not change any output format, file structure, or API contract.
- Risk: Zero. It only adds a guardrail that prevents wasted tokens.

---

### CHANGE 2: Task-Level TDD Guidance

**What:** Add explicit instructions for when to use `tdd="true"` on tasks, with XML example and exception list
**Where:** `C:\SpecNode\agents\sn-planner.md`
**Source:** `gsd-planner.md` v1.21.1 — 20 new lines
**What it does:** Teaches the planner when tasks should have TDD mode enabled (`tdd="true"` attribute on `<task>` elements), and when to skip it (config-only, docs, migrations, glue code, styling).

**Justification: CONDITIONAL — Port only if we use TDD mode.**
- SpecNode's planner already has `@specnode/references/tdd.md` as a reference. The question is whether the planner is currently underusing the `tdd` attribute.
- If we plan to enforce TDD in future phases (19+), this is a useful pre-investment.
- If TDD mode is not a current priority, this adds 20 lines of instruction that may go unused.
- Risk: Zero. It only affects plan generation, not execution. Plans are always reviewed before execution.
- **Recommendation:** Defer to Phase 19+ when framework core features start. Add as part of Phase 24 (Phase Mode Enforcement).

---

### CHANGE 3: Exhaustive Cross-Check

**What:** Add a paragraph requiring the plan-checker to also verify PROJECT.md requirements aren't silently dropped
**Where:** `C:\SpecNode\agents\sn-plan-checker.md`
**Source:** `gsd-plan-checker.md` v1.21.1 — 1 new paragraph
**What it does:** After checking the plan against the phase goal, the checker also reads PROJECT.md requirements and verifies no relevant requirement is unmapped. Unmapped requirements = automatic blocker.

**Justification: YES — Port this.**
- SpecNode already has BOM/Manifest checks (plan tracks promised vs delivered), but there's no check that PROJECT.md-level requirements propagate into plans.
- This closes a real gap: a plan could satisfy its phase goal while silently ignoring a PROJECT.md requirement that's relevant to the phase.
- The check is additive — it adds one more validation step without changing existing checks.
- Risk: Very low. Worst case: the checker flags a false positive (a PROJECT.md requirement it thinks is relevant but isn't), which the planner can address in revision. Better to over-flag than under-flag.

---

### CHANGE 4: Codebase Scout Step in Discuss-Phase

**What:** Add a "scout codebase" step to `sn-phase-discuss` that scans existing code before generating gray areas
**Where:** `C:\SpecNode\specnode\workflows\discuss-phase.md` and `C:\SpecNode\commands\sn\phase\1-discuss.md`
**Source:** `gsd discuss-phase.md` v1.21.1 workflow + command — ~40 new lines in workflow, 2 new tools + 8 rewritten steps in command

**What it does:**
1. Before analyzing the phase, performs a lightweight codebase scan (~10% context budget)
2. Checks for existing `.planning/codebase/*.md` maps first
3. If no maps, does targeted grep for files related to phase goal terms
4. Builds internal `<codebase_context>` with: reusable assets, established patterns, integration points
5. Gray areas become "code-informed" — e.g., "You already have a Card component in src/components/"
6. CONTEXT.md output now includes a `<code_context>` section

**Justification: YES — Port this. This is the most valuable change in v1.21.1.**
- Currently, discuss-phase asks gray area questions in a vacuum. The user has to manually point out existing code. This wastes time and leads to plans that reinvent existing patterns.
- We already have codebase maps from Phase 5 (`/sn-project-map`) but discuss-phase doesn't use them. This connects the two.
- The scout is budget-capped at 10% context, so it won't bloat the discussion.
- Risk: Low. The scout output is session-only (not written to disk) and only informs question generation. If it finds nothing, the flow falls back to the current behavior.
- **Implementation note:** SN's discuss workflow (4-phase adaptive questioning) is structurally different from GSD's (step-based). The scout step should be inserted as a new "Phase 0" before Phase A (Scope Clarification).

---

### CHANGE 5: Context7 MCP Integration

**What:** Add `mcp__context7__resolve-library-id` and `mcp__context7__query-docs` to discuss-phase
**Where:** `C:\SpecNode\commands\sn\phase\1-discuss.md` (allowed-tools section)
**Source:** `gsd discuss-phase.md` v1.21.1 command

**What it does:** During gray area discussions about library choices (e.g., "should we use Zod or Joi?"), the agent can look up actual library documentation via Context7 to give informed recommendations.

**Justification: CONDITIONAL — Only if Context7 MCP is installed.**
- Context7 is an external MCP server. If it's not configured, these tools would fail silently or produce errors.
- If it IS configured, this is a clear improvement — library discussions go from "I think Zod is better" to "According to Zod's docs, it supports X".
- Risk: Low if MCP is present, noise if absent. The tool references are just strings in the allowed-tools list.
- **Recommendation:** Add the tools but wrap usage in the command spec logic with "IF Context7 is available" conditional. Check during Phase 15 if Context7 is in the MCP config.

---

### CHANGE 6: `<code_context>` Template Section

**What:** Add a `<code_context>` section to the context template
**Where:** `C:\SpecNode\specnode\templates\context.md`
**Source:** `gsd context.md` v1.21.1 template

**What it does:** Adds a structured section to CONTEXT.md output:
```markdown
<code_context>
## Existing Code Insights
### Reusable Assets
### Established Patterns
### Integration Points
</code_context>
```

**Justification: YES — Port this (pairs with Change 4).**
- This is the output side of the codebase scout (Change 4). Without this template section, the scout findings have nowhere structured to land in the CONTEXT.md file.
- The section is optional — if no scout was performed, it can be left empty or omitted.
- Risk: Zero. It adds an optional section to a template. Existing CONTEXT.md files are unaffected.
- **Dependency:** Should be adopted together with Change 4.

---

### CHANGE 7: Update GSD Installation Files

**What:** Update the GSD files at `~/.claude/get-shit-done/` from v1.21.0 to v1.21.1
**Where:** `C:\Users\jansi\.claude\get-shit-done\` (global installation)
**Source:** Full v1.21.1 download

**What it does:** Updates the dormant GSD installation with:
- 67 path portability fixes (hardcoded → `$HOME`/`~`)
- Bug fixes (getMilestoneInfo, milestone scoping, regex escaping)
- New agent features (paralysis guard, TDD, cross-check)
- Codebase scout workflow
- VERSION file 1.21.0 → 1.21.1

**Justification: NO — Skip this entirely.**
- SpecNode never calls GSD runtime. Updating it changes nothing functional.
- The path portability fixes are irrelevant — the current hardcoded paths (`C:/Users/jansi/...`) already work on this machine because the installer resolved them at install time.
- If we ever need to run raw `/gsd:*` commands, we'd want the update. But SpecNode has fully replaced GSD's command surface.
- Updating creates unnecessary git noise and a false sense of progress.
- Risk of updating: The `add-todo.md` and `check-todos.md` workflows would lose Phase 14 feature numbers. Even though SN doesn't call these, having them misaligned with SN's design is confusing.
- **Recommendation:** Leave GSD installation frozen at v1.21.0. SpecNode is the active layer. Port individual improvements (Changes 1-6) into SN files directly.

---

## Summary Decision Matrix

| # | Change | Target | Verdict | Reason |
|---|--------|--------|---------|--------|
| 1 | Analysis paralysis guard | `sn-executor.md` | **YES** | Prevents known failure mode, zero risk |
| 2 | Task-level TDD guidance | `sn-planner.md` | **DEFER** | Useful but not needed until Phase 19+ |
| 3 | Exhaustive cross-check | `sn-plan-checker.md` | **YES** | Closes real gap in requirement propagation |
| 4 | Codebase scout step | `discuss-phase.md` workflow + command | **YES** | Most valuable change — grounds discussions in code |
| 5 | Context7 MCP tools | `1-discuss.md` command spec | **DEFER** | Only if Context7 MCP is configured |
| 6 | `<code_context>` template | `context.md` template | **YES** | Pairs with Change 4, zero risk |
| 7 | Update GSD installation | `~/.claude/get-shit-done/` | **NO** | GSD is dormant, update adds no value |

**Accepted: 4 changes (1, 3, 4, 6)**
**Deferred: 2 changes (2, 5)**
**Rejected: 1 change (7)**
