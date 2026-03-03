# Cross-Phase Linkage Report

> Date: 2026-02-27
> Phases covered: 1-13 (14 directories)
> BOM audits referenced: 14
> Pre-flight linkage check: PASS (76/76 checks, 2 low-severity warnings)

---

## Summary Statistics

| Metric | Value |
|--------|-------|
| Total phases audited | 14 (Phases 1, 2, 3, 4, 5, 5.1, 6, 7, 8, 9, 10, 11, 12, 13) |
| Total plans executed across all phases | 43 |
| Total source files created (across all phases) | 71 |
| Total source files modified (across all phases) | 66 modification events (across ~25 unique files) |
| Total SN agents | 11 |
| Total SN workflows | 14 |
| Total SN references | 8 |
| Total SN templates | 22 (17 top-level + 5 codebase/) |
| Total SN commands | 34 |
| SN components referenced by execution phases | 0 (all phases predate SN component system) |
| Most-modified file | `src/cli/commands/plan.ts` (touched by 7 phases) |
| Phase with most deliverables | Phase 5 (16 new files, 4 modified) |
| Phase with fewest deliverables | Phase 12 (0 source files; documentation-only) |
| Average BOM compliance | 98.3% |

---

## Agent Linkage Map

All 11 agents were created in the **Build Phase** (commit `74ae65d`), not by any of the 14 execution phases. No execution phase (1-13) explicitly references any SN agent by name. This is expected: all phases were executed under the older GSD framework before the SN agent system was defined.

| Agent | Created By | Referenced By Phases | Spawned By Workflows |
|-------|-----------|---------------------|---------------------|
| `sn-codebase-mapper` | Build Phase (Step 3) | None | `map-codebase` |
| `sn-project-researcher` | Build Phase (Step 3) | None | `new-project` |
| `sn-mapper-worker` | Build Phase (Step 3) | None | _(spawned by `sn-codebase-mapper` coordinator)_ |
| `sn-researcher-worker` | Build Phase (Step 3) | None | _(spawned by `sn-project-researcher` coordinator)_ |
| `sn-phase-researcher` | Build Phase (Step 3) | None | `plan-phase`, `research-phase` |
| `sn-planner` | Build Phase (Step 3) | None | `plan-phase`, `quick` |
| `sn-plan-checker` | Build Phase (Step 3) | None | `plan-phase`, `quick` |
| `sn-executor` | Build Phase (Step 3) | None | `execute-phase`, `quick`, `add-tests` |
| `sn-verifier` | Build Phase (Step 3) | None | `verify-work`, `quick` |
| `sn-debugger` | Build Phase (Step 3) | None | `debug` |
| `sn-roadmapper` | Build Phase (Step 3) | None | `new-project`, `new-milestone` |

**Phase references: 0/11 agents referenced by any execution phase.**
**Workflow references: 11/11 agents referenced by at least one workflow.**

---

## Workflow Linkage Map

All 14 workflows were created in the **Build Phase** (commit `b2abec9`). The only workflow referenced by execution phases is `execute-plan.md`, which is the **external GSD workflow** (`C:/Users/jansi/.claude/get-shit-done/workflows/execute-plan.md`), not any SN workflow. Also `summary.md` template is referenced as an output format guide in later phases.

| Workflow | Referenced By Phases | Agents Used |
|----------|---------------------|-------------|
| `new-project` | None | `sn-project-researcher`, `sn-roadmapper` |
| `plan-phase` | None | `sn-phase-researcher`, `sn-planner`, `sn-plan-checker` |
| `execute-phase` | None | `sn-executor` |
| `verify-work` | None | `sn-verifier` |
| `map-codebase` | None | `sn-codebase-mapper` |
| `research-phase` | None | `sn-phase-researcher` |
| `discuss-phase` | None | _(conversational, no agents)_ |
| `debug` | None | `sn-debugger` |
| `quick` | None | `sn-planner`, `sn-executor`, `sn-plan-checker`, `sn-verifier` |
| `settings` | None | _(conversational, no agents)_ |
| `health` | None | _(repair logic, no agents)_ |
| `add-tests` | None | `sn-executor` |
| `new-milestone` | None | `sn-roadmapper` |
| `audit-milestone` | None | _(frozen audit logic, no agents)_ |

