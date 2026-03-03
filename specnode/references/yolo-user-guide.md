---
name: yolo-user-guide
version: 1.0.0
description: "Complete user guide for YOLO automation — commands, architecture, model dispatch, and troubleshooting"
domain: yolo
authority: "YOLO command usage, pipeline behavior, failure recovery, and cost tracking"
token-estimate: 4000
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "All YOLO commands (project, milestone, phase, wave, roadmap migrate)",
    "Pipeline architecture and step flow",
    "Model dispatch and SUITABILITY mapping",
    "Cost tracking and budget management",
    "Troubleshooting common YOLO failures"
  ]
  DOES_NOT_COVER: [
    "Internal TypeScript API details (see source code TSDoc)",
    "Bug Hunter verification system (see Phase 34 docs)",
    "When to use YOLO vs manual (see yolo-best-practices.md)",
    "Component architecture internals (see yolo-architecture.md)"
  ]
  CONSULT_WHEN: "A user wants to automate phase execution, run a milestone YOLO, or troubleshoot a failed YOLO pipeline."
</scope>

## Commands

### sn project new --yolo

Initialize a new SpecNode project with automatic context detection. Scans your repository for README.md, package.json, tsconfig.json, directory structure, and CI configuration to auto-answer all setup questions.

**Usage:**
```
sn project new [name] --yolo
```

**Options:**
| Flag | Description |
|------|-------------|
| `--yolo` | Non-interactive mode — auto-answers from repo context |

**What it produces:**
- `.planning/PROJECT.md` — project context with tech stack, constraints, decision log
- `.planning/REQUIREMENTS.md` — auto-generated requirements from codebase analysis
- `.planning/ROADMAP.md` — phase plan with dependency structure
- `.planning/STATE.md` — project state tracker
- `.planning/research/SUMMARY.md` — lightweight research summary
- `.specnode/config.json` — default configuration

**Decision confidence:** Each auto-answer is tagged `[AUTO | confidence: HIGH/MEDIUM/LOW]`. LOW confidence decisions are flagged for human review in the output summary.

**Source:** `src/cli/commands/project/new.ts` — `runYoloInit()`, `scanRepoContext()`, `detectProjectName()`

---

### sn milestone new --yolo

Create a new milestone with automatic carry-forward of deferred items from the previous milestone. Auto-approves the generated roadmap without interactive prompts.

**Usage:**
```
sn milestone new --yolo
```

**Options:**
| Flag | Description |
|------|-------------|
| `--yolo` | Non-interactive mode — auto-carry-forward and auto-approve |

**Behavior:**
1. Reads current STATE.md and previous milestone artifacts
2. Auto-includes or auto-defers carry-forward items with justification
3. Generates ROADMAP.md with dependency structure
4. Auto-approves the roadmap with a decision log entry

---

### sn milestone yolo

The milestone-level YOLO orchestrator. Reads the dependency graph from ROADMAP.md, computes parallel wave groups, and launches Phase YOLO agents for each phase in a wave concurrently. Human checkpoint between waves.

**Usage:**
```
sn milestone yolo [OPTIONS]
```

**Options:**
| Flag | Description | Default |
|------|-------------|---------|
| `--dry-run` | Display wave plan without executing | false |
| `--auto-approve` | Skip human checkpoints between waves | false |
| `--model <model>` | Force a specific model for all steps | auto (SUITABILITY-based) |
| `--from-wave <N>` | Resume from wave N (skip earlier waves) | 0 |
| `--roadmap <path>` | Path to ROADMAP.md | .planning/ROADMAP.md |

**Flow:**
1. Parse ROADMAP.md and build DependencyGraph
2. Filter out already-shipped phases
3. Compute wave groups via WaveEngine
4. Assign models per phase based on SUITABILITY mapping
5. For each wave:
   - Display wave summary (phases, dependencies, assigned models)
   - Pause for human approval (unless --auto-approve)
   - Launch parallel Phase YOLO agents (one per phase in the wave)
   - Wait for all agents to complete
   - Record costs via YoloCostTracker
6. Display final cost summary and milestone status

