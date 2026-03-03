# GSD vs SpecNode Comparison Report

> Date: 2026-02-27 (updated)
> GSD Version: v1.21.0 → v1.21.1 (see GSD-1.21.1-ANALYSIS.md for full delta)
> SpecNode Version: v2.1 (post Phase 14)
> Purpose: Side-by-side analysis to identify improvement opportunities

---

## 1A. Structure Comparison

| Component | GSD | SN | Delta | Notes |
|-----------|-----|-----|-------|-------|
| Agents | 11 | 11 | 0 | Same count; SN agents are thinner (see 1B) |
| Workflows | 33 | 14 | -19 | 16 absorbed into commands, 3 true gaps |
| References | 13 | 8 | -5 | All 5 are real gaps |
| Templates | 36 | 22 | -14 | 4 critical, 6 important, 4 deferred |
| Commands | 32 | 42 | +10 | SN has namespaced + originals |
| Skills | 0 | 44 | +44 | SN-only concept (AI-facing command surface) |
| Runtime | 11 (~5200 LOC) | 5 (~800 LOC) | -6 | GSD runtime is 6x larger |
| Tests | 428 (v1.21.1) | 1098 (90 files) | +670 | GSD added 428 tests in v1.21.1; SN has app tests |
| Hooks | 3 | 0 | -3 | Context monitor, statusline, update checker |

### Architecture Differences

| Dimension | GSD | SpecNode |
|-----------|-----|----------|
| CLI surface | Flat commands (`/gsd:plan-phase`) | Namespaced dual (`sn phase plan` / `/sn-phase-plan`) |
| Quality gates | Agent instructions only | BOM/Manifest, red-team audits, constraint inheritance |
| Spec format | Inline markdown prompts | Templated specs with frontmatter, producers, consumers |
| Dependency tracking | Implicit | Explicit `<infrastructure_bom>` + `<delivery_manifest>` |
| Audit trail | None | Decision Journal in workflows, verification reports |
| Agent spawning | Direct Task() calls | Workflow-orchestrated SPAWN with MODEL selection |
| Context management | Ad-hoc | Structured `<context_filter>` between workflow phases |

### SN Advantages Over GSD
1. **BOM/Manifest accountability** — every phase tracks what was promised vs delivered
2. **Red-team audits** — plan-checker agent + 5-check verification pattern
3. **Namespaced CLI** — 42 commands organized into 7 namespaces (phase, project, milestone, roadmap, session, todo, util)
4. **Skills layer** — 44 AI-facing skill files separate from human CLI
5. **Template system** — 22 locked templates enforce consistent output across all agents
6. **Test coverage** — 90 files, 1098 tests vs GSD's 8 framework tests
7. **Decision Journal** — FORK and ASK_USER steps record rejected alternatives

### GSD Advantages Over SN
1. **Agent depth** — 3-5x more operational detail in core agents (see 1B)
2. **Runtime tooling** — 60+ CLI subcommands agents call during execution
3. **Deviation framework** — 4-rule system for handling plan surprises
4. **Integration checking** — Dedicated cross-phase verification agent
5. **Stub detection** — 20+ anti-pattern signatures for catching incomplete work
6. **Continuation protocol** — Standardized session handoff format
7. **Hooks** — Context monitoring, statusline updates, version checking

---

## 1B. Agent Depth Comparison

### Overview

| Agent Pair | GSD Lines | SN Lines | Ratio | Assessment |
|------------|-----------|----------|-------|------------|
| planner | ~900 | 176 | 5.1x | **CRITICAL** — missing goal-backward, decomposition strategy, revision mode |
| executor | ~470 | 173 | 2.7x | **CRITICAL** — missing deviation framework, checkpoint protocol, TDD mode |
| verifier | ~574 | 171 | 3.4x | **CRITICAL** — missing goal-backward verification, stub detection, anti-patterns |
| integration-checker | 444 | 0 | N/A | **CRITICAL** — SN has no equivalent agent |
| phase-researcher | ~400 | 179 | 2.2x | Adequate — SN covers key concepts |
| plan-checker | ~350 | 171 | 2.0x | Adequate — SN's 5-check framework is solid |
| debugger | ~300 | 175 | 1.7x | Adequate — hypothesis-driven approach covers it |
| codebase-mapper | ~250 | 251 | 1.0x | **Parity** — SN coordinator pattern is equivalent |
| project-researcher | ~280 | 235 | 1.2x | **Parity** — SN coordinator + workers covers it |
| roadmapper | ~200 | 168 | 1.2x | Adequate — SN adds complexity buckets |
| mapper-worker | ~180 | 187 | 1.0x | **Parity** — 4 variant system identical |

