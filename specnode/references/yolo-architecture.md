---
name: yolo-architecture
version: 1.0.0
description: "YOLO orchestration engine architecture — component catalog, data flow, and context management"
domain: yolo
authority: "Internal architecture of YOLO orchestration — DependencyGraph, WaveEngine, Orchestrator, CostTracker"
token-estimate: 3000
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Component architecture of the YOLO orchestration engine",
    "Data flow between components and through disk artifacts",
    "Context management strategy (Task agent isolation)",
    "Integration points with StateManager and existing systems"
  ]
  DOES_NOT_COVER: [
    "User-facing command reference (see yolo-user-guide.md)",
    "Best practices and decision criteria (see yolo-best-practices.md)",
    "Bug Hunter verification system (Phase 34, separate domain)"
  ]
  CONSULT_WHEN: "An agent or developer needs to understand how YOLO components interact, where data flows, or why context isolation is structured the way it is."
</scope>

## Component Catalog

### 1. DependencyGraph

**File:** `src/core/graph/DependencyGraph.ts`
**Phase:** 27 — Structured Dependency Graph
**Type:** `src/core/graph/types.ts` — `DependencyGraphOptions`, `DependencyGraphJSON`

**Public API:**
- `DependencyGraph.fromRoadmap(path, options?)` — Parse ROADMAP.md and build DAG
- `DependencyGraph.fromPhases(phases, options?)` — Build DAG from phase array
- `graph.directDependencies(phaseN)` — Phases that phaseN depends on
- `graph.directDependants(phaseN)` — Phases that depend on phaseN
- `graph.allAncestors(phaseN)` — Transitive upstream dependencies
- `graph.allDescendants(phaseN)` — Transitive downstream dependants
- `graph.topologicalOrder()` — All phases in valid execution order
- `graph.hasCycle()` — Whether graph contains cycles (non-strict mode only)
- `graph.roots()` — Phases with no dependencies (wave 1 candidates)
- `graph.phases()` — All phases in the graph
- `graph.toJSON()` — JSON representation for debugging

**Key Algorithm:** Kahn's algorithm for topological sort (deterministic — sorted queue). DFS-based cycle detection provides descriptive cycle path in error messages.

**Strict vs Non-Strict Mode:** Default (strict=true) throws on cycles and missing references. Non-strict (strict=false) collects warnings and allows construction for diagnostic tools.

**Tests:** 37 tests in `src/core/graph/DependencyGraph.test.ts`

### 2. WaveEngine

**File:** `src/core/graph/WaveEngine.ts`
**Phase:** 28 — Wave Computation Engine
**Types:** `src/core/graph/types.ts` — `Wave`, `WavePhase`, `WaveResult`

**Public API:**
- `WaveEngine.computeWaves(graph)` — Compute maximally-parallel wave groups from DAG
- `WaveEngine.getCriticalPath(graph)` — Extract the longest dependency chain

**Key Algorithm:** Iterative BFS wave computation:
1. Find all phases with all dependencies satisfied (candidates for current wave)
2. Group candidates into a wave (they can execute in parallel)
3. Mark wave phases as completed
4. Repeat until no phases remain

**Output Structure:**
```
WaveResult {
  waves: Wave[]           — Ordered wave groups
  criticalPath: number[]  — Longest dependency chain (phase numbers)
  totalWaves: number      — Number of sequential waves
  maxParallelism: number  — Largest wave size
  totalPhases: number     — Sum of all wave sizes
}
```

**Critical Path:** Computed by tracking depth per phase during wave computation. The phase with maximum depth defines the critical path. Backtracking from that phase through its highest-depth dependencies reconstructs the path. Tie-breaking: lowest phase number.

**Tests:** 21 tests in `src/core/graph/WaveEngine.test.ts`

### 3. Milestone YOLO Orchestrator

**File:** `src/cli/commands/milestone/yolo.ts`
**Phase:** 31 — Milestone YOLO Orchestrator
**Workflow:** `specnode/workflows/yolo-milestone.md`
**Command Spec:** `commands/sn/milestone/6-yolo.md`