**Note:** Phases 3, 5.1, 7, 9, 10, 11, 12, 13 reference `execute-plan.md` in their `<execution_context>`, but this is the **GSD external workflow**, not the SN `execute-phase` workflow. The SN workflows are designed to be consumed by the SN command system (commands trigger workflows which spawn agents), not by the historical phase execution process.

---

## Reference Linkage Map

All 8 references were created in the **Build Phase** (commit `bd363ba`). No execution phase (1-13) explicitly references any SN reference document by name.

| Reference | Referenced By Phases | Consumed By Commands |
|-----------|---------------------|---------------------|
| `model-profiles` | None | `sn:util:profile`, `sn:project:settings` |
| `verification-patterns` | None | `sn:phase:verify`, `sn:phase:assess-plan`, `sn:milestone:audit` |
| `phase-argument-parsing` | None | `sn:phase:plan` |
| `decimal-phase-calculation` | None | `sn:roadmap:insert` |
| `git-integration` | None | `sn:phase:execute` |
| `checkpoints` | None | `sn:phase:execute` |
| `questioning` | None | `sn:phase:discuss` |
| `tdd` | None | `sn:util:tests` |

**Phase references: 0/8 references referenced by any execution phase.**
**Command references: 8/8 references consumed by at least one command.**

---

## Source File Lineage (Key Files)

These are the core source files that appear across multiple phases. "Created" means the first phase to introduce the file. "Modified" means subsequent phases that altered it.

| File | Created (Phase) | Modified (Phases) | Total Touches |
|------|----------------|-------------------|---------------|
| `src/cli/commands/plan.ts` | 4 | 5.1, 6, 8, 9, 10, 13 | **7** |
| `src/core/StateManager.ts` | 1 | 3, 4, 5, 5.1, 9, 10 | **7** |
| `src/core/schema.ts` | 1 | 3, 4, 5, 6, 9 | **6** |
| `src/core/planner/PlanEngine.ts` | 4 | 5.1, 6, 7, 8, 10, 11 | **7** |
| `src/core/execution/NodeExecutor.ts` | 5 | 5.1, 6, 7, 9 | **5** |
| `src/cli/commands/run.ts` | 5 | 5.1, 7, 9 | **4** |
| `src/core/execution/Debugger.ts` | 5 | 5.1, 6 | **3** |
| `src/core/connectivity/LLMRouter.ts` | 2 | 10 | **2** |
| `src/core/connectivity/ConfigManager.ts` | 2 | 9, 10 | **3** |
| `src/core/connectivity/types.ts` | 2 | 10 | **2** |
| `src/core/connectivity/CostBreaker.ts` | 2 | _(referenced, not modified)_ | **1** |
| `src/core/planner/schema.ts` | 4 | 6, 9 | **3** |
| `src/cli/commands/init.ts` | 1 | 7 | **2** |
| `src/cli/index.ts` | 1 | 3, 5 | **3** |
| `src/cli/commands/doctor.ts` | 2 | 9 | **2** |
| `src/core/memory/MemoryManager.ts` | 4 | 4 (multiple sub-plans) | **1** |
| `src/core/memory/VectorStore.ts` | _(pre-11)_ | 11 | **1+** |
| `src/core/execution/ContextCompressor.ts` | _(pre-11)_ | 11 | **1+** |
| `package.json` | 1 | 2, 3, 7, 8, 9 | **6** |
| `specnode.config.json` | 2 | 5 | **2** |

---

## Most-Modified Files

Files touched by 3 or more phases (creation + subsequent modifications):