### Planner — Critical Missing Concepts

| Concept | GSD Has | SN Lacks | Impact |
|---------|---------|----------|--------|
| Goal-backward must-haves | Derives verification targets FROM phase goal BEFORE planning | Plans forward only — no must-haves derivation | Verifier has nothing to check against except acceptance criteria |
| Skill/project discovery | Reads `.claude/skills/`, CLAUDE.md before planning | Relies only on RESEARCH.md | Misses available tools and conventions |
| Decomposition strategy | 2-3 tasks per plan, parallel-optimized, explicit complexity caps | No task count guidance | Plans can be too granular or too coarse |
| Revision mode | Structured feedback loop from plan-checker with point-by-point response | "Address every item" — no structured process | Revision quality is inconsistent |
| Gap closure mode | `--gaps` flag triggers different planning strategy from audit findings | Mentioned in workflow flag, not in agent | Agent doesn't know how to handle gap closure |
| CONTEXT.md respect | Locked decisions are non-negotiable constraints | Reads CONTEXT.md if exists, no enforcement | User decisions can be overridden |

### Executor — Critical Missing Concepts

| Concept | GSD Has | SN Lacks | Impact |
|---------|---------|----------|--------|
| 4-rule deviation framework | (1) Auto-fix bugs, (2) Add missing critical, (3) Fix blocking, (4) Ask about architectural | "Stop on Surprise" — binary stop/continue | Most deviations are fixable without stopping |
| Scope boundaries | Only fix issues from current task | No explicit scope boundary | Executor may over-fix |
| Fix attempt limit | 3 max → deferred-items.md | No limit | Infinite retry loops possible |
| Auth gate recognition | Distinct from bugs — requires user action | Not mentioned | Auth issues treated as bugs |
| Checkpoint protocol | 3 types: human-verify, decision, human-action | Wave-level only | No mid-wave checkpoints for complex tasks |
| Continuation handling | Resume from any checkpoint with full context | Resume from wave boundary only | Lost work on mid-wave failures |
| TDD mode | RED → GREEN → REFACTOR cycle | "Test what you build" philosophy only | No structured test-first approach |
| Task commit protocol | Type table (feat/fix/test/refactor/chore), format, hash recording | Wave-level commits only | Less granular commit history |
| State management | advance-plan, update-progress, record-metric, add-decision | No runtime state calls | Progress not tracked during execution |

### Verifier — Critical Missing Concepts

| Concept | GSD Has | SN Lacks | Impact |
|---------|---------|----------|--------|
| Goal-backward verification | Task completion ≠ goal achievement; derives must-haves from goal | Checks acceptance criteria only | Passes phases that completed tasks but missed the point |
| Must-haves derivation | 3-level fallback: PLAN frontmatter → ROADMAP → phase goal | No derivation hierarchy | Verification targets are whatever the plan says |
| 3-level artifact verification | EXISTS → SUBSTANTIVE → WIRED | EXISTS only (Glob check) | Files can exist but be empty stubs |
| 4 wiring patterns | Component→API, API→DB, Form→Handler, State→Render | No wiring checks | Components can exist without being connected |
| Re-verification mode | Gap tracking, regression checks on re-run | Single-pass only | Can't verify fixes without re-running everything |
| Requirements cross-reference | REQ → implementation tracing | Mentions REQUIREMENTS.md, no tracing | Requirements coverage is manual |
| Anti-pattern scanning | TODO/FIXME, empty implementations, console.log-only | Not mentioned | Stubs slip through verification |
| Stub detection | 20+ signatures for React, API, wiring patterns | Not mentioned | False PASS on stub implementations |
| Human verification routing | When automated can't verify — routes to user | WARN items go to UAT, no explicit routing | Some checks silently skipped |

### Integration Checker — Complete Gap

SN has **no equivalent** to GSD's integration-checker agent. This agent provides:

1. **Export/import mapping** — traces what each phase exports and what subsequent phases import
2. **API coverage** — every route has at least one consumer
3. **Auth protection** — protected routes actually use auth middleware
4. **E2E flow tracing** — Component → API → DB → Response → Display
5. **Requirements integration map** — cross-phase wiring verification

Without this, cross-phase integration is verified only during milestone audits (manual, late, expensive).

---

## 1C. Workflow Gap Analysis