**Public API:**
- `extractSuitability(specPath)` — Read SUITABILITY from a command spec file
- `SUITABILITY_MODEL_MAP` — Maps 8 SUITABILITY values to Claude model IDs
- `filterUnshippedPhases(phases)` — Remove completed phases from the execution set
- `computeMilestoneWaves(roadmapPath)` — Chain: parse ROADMAP → filter shipped → build graph → compute waves
- `computePipelineMaxSuitability(modelOverride?)` — Find most demanding SUITABILITY across 6 pipeline specs
- `assignPhaseModels(phases, modelOverride?)` — Assign model to each phase

**Pipeline Chain:**
```
ROADMAP.md
  → RoadmapParser.parseFile()
  → filterUnshippedPhases()
  → Remove deps pointing to shipped phases
  → DependencyGraph.fromPhases()
  → WaveEngine.computeWaves()
  → assignPhaseModels()
  → Wave-by-wave execution with human checkpoints
```

**Model Dispatch Logic:** Each command spec has a SUITABILITY field (e.g., BEST_REASONING, FASTEST). The orchestrator maps this to a Claude model ID. The most demanding SUITABILITY across all 6 pipeline step command specs determines the model assigned to each phase. Override with `--model` flag.

**Tests:** 22 tests in `src/cli/commands/milestone/yolo.test.ts`

### 4. Phase YOLO Pipeline

**Command Spec:** `commands/sn/phase/10-yolo.md`
**Workflow:** `specnode/workflows/yolo-phase.md`
**Phase:** Built in Phase 31 (extended from Phase 29 baseline)

**Pipeline Steps:** 6 standard + 2 optional (--full-pipeline):

| Index | Name | Spec | Gate Artifact |
|-------|------|------|---------------|
| 0 | discuss | `commands/sn/phase/1-discuss.md` | `{N}-CONTEXT.md` |
| 1 | research | `commands/sn/phase/3-research.md` | `{N}-RESEARCH.md` |
| 2 | plan | `commands/sn/phase/4-plan.md` | `{N}-*-PLAN.md` |
| 3 | assess | `commands/sn/phase/5-assess-plan.md` | `{N}-HARDENED-PLAN.md` |
| 4 | freeze | `commands/sn/phase/6-freeze-plan.md` | `{N}-PLAN-FROZEN.md` |
| 5 | execute | `commands/sn/phase/7-execute.md` | `{N}-SUMMARY.md` |
| 6 | verify | `commands/sn/phase/8-verify.md` | `{N}-VERIFICATION.md` |
| 7 | transition | `commands/sn/phase/9-transition.md` | ROADMAP.md status |

**Task Agent Isolation:** Each step spawns a fresh Task agent. The orchestrator carries only ~3K tokens between steps (phase number, slug, completed steps list). This prevents context exhaustion — without isolation, the 200K+ token context window would fill by step 3-4.

**Gate Check:** After each step, the orchestrator verifies the gate artifact exists on disk. Missing artifact triggers retry (1 attempt), then user interaction (retry/skip/abort).

**YOLO Overrides per Step:**
- discuss: `--yolo` flag, auto-answer all 12 questioning rounds
- research: Overwrite existing without asking
- plan: Auto-approve plan, auto-iterate on checker findings
- assess: Fully autonomous (no user interaction in spec)
- freeze: Fully autonomous (no user interaction in spec)
- execute: Auto-restart partial, skip-on-fail for tasks
- verify: Auto-approve if criteria pass, fail phase on hard criteria failure
- transition: Auto-approve, mark SHIPPED in ROADMAP.md and STATE.md

### 5. YoloCostTracker

**File:** `src/core/execution/YoloCostTracker.ts`
**Phase:** 32 — YOLO Cost & Telemetry

**Public API:**
- `new YoloCostTracker(runId, budgetLimitUsd = 50)` — Constructor
- `tracker.recordPhaseComplete(phaseNumber, name, waveIndex, model, inputTokens, outputTokens, wallTimeMs)` — Record a phase completion, returns `{ warning, exceeded }`
- `tracker.addCheckpointTime(durationMs)` — Exclude human pause time from speedup calculation
- `tracker.getTotalCost()` — Cumulative cost across all phases
- `tracker.getRemainingBudget()` — Budget limit minus total cost
- `tracker.getBudgetUsagePercent()` — Usage as percentage (0-100+)
- `tracker.getWaveSummary(waveIndex)` — Per-wave cost and timing breakdown
- `tracker.getModelBreakdown()` — Per-model cost breakdown sorted by cost descending
- `tracker.getSpeedupFactor()` — Sequential estimate / (actual wall time - checkpoints)
- `tracker.getMilestoneSummary()` — Complete milestone summary with all metrics
- `tracker.renderCostTable()` — cli-table3 terminal rendering
- `tracker.getRecords()` — Readonly records for StateManager persistence