| File | Phases Touching | Role |
|------|----------------|------|
| `src/cli/commands/plan.ts` | 4, 5.1, 6, 8, 9, 10, 13 (7 phases) | Central CLI command for planning; every feature adds capabilities here |
| `src/core/planner/PlanEngine.ts` | 4, 5.1, 6, 7, 8, 10, 11 (7 phases) | Core planning engine; accumulates features (abstract, context, review, compression) |
| `src/core/StateManager.ts` | 1, 3, 4, 5, 5.1, 9, 10 (7 phases) | Central persistence layer; grows with every schema addition |
| `src/core/schema.ts` | 1, 3, 4, 5, 6, 9 (6 phases) | SQLite DDL; new tables added per feature (mapper, ADR, execution, MCP) |
| `package.json` | 1, 2, 3, 7, 8, 9 (6 phases) | Dependency manifest; new packages added per feature |
| `src/core/execution/NodeExecutor.ts` | 5, 5.1, 6, 7, 9 (5 phases) | Execution engine; extended with abstract, validation, MCP support |
| `src/cli/commands/run.ts` | 5, 5.1, 7, 9 (4 phases) | Execution CLI command; extended with budget tracking, HITL, MCP lifecycle |
| `src/core/connectivity/ConfigManager.ts` | 2, 9, 10 (3 phases) | Configuration management; extended with MCP servers, peer review config |
| `src/core/planner/schema.ts` | 4, 6, 9 (3 phases) | Plan node schema; extended with abstract field, mcp_tool type |
| `src/core/execution/Debugger.ts` | 5, 5.1, 6 (3 phases) | Debug agent; extended with budget tracking, abstract context |
| `src/cli/index.ts` | 1, 3, 5 (3 phases) | CLI entry point; extended with preAction hooks, command registration |

**Observation:** The top 3 most-modified files (`plan.ts`, `PlanEngine.ts`, `StateManager.ts`) are all touched by 7 phases each, making them the project's central accumulation points. Any future phase that adds a planning or persistence feature will almost certainly touch these files.

---

## Phase Deliverable Counts

| Phase | New Files | Modified Files | Plans | Focus |
|-------|-----------|---------------|-------|-------|
| 1 | 12 | 0 | 3 | CLI + State Engine foundation |
| 2 | 9 | 3 | 3 | LLM Connectivity infrastructure |
| 3 | 8 | 5 | 4 | Repository mapping + `spn map` |
| 4 | 12 | 7 | 6 | Planning engine + ADRs + `spn plan` + `spn memory` |
| 5 | 16 | 4 | 4 | Execution dashboard + guardrails + `spn run` |
| 5.1 | 0 | 6 | 2 | Integration gap closure (budget wiring, FK fixes) |
| 6 | 5 | 7 | 4 | Intent-aware abstract field + StrictValidator |
| 7 | 7 | 5 | 4 | AutoPurger + TestGenerator + ValidationPipeline |
| 8 | 4 | 3 | 2 | ContextParser + standardized context format |
| 9 | 5 | 10 | 3 | MCP client manager + tool adapter |
| 10 | 5 | 8 | 6 | Peer review (Critic + ScoreArbitrator + Orchestrator) |
| 11 | 1 | 8 | 4 | Context compression hardening + VectorStore fixes |
| 12 | 0 | 0 | 2 | Documentation-only (Phase 7 verification + VALID traceability) |
| 13 | 0 | 1 | 1 | `plan.ts` MCP bootstrap (gap closure) |
| **Totals** | **84** | **67** | **48** | |

**Notes:**
- "New Files" includes source files, test files, and verification scripts.
- "Modified Files" counts unique modification events (a file modified by the same phase across multiple plans counts once).
- Phase 12 created 0 source files (documentation-only phase for Phase 7 verification).
- Phase 5 was the largest phase with 16 new files (entire execution engine).

---

## Orphan Analysis

### Orphaned SN Components

All 11 agents, 14 workflows, and 8 references have **zero references from any execution phase (1-13)**.

By the narrow definition of "referenced by an execution phase," every SN component is an orphan. However, this is by design.

### Explanation

The SN component system (agents, workflows, references, commands, templates) was created in the **Build Phase**, which occurred after all 14 execution phases were complete. The timeline is:

1. **Phases 1-13** (execution phases): Built the SpecNode CLI application (`spn` tool) using the older GSD framework. Plans referenced `execute-plan.md` from the GSD external workflow, not SN workflows.
2. **Build Phase** (5 steps, commits `bd363ba` through `12a34e9`): Created the 89 SN infrastructure components (11 agents, 14 workflows, 8 references, 34 commands, 22 templates) that formalize the project's development methodology.

The SN components are **not orphans** in the traditional sense. They are the orchestration layer that will govern all future development. Specifically:

- **Agents** describe the roles that Claude assumes during different workflow phases (planner, executor, verifier, etc.)
- **Workflows** define the step-by-step processes that the SN command system triggers
- **References** provide reusable knowledge documents loaded into agent context at runtime
- **Commands** are the entry points that users invoke (e.g., `sn:phase:plan`) to trigger workflows