| GSD Workflow | SN Status | Assessment |
|---|---|---|
| verify-phase | **TRUE GAP** | Goal-backward structural verification (complements UAT-focused verify-work.md) |
| plan-milestone-gaps | **TRUE GAP** | Auto-create phases from milestone audit gap findings |
| transition | **TRUE GAP** | Phase completion → state update → next phase advancement |
| list-phase-assumptions | Absorbed | Handled by `sn-phase-assumptions` command |
| progress | Absorbed | Handled by `sn-project-progress` command |
| resume-project | Absorbed | Handled by `sn-session-resume` command |
| add-phase | Absorbed | Handled by `sn-roadmap-add` command |
| insert-phase | Absorbed | Handled by `sn-roadmap-insert` command |
| remove-phase | Absorbed | Handled by `sn-roadmap-remove` command |
| reorder-phases | Absorbed | Handled by `sn-roadmap-reorder` command |
| new-milestone | Already exists | `specnode/workflows/new-milestone.md` |
| audit-milestone | Already exists | `specnode/workflows/audit-milestone.md` |
| research-phase | Already exists | `specnode/workflows/research-phase.md` |
| plan-phase | Already exists | `specnode/workflows/plan-phase.md` |
| execute-phase | Already exists | `specnode/workflows/execute-phase.md` |
| verify-work | Already exists | `specnode/workflows/verify-work.md` |
| debug | Already exists | `specnode/workflows/debug.md` |
| map-codebase | Already exists | `specnode/workflows/map-codebase.md` |
| new-project | Already exists | `specnode/workflows/new-project.md` |

**Summary:** 3 true gaps (verify-phase, plan-milestone-gaps, transition). 16 correctly absorbed into namespaced commands. 10 already exist.

---

## 1D. Reference Gap Analysis

| Missing Reference | Priority | Why SN Needs It | Domain |
|---|---|---|---|
| `ui-patterns.md` | **CRITICAL** | CLI output consistency — banners, symbols, progress bars, error formatting | ui |
| `planning-config.md` | **CRITICAL** | Users and agents can't discover `.specnode/config.json` options | config |
| `continuation-format.md` | **HIGH** | No standard for session handoff blocks | continuation |
| `model-profile-resolution.md` | **MEDIUM** | Agent model selection logic undocumented | models |
| `git-planning-commit.md` | **MEDIUM** | Planning artifact commit conventions differ from code commits | git |

### Existing References (8)

| Reference | Domain | Status |
|-----------|--------|--------|
| model-profiles.md | models | Current — covers 3-tier system |
| verification-patterns.md | verification | Current — covers PASS/WARN/FAIL taxonomy |
| phase-argument-parsing.md | parsing | Current — covers phase number validation |
| decimal-phase-calculation.md | parsing | Current — covers inserted phases |
| git-integration.md | git | Current — covers wave commits, safety |
| checkpoints.md | checkpoints | Current — covers wave checkpoints |
| questioning.md | questioning | Current — covers 3-round adaptive framework |
| tdd.md | testing | Current — covers criteria-driven test generation |

---

## 1E. Template Gap Analysis

### Tier 1 — Critical (blocks quality)

| Template | Type | Why Missing Hurts |
|----------|------|-------------------|
| `context.md` | phase | Phase decisions are captured ad-hoc with no standard format |
| `discovery.md` | phase | Lightweight research has no scaffold — agents improvise |

### Tier 2 — Important (improves consistency)

| Template | Type | Why Missing Hurts |
|----------|------|-------------------|
| `user-setup.md` | phase | Human setup steps (API keys, auth) are buried in plan tasks |
| `validation.md` | phase | Test coverage planning has no standard structure |
| `uat.md` | phase | UAT is conversational with no structured format |
| `retrospective.md` | milestone | Milestone lessons learned are prose, not structured |
| `summary-minimal.md` | phase | Simple phases forced to use heavy summary template |
| `summary-complex.md` | phase | Complex phases can't capture decisions/deviations |

### Tier 3 — Deferred (nice to have)

| Template | Type | Why Missing Hurts |
|----------|------|-------------------|
| `continue-here.md` | session | No standard for session continuity after `/clear` |
| `debug.md` | session | Debug sessions tracked in analysis files, not structured |

### Not Ported (GSD-specific)

| Template | Reason |
|----------|--------|
| `research-project/*` (5 files) | SN uses coordinator+worker pattern instead of subtemplates |
| `agent-prompt.md` | SN has `specnode/templates/agent.md` which is richer |

---

## 1F. Runtime Gap Analysis

### GSD Runtime (gsd-tools.cjs — ~2500 LOC, 60+ subcommands)