**Source:** `src/cli/commands/milestone/yolo.ts`, `specnode/workflows/yolo-milestone.md`

---

### sn phase yolo

Automate a single phase through the full pipeline (discuss through execute, or through transition with --full-pipeline). Each step runs in an isolated Task agent with a fresh context window.

**Usage:**
```
sn phase yolo <phase-number> [OPTIONS]
```

**Options:**
| Flag | Description | Default |
|------|-------------|---------|
| `--from=<step>` | Resume from a specific step | discuss (start) |
| `--dry-run` | Display pipeline table without executing | false |
| `--full-pipeline` | Extend to 8 steps (add verify + transition) | false (6 steps) |

**Valid --from values:** discuss, research, plan, assess, freeze, execute, verify (with --full-pipeline), transition (with --full-pipeline)

**Standard Pipeline (6 steps):**

| Step | Command | Gate Artifact | YOLO Override |
|------|---------|--------------|---------------|
| 0. discuss | sn:phase-discuss --yolo | CONTEXT.md | Auto-answer all 12 rounds |
| 1. research | sn:phase-research | RESEARCH.md | Overwrite without asking |
| 2. plan | sn:phase-plan | *-PLAN.md | Auto-approve, auto-iterate checker |
| 3. assess | sn:phase-assess-plan | HARDENED-PLAN.md | Fully autonomous |
| 4. freeze | sn:phase-freeze-plan | PLAN-FROZEN.md | Fully autonomous |
| 5. execute | sn:phase-execute | SUMMARY.md | Auto-restart, skip-on-fail |

**Full Pipeline (8 steps, with --full-pipeline):**

| Step | Command | Gate Artifact | YOLO Override |
|------|---------|--------------|---------------|
| 6. verify | sn:phase-verify | VERIFICATION.md | Auto-approve if criteria pass |
| 7. transition | sn:phase-transition | ROADMAP.md updated | Auto-approve, mark SHIPPED |

**Budget:** $4.90 (6-step standard) / $6.50 (8-step with --full-pipeline)

**Source:** `commands/sn/phase/10-yolo.md`, `specnode/workflows/yolo-phase.md`

---

### sn wave --dry-run

Visualize the wave computation for a milestone's ROADMAP.md. Shows which phases can execute in parallel, the critical path, and parallelism metrics.

**Usage:**
```
sn wave --dry-run [--path <roadmap>]
```

**Options:**
| Flag | Description | Default |
|------|-------------|---------|
| `--dry-run` | Required — display wave groups | — |
| `--path <roadmap>` | Path to ROADMAP.md | .planning/ROADMAP.md |

**Example output:**
```
Wave Plan
=========

Wave 1 (2 phases — parallel):
  Phase 27: Structured Dependency Graph  [depends on: none]
  Phase 34: Bug Hunter                   [depends on: none]

Wave 2 (1 phase):
  Phase 28: Wave Computation Engine *    [depends on: 27]

Wave 3 (2 phases — parallel):
  Phase 29: Project YOLO *               [depends on: 28]
  Phase 30: Milestone-New YOLO           [depends on: 28]

Wave 4 (1 phase):
  Phase 31: Milestone YOLO Orchestrator * [depends on: 28, 29, 30]

---
Total: 8 phases, 4 waves
Critical path: 27 -> 28 -> 29 -> 31 (4 waves)
Max parallelism: 2 (Wave 1, Wave 3)
Speedup: 2.00x vs sequential (8 phases / 4 waves)
```

Phases marked with `*` are on the critical path.

**Source:** `src/cli/commands/wave.ts` — `formatWaveResult()`

---

### sn roadmap migrate

Convert prose dependency descriptions in ROADMAP.md to the structured `**Depends on:**` format required by the dependency graph parser.

**Usage:**
```
sn roadmap migrate [--dry-run] [--path <roadmap>]
```

**Options:**
| Flag | Description | Default |
|------|-------------|---------|
| `--dry-run` | Show changes without writing | false |
| `--path <roadmap>` | Path to ROADMAP.md | .planning/ROADMAP.md |