**Budget Thresholds:** Warning fires once at 80% usage. Exceeded fires once at 100%. Both are single-fire flags (fire at most once per tracker lifetime).

**Pricing Map:** Covers Claude (opus, sonnet, haiku), OpenAI (gpt-4o, gpt-4o-mini), Google (gemini-2.0-flash). Fallback pricing for unknown models: $0.005/$0.015 per 1K tokens.

**Speedup Calculation:** `speedupFactor = sum(all phase wall times) / (total elapsed - checkpoint pauses)`. Returns 1.0 if no phases recorded or actual time <= 0.

**StateManager Integration:** `yolo_telemetry` table with 4 query methods: `saveYoloTelemetry`, `getYoloTelemetryByRun`, `getYoloCostByModel`, `getYoloTotalCost`.

**Tests:** 50 tests in `src/core/execution/YoloCostTracker.test.ts`

## Data Flow

YOLO orchestration uses **disk artifacts as the communication channel** between steps. No step reads previous steps' artifacts through the orchestrator — each step reads them directly from disk.

```
Orchestrator (carries ~3K tokens)
    │
    ├── Phase number, slug
    ├── Completed steps list
    └── Gate artifact existence (boolean, not contents)

Disk (.planning/phases/{N}-{slug}/)
    │
    ├── {N}-CONTEXT.md       ← discuss writes, plan reads
    ├── {N}-RESEARCH.md      ← research writes, plan reads
    ├── {N}-*-PLAN.md        ← plan writes, assess reads
    ├── {N}-HARDENED-PLAN.md ← assess writes, freeze reads
    ├── {N}-PLAN-FROZEN.md   ← freeze writes, execute reads
    ├── {N}-SUMMARY.md       ← execute writes, verify reads
    └── {N}-VERIFICATION.md  ← verify writes, transition reads
```

**Why disk, not memory?** Each step may consume 30K-100K tokens of context. Passing all that through the orchestrator would exhaust the context window by step 3-4. Disk artifacts serve as a natural compression boundary — the next step reads only what it needs.

## Context Management

The YOLO pipeline's key architectural innovation is **context isolation via Task agents**.

**Problem:** A 6-step pipeline where each step consumes 50K tokens needs 300K tokens total — far beyond any context window.

**Solution:** Each step runs in its own Task agent with a fresh context window. The orchestrator carries only:
- Phase number (integer)
- Phase slug (string)
- Completed steps list (array of strings)
- Current step definition (command spec path, gate pattern, YOLO instructions)

Total carry-forward: ~3K tokens. Each step gets its full context budget for its own work.

**Trade-off:** Steps cannot share in-memory state. All inter-step communication goes through disk artifacts. This is intentional — it forces each step to be self-contained and produces auditable artifacts.

## Integration Points

### StateManager
- **Table:** `yolo_telemetry` — stores phase completion records per YOLO run
- **Methods:** `saveYoloTelemetry(record)`, `getYoloTelemetryByRun(runId)`, `getYoloCostByModel(runId)`, `getYoloTotalCost(runId)`
- **Lifecycle:** Records saved after each phase completes; queryable for historical cost analysis

### ROADMAP.md
- **Read:** DependencyGraph.fromRoadmap() parses phases and dependencies
- **Read:** filterUnshippedPhases() reads completion status from Progress table
- **Write:** Transition step updates Progress table to SHIPPED status with date

### BudgetTracker
- **Separate:** YoloCostTracker has its own pricing map (intentionally decoupled from BudgetTracker singleton)
- **Updated:** BudgetTracker.ts pricing map updated in Phase 32 to include current Claude model IDs

### Gate Artifacts
- **Contract:** Each pipeline step must produce its gate artifact to pass
- **Verification:** `ls .planning/phases/{N}-*/{pattern}` after each step
- **Recovery:** Missing artifact triggers retry (1x), then user choice (retry/skip/abort)

## Related References

- **User guide & commands:** See `specnode/references/yolo-user-guide.md`
- **Best practices & decision matrix:** See `specnode/references/yolo-best-practices.md`