| Category | GSD Commands | SN Coverage | Gap |
|----------|-------------|-------------|-----|
| State management | `state advance-plan`, `state update-progress`, `state record-metric`, `state add-decision`, `state add-blocker` | StateManager.ts covers basics | Missing progress/metric/decision tracking |
| Roadmap ops | `roadmap update-plan-progress`, `roadmap get-phase` | Partial via CLI | Missing programmatic API for agents |
| Requirements | `requirements mark-complete`, `requirements get-status` | Manual only | No automated requirement tracking |
| Verification | `verify check-summary`, `verify check-requirements` | Verifier agent handles this | Adequate — agent-based approach works |
| Phase CRUD | `phase create`, `phase update-status` | CLI commands | Adequate for current needs |
| Frontmatter | `parse-frontmatter`, `update-frontmatter` | None | Not needed — SN agents read markdown directly |

### Assessment

SN's agent-based architecture reduces the need for GSD's runtime tooling. Agents read/write files directly rather than calling CLI subcommands. The gap is real but less impactful because:
1. SN agents have richer file I/O capabilities (Read/Write/Edit tools)
2. State management is handled by StateManager.ts with structured updates
3. Verification is agent-driven, not command-driven

**Deferred:** Runtime enrichment is a v2.2+ concern (Phase 21: Pulse Dashboard would need it).

---

## 1G. Prioritized Improvement Recommendations

### Tier 1 — Do Now (highest impact, this sprint)

| # | Improvement | Type | Effort | Impact |
|---|-------------|------|--------|--------|
| 1 | Enrich sn-planner.md with goal-backward, decomposition strategy, revision mode | Agent | HIGH | Directly improves every plan |
| 2 | Enrich sn-executor.md with deviation framework, checkpoint protocol, TDD mode | Agent | HIGH | Prevents execution failures |
| 3 | Enrich sn-verifier.md with stub detection, wiring checks, anti-patterns | Agent | HIGH | Catches false passes |
| 4 | Create sn-integration-checker.md | Agent | MEDIUM | Enables cross-phase verification |
| 5 | Create verify-phase.md workflow | Workflow | MEDIUM | Goal-backward structural checks |
| 6 | Create transition.md workflow | Workflow | LOW | Automates phase advancement |
| 7 | Create plan-milestone-gaps.md workflow | Workflow | LOW | Automates gap → phase creation |

### Tier 2 — Do Soon (fills knowledge gaps)

| # | Improvement | Type | Effort | Impact |
|---|-------------|------|--------|--------|
| 8 | Create ui-patterns.md reference | Reference | LOW | CLI output consistency |
| 9 | Create planning-config.md reference | Reference | LOW | Config discoverability |
| 10 | Create continuation-format.md reference | Reference | LOW | Session handoff standard |
| 11 | Create context.md template | Template | LOW | Phase decision structure |
| 12 | Create discovery.md template | Template | LOW | Lightweight research format |

### Tier 3 — Do When Convenient

| # | Improvement | Type | Effort | Impact |
|---|-------------|------|--------|--------|
| 13-14 | model-profile-resolution.md, git-planning-commit.md | Reference | LOW | Documentation completeness |
| 15-22 | 8 remaining templates | Template | LOW | Operational consistency |

### Not Recommended

| Item | Reason |
|------|--------|
| Port GSD runtime tooling | SN's agent architecture reduces need; defer to v2.2+ |
| Port GSD hooks | SN can add these in v3.0 with Desktop App |
| Port GSD framework tests | SN has 1098 app tests; framework tests add limited value |

---

## Appendix: File Change Summary

### Files to Create (19 new)
- `specnode/reports/GSD-COMPARISON.md` (this file)
- `agents/sn-integration-checker.md`
- `specnode/references/ui-patterns.md`
- `specnode/references/planning-config.md`
- `specnode/references/continuation-format.md`
- `specnode/references/model-profile-resolution.md`
- `specnode/references/git-planning-commit.md`
- `specnode/templates/context.md`
- `specnode/templates/discovery.md`
- `specnode/templates/user-setup.md`
- `specnode/templates/validation.md`
- `specnode/templates/uat.md`
- `specnode/templates/retrospective.md`
- `specnode/templates/summary-minimal.md`
- `specnode/templates/summary-complex.md`
- `specnode/templates/continue-here.md`
- `specnode/templates/debug.md`
- `specnode/workflows/verify-phase.md`
- `specnode/workflows/plan-milestone-gaps.md`
- `specnode/workflows/transition.md`

### Files to Modify (3 enriched)
- `agents/sn-planner.md` — ~176 → ~450 lines
- `agents/sn-executor.md` — ~173 → ~470 lines
- `agents/sn-verifier.md` — ~171 → ~450 lines