**Conversions:**
- `Depends on: Phase 27` → `**Depends on:** 27`
- `Depends on: v2.2 shipped` → `**Depends on:** None`
- `Depends on: 27, 28` → `**Depends on:** 27, 28` (already valid)

Migration is idempotent — running twice produces the same output.

**Source:** `src/cli/commands/roadmap.ts` — `normalizeDependencyLines()`

## Architecture

### YOLO Hierarchy

```
┌──────────────────────────────────────────────────────┐
│              Milestone YOLO Orchestrator              │
│            (sn milestone yolo)                        │
│                                                       │
│  ROADMAP.md ──► DependencyGraph ──► WaveEngine        │
│                                        │              │
│              ┌─────────────────────────┤              │
│              ▼                         ▼              │
│      ┌──── Wave 1 ────┐      ┌──── Wave 2 ────┐     │
│      │ Phase A  Phase B│      │     Phase C     │     │
│      │ (parallel)      │      │                 │     │
│      └─────────────────┘      └─────────────────┘     │
│              │                         │              │
│         [checkpoint]            [checkpoint]          │
│                                                       │
│              YoloCostTracker (running aggregate)       │
└──────────────────────────────────────────────────────┘
```

### Phase YOLO Pipeline (8-step with --full-pipeline)

```
Step 0        Step 1        Step 2       Step 3         Step 4
discuss ────► research ────► plan ────► assess ────► freeze
  │             │             │           │              │
  ▼             ▼             ▼           ▼              ▼
CONTEXT.md   RESEARCH.md  *-PLAN.md  HARDENED-      PLAN-
                                     PLAN.md        FROZEN.md

Step 5        Step 6           Step 7
──► execute ────► verify ────► transition
      │             │              │
      ▼             ▼              ▼
   SUMMARY.md  VERIFICATION.md  ROADMAP.md
                                (status: SHIPPED)

Each step runs in an isolated Task agent (~fresh context window).
Orchestrator carries only ~3K tokens between steps:
  - Phase number and slug
  - Completed steps list
  - Gate artifact existence (not contents)
```

### Milestone Orchestrator Flow

```
ROADMAP.md
    │
    ▼
DependencyGraph.fromRoadmap()
    │
    ├── filterUnshippedPhases()
    │
    ▼
WaveEngine.computeWaves()
    │
    ▼
assignPhaseModels() ◄── SUITABILITY_MODEL_MAP
    │
    ▼
╔═══════════════════════════════════════╗
║  Wave 1                               ║
║  ┌─────────┐  ┌─────────┐            ║
║  │ Phase 27│  │ Phase 34│  (parallel) ║
║  │ YOLO 8  │  │ YOLO 8  │            ║
║  └─────────┘  └─────────┘            ║
╚═══════════════════════════════════════╝
         │
    [Human Checkpoint — approve/skip/abort]
         │
         ▼
╔═══════════════════════════════════════╗
║  Wave 2                               ║
║  ┌─────────┐                          ║
║  │ Phase 28│  (sequential — 1 phase)  ║
║  │ YOLO 8  │                          ║
║  └─────────┘                          ║
╚═══════════════════════════════════════╝
         │
    [Human Checkpoint]
         │
         ▼
    ... continue until all waves complete ...
         │
         ▼
YoloCostTracker.renderCostTable()
```

## Model Dispatch

The milestone orchestrator reads each command spec's SUITABILITY field and maps it to a Claude model tier:

| SUITABILITY | Model | Use Case |
|-------------|-------|----------|
| BEST_REASONING | claude-opus-4-6 | Discuss, complex planning |
| BEST_EXECUTION | claude-sonnet-4-20250514 | Balanced execution tasks |
| BEST_BALANCED | claude-sonnet-4-20250514 | General-purpose work |
| TIER_1 | claude-sonnet-4-20250514 | Standard tier tasks |
| FASTEST | claude-sonnet-4-20250514 | Speed-optimized tasks |
| DETERMINISTIC_CODE | claude-sonnet-4-20250514 | Code generation |
| CHEAPEST | claude-haiku-3-20250414 | Simple, high-volume tasks |
| UTILITY | claude-haiku-3-20250414 | Utility operations |