The reason no execution phase references them is purely chronological: the SN component system did not exist during execution. Going forward, all new phases will be executed through the SN command/workflow/agent system.

### Cross-Linkage Health (Internal SN Component Graph)

From the Pre-Flight Linkage Check:

| Check | Result |
|-------|--------|
| Agent -> Workflow linkage | 11/11 PASS (every agent spawned by at least one workflow) |
| Workflow -> Agent linkage | 14/14 PASS (every agent-referencing workflow points to existing agent files) |
| Reference -> Consumer linkage | 8/8 PASS (every reference consumed by at least one command) |
| Command -> Workflow/Reference linkage | 34/34 PASS (all execution context refs resolve) |
| Bidirectional reference checks | 8/8 PASS |

**No orphans within the SN component graph itself.** Every component is reachable from at least one other component.

---

## BOM Compliance Summary

| Phase | Compliance | Unplanned Additions | Missing Items | Verdict |
|-------|-----------|--------------------|--------------:|---------|
| 1 | 100% | 1 (`tsconfig.json`) | 0 | PASS |
| 2 | 100% | 0 | 0 | PASS |
| 3 | 100% | 6 (Plan 04 + debug files + UAT/verification) | 0 | PASS |
| 4 | 100% | 1 (`constraint-checker-verify.ts`) | 0 | PASS |
| 5 | 95% | 1 (`StateManager.getNodeDependencies`) | 0 | PASS |
| 5.1 | 100% | 0 | 0 | PASS |
| 6 | 100% | 0 | 0 | PASS |
| 7 | 96% | 1 (`package-lock.json`) | 0 | PASS |
| 8 | 100% | 0 | 0 | PASS |
| 9 | 92% | 2 (`plan.ts` mod + `ts-morph` dep) | 0 | PASS |
| 10 | 100% | 0 | 0 | PASS |
| 11 | 100% | 0 | 0 | PASS |
| 12 | 93% | 1 (VALID-01/03 scope expansion) | 0 | PASS |
| 13 | 100% | 0 | 0 | PASS |
| **Average** | **98.3%** | | | **14/14 PASS** |

**Key observations:**
- No phase has any MISSING items -- every promised deliverable was produced.
- All unplanned additions are justified (auto-fixes, implicit dependencies, UAT-driven bug fixes).
- The 4 phases below 100% (5, 7, 9, 12) all have justified deviations with LOW severity.
- 10 of 14 phases achieved 100% compliance.

---

## Source File Creation Timeline

### Phase 1: Foundation (12 files)
```
src/cli/index.ts
src/cli/loader.ts
src/core/StateManager.ts
src/core/schema.ts
src/cli/commands/init.ts
src/cli/commands/reset.ts
src/utils/git.ts
src/cli/commands/status.ts
src/cli/commands/log.ts
src/cli/commands/set-status.ts
package.json
tsconfig.json
```

### Phase 2: Connectivity (9 files)
```
src/core/connectivity/types.ts
src/core/connectivity/providers/index.ts
src/core/connectivity/RateLimiter.ts
src/core/connectivity/LLMRouter.ts
src/core/connectivity/ConfigManager.ts
src/core/connectivity/CostBreaker.ts
src/core/connectivity/utils.ts
src/cli/commands/doctor.ts
src/cli/commands/connect.ts
specnode.config.json
```

### Phase 3: Repository Mapping (8 files)
```
src/core/mapper/FileScanner.ts
src/core/mapper/ContentHasher.ts
src/core/mapper/TokenCounter.ts
src/core/mapper/types.ts
src/core/mapper/SymbolExtractor.ts
src/core/mapper/DependencyAnalyzer.ts
src/core/mapper/MapperEngine.ts
src/cli/commands/map.ts
```

### Phase 4: Planning & ADRs (12 files)
```
src/core/memory/MemoryManager.ts
src/core/planner/PlanEngine.ts
src/core/planner/schema.ts
src/core/planner/toposort.ts
src/core/memory/ADREngine.ts
src/core/memory/ConstraintChecker.ts
src/cli/commands/plan.ts
src/cli/commands/memory.ts
src/verify-04-01.ts
src/verify-04-02.ts
src/verify-04-03.ts
src/core/memory/constraint-checker-verify.ts
```