**Override:** Use `sn milestone yolo --model <model-id>` to force all steps to use a specific model.

**Source:** `SUITABILITY_MODEL_MAP` in `src/cli/commands/milestone/yolo.ts`

## Cost Tracking

YoloCostTracker aggregates costs across the YOLO pipeline:

- **Per-phase recording:** Each completed phase reports model, token counts, wall time
- **Per-wave aggregation:** Wave cost = sum of parallel phase costs; wall time = max of parallel phases
- **Per-model breakdown:** Shows spend by model tier with token counts and percentage
- **Budget thresholds:** Warning at 80% of budget, hard stop at 100%
- **Speedup factor:** Sequential estimate / (actual wall time - checkpoint pauses)
- **Default budget:** $50 per milestone YOLO run
- **Persistence:** Telemetry stored in StateManager `yolo_telemetry` table

**Source:** `src/core/execution/YoloCostTracker.ts`

## Troubleshooting

| # | Symptom | Cause | Fix |
|---|---------|-------|-----|
| 1 | `DependencyGraph: Circular dependency detected. Cycle: Phase X -> Phase Y -> Phase X` | ROADMAP.md has circular dependencies between phases | Edit ROADMAP.md to remove the cycle. Use `sn wave --dry-run` to validate the dependency graph before running YOLO. |
| 2 | `DependencyGraph: Phase N depends on Phase M, but Phase M does not exist` | A phase references a dependency that is not in the roadmap | Add the missing phase to ROADMAP.md or remove the dependency. Run `sn roadmap migrate` to normalize dependency formats. |
| 3 | `Step 'execute' failed to produce SUMMARY.md after 2 attempts` | The execute step failed to complete — code compilation error, test failure, or Task agent context issue | Check the phase directory for partial artifacts. Fix the underlying issue. Resume with `sn phase yolo N --from=execute`. |
| 4 | `Budget warning: 80% of $50.00 limit reached ($40.00 spent)` | YOLO pipeline approaching budget limit — many phases or expensive model | Reduce remaining phases, use `--model claude-haiku-3-20250414` for cheaper execution, or increase budget limit. |
| 5 | `Budget exceeded: 100% of $50.00 limit ($50.00+ spent)` | YOLO pipeline has exceeded the configured budget — hard stop triggered | Pipeline halts. Completed work is preserved. Resume with `--from-wave` after adjusting budget or reducing remaining scope. |
| 6 | `No phases found in roadmap` or empty wave result | All phases are already SHIPPED, or ROADMAP.md has no phase entries | Verify ROADMAP.md has unshipped phases. Check the Progress table for status values. |
| 7 | `ROADMAP.md not found at <path>` | File path does not resolve to an existing ROADMAP.md | Verify `.planning/ROADMAP.md` exists. Use `--roadmap <path>` or `--path <path>` to specify a custom location. |
| 8 | Degraded output quality in later pipeline steps | Context overflow in a single agent handling too much content | This is why Phase YOLO uses Task agent isolation — each step gets a fresh context. If quality degrades, break complex phases into smaller ones. |
| 9 | Pipeline interrupted mid-step (network, crash) | External interruption — partial artifacts may exist on disk | Check the phase directory for existing artifacts. Resume with `sn phase yolo N --from=<last-incomplete-step>`. Completed step artifacts are preserved. |
| 10 | `WaveEngine: unable to place all phases — possible cycle in graph` | The dependency graph has an unresolvable cycle that was not caught in strict mode | This indicates a graph construction issue. Re-run with strict mode enabled (`DependencyGraph.fromRoadmap` default). Fix the cycle in ROADMAP.md. |

## Related References

- **Architecture details:** See `specnode/references/yolo-architecture.md`
- **Best practices & decision matrix:** See `specnode/references/yolo-best-practices.md`
- **Phase YOLO spec:** See `commands/sn/phase/10-yolo.md`
- **Milestone YOLO spec:** See `commands/sn/milestone/6-yolo.md`