### Phase 5: Execution & Guardrails (16 files)
```
src/core/execution/BufferedStream.ts
src/core/execution/ui/TaskRow.tsx
src/core/execution/ui/FailureLogs.tsx
src/core/execution/ui/BudgetGate.tsx
src/core/execution/ui/RollbackGate.tsx
src/core/execution/ui/Dashboard.tsx
src/core/execution/SnapshotService.ts
src/core/execution/CommandRunner.ts
src/core/execution/BudgetTracker.ts
src/core/execution/GuardrailService.ts
src/core/execution/RetryManager.ts
src/core/execution/Debugger.ts
src/core/execution/NodeExecutor.ts
src/core/execution/WaveOrchestrator.ts
src/core/execution/TelemetryCollector.ts
src/cli/commands/run.ts
```

### Phase 5.1: V1 Integration Gap Closure (0 new files)
_(Modification-only phase: 6 files modified)_

### Phase 6: Intent-Aware Task Schema (5 files)
```
src/utils/string.ts
src/utils/string.test.ts
src/core/planner/StrictValidator.ts
src/core/planner/StrictValidator.test.ts
src/verify-06-01.ts
```

### Phase 7: Strict Code Tester (7 files)
```
src/core/execution/AutoPurger.ts
src/core/execution/AutoPurger.test.ts
src/core/execution/TestGenerator.ts
src/core/execution/TestGenerator.test.ts
src/core/execution/ValidationPipeline.ts
src/core/execution/ValidationPipeline.test.ts
src/core/execution/NodeExecutor.test.ts
```

### Phase 8: Standardized Context Format (4 files)
```
src/core/planner/ContextParser.ts
src/core/planner/ContextParser.test.ts
src/core/planner/PlanEngine.test.ts
src/cli/commands/plan.test.ts
```

### Phase 9: MCP Integration (5 files)
```
src/core/connectivity/mcp/types.ts
src/core/connectivity/mcp/ToolAdapter.ts
src/core/connectivity/mcp/ToolAdapter.test.ts
src/core/connectivity/mcp/MCPClientManager.ts
src/core/connectivity/mcp/MCPClientManager.test.ts
```

### Phase 10: Multi-Model Peer Review (5 files)
```
src/core/planner/review/types.ts
src/core/planner/review/ScoreArbitrator.ts
src/core/planner/review/Critic.ts
src/core/planner/review/PeerReviewOrchestrator.ts
src/core/planner/ui/ReviewDashboard.tsx
```

### Phase 11: Context Compression (1 file)
```
src/core/execution/ContextCompressor.fidelity.test.ts
```

### Phases 12-13: Gap Closure (0 new source files)
_(Phase 12: documentation-only. Phase 13: 1 file modified, 0 created)_

---

## Observations

### 1. Clean Separation Between Application Code and SN Infrastructure

The 14 execution phases (1-13) built the **SpecNode CLI application** -- the `spn` tool with its planning engine, execution engine, LLM connectivity, and MCP integration. The **Build Phase** (post-execution) created the **SN orchestration layer** -- the 89 components (agents, workflows, references, commands, templates) that formalize the development methodology. These two layers have zero cross-references: no phase plan mentions an SN agent, and no SN component references a specific phase. This clean separation means the SN system can evolve independently of the application code.

### 2. Three Hub Files Accumulate All Feature Work

`plan.ts`, `PlanEngine.ts`, and `StateManager.ts` are each touched by 7 phases, making them the project's central integration points. Any future feature that involves planning or persistence will almost certainly require changes to these files. This is an architectural concentration risk -- but also a sign of good centralization (one place to look for each concern). The `NodeExecutor.ts` (5 phases) and `schema.ts` (6 phases) are secondary hubs.

### 3. Perfect Delivery Record with Near-Perfect Compliance

Across 14 phases and 48 plans, **zero items were promised but undelivered** (0% missing rate). The average BOM compliance is 98.3%, with all 14 phases passing. The few sub-100% scores are from justified auto-fixes (cascading type changes, lockfile updates, pre-existing dependency gaps) -- none represent scope creep or architectural drift. This is an exceptionally clean execution record.

---

_Generated: 2026-02-27_
_Auditor: Claude (cross-phase-linkage)_
_Inputs: 14 BOM audit files, 11 agents, 14 workflows, 8 references, PRE-FLIGHT-LINKAGE.md_
