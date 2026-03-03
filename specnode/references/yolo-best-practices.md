---
name: yolo-best-practices
version: 1.0.0
description: "YOLO best practices — decision matrix, dependency optimization, and cost estimation"
domain: yolo
authority: "When to use YOLO, how to structure dependencies for parallelism, and how to estimate costs"
token-estimate: 3000
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "Decision matrix: when to use YOLO vs manual phase execution",
    "Dependency structuring tips for maximizing wave parallelism",
    "Cost estimation guidance for YOLO runs",
    "Hybrid approaches combining YOLO and manual phases"
  ]
  DOES_NOT_COVER: [
    "Command reference and usage (see yolo-user-guide.md)",
    "Component architecture internals (see yolo-architecture.md)",
    "Troubleshooting specific errors (see yolo-user-guide.md Troubleshooting)"
  ]
  CONSULT_WHEN: "A user is deciding whether to run YOLO, optimizing their roadmap for parallelism, or estimating the cost of a YOLO run."
</scope>

## Decision Matrix

Use this matrix to determine whether YOLO automation is appropriate for your situation.

### Five Criteria

| Criterion | YOLO Favorable | Manual Favorable |
|-----------|---------------|-----------------|
| **Project maturity** | Established patterns, >100 tests, conventions stable | Greenfield, evolving conventions, uncertain patterns |
| **Phase complexity** | Well-defined scope, clear dependencies, straightforward deliverables | Ambiguous scope, external dependencies, requires judgment calls |
| **Human review needs** | Autonomous decisions acceptable, low-stakes output | Many judgment calls, high-stakes decisions, novel architecture |
| **Cost sensitivity** | Budget available ($5-7 per phase), ROI clear for time saved | Tight budget, uncertain scope (paying for potentially wrong output) |
| **Dependency risk** | Clean DAG, independent phases, well-tested upstream | Complex inter-phase coupling, fragile upstream, undeclared dependencies |

### Scoring

- **4-5 criteria favorable** → YOLO is appropriate. Run with confidence.
- **2-3 criteria favorable** → Hybrid approach. YOLO simple phases, manual for complex ones.
- **0-1 criteria favorable** → Manual execution. YOLO would produce low-quality output.

### Three Automation Levels

**Level 1 — Phase YOLO** (lowest risk):
- Scope: Single phase, 6 or 8 steps
- Recovery: `--from=<step>` to resume any failed step
- Risk: Minimal — one phase at a time, all artifacts inspectable
- Command: `sn phase yolo N [--full-pipeline]`
- When: Any well-defined phase with clear success criteria

**Level 2 — Milestone YOLO with checkpoints** (medium risk):
- Scope: Entire milestone, multiple phases across waves
- Recovery: `--from-wave N` to resume from any wave
- Risk: Medium — multiple phases, but human checkpoint between waves
- Command: `sn milestone yolo`
- When: Milestone with good dependency structure and established patterns

**Level 3 — Full Auto** (highest risk):
- Scope: Entire milestone, no pauses
- Recovery: `--from-wave N` to resume
- Risk: Higher — no human review between waves, potential cascade failure
- Command: `sn milestone yolo --auto-approve`
- When: Well-understood milestone with all phases previously prototyped or similar to past work

### Hybrid Approaches

Not every phase in a milestone needs the same automation level:

1. **YOLO simple, manual complex:** Run `sn milestone yolo` but abort before complex phases. Run those manually, then resume with `--from-wave`.

2. **Selective --full-pipeline:** Run Phase YOLO with 6 steps (no verify/transition) for phases needing manual review. Use `--full-pipeline` for confident phases.

3. **Manual discuss, YOLO the rest:** Run `sn phase discuss N` interactively for important decisions. Then `sn phase yolo N --from=research` to automate the remaining steps.

4. **Wave-level hybrid:** In milestone YOLO, approve Wave 1 automatically, manually review Wave 2 results, then approve Wave 3. The checkpoint gate enables this.

## Dependency Structuring for Parallelism

The wave engine groups independent phases into parallel waves. Your dependency structure directly determines parallelism.

### Anti-Patterns

**Linear Chain** (no parallelism):
```
Phase 1 → Phase 2 → Phase 3 → Phase 4
Wave 1     Wave 2     Wave 3     Wave 4
```
Result: 4 waves for 4 phases. Speedup = 1.0x (no benefit from YOLO parallelism).

**Star Bottleneck** (single bottleneck):
```
         Phase 1
       /    |    \
Phase 2  Phase 3  Phase 4
```
Result: 2 waves, but Wave 1 has only 1 phase. Max parallelism = 3 in Wave 2. Better than linear, but Phase 1 is a bottleneck.

**Unnecessary Dependencies** (artificial constraints):
```
Phase 1 → Phase 2 → Phase 3  (Phase 3 does not actually need Phase 2)
```
Result: 3 waves instead of 2. Adding unnecessary dependencies extends the critical path.

### Good Patterns

**Wide DAG** (maximum parallelism):
```
Phase 1   Phase 2   Phase 3   Phase 4
(all independent — Wave 1 runs all 4 in parallel)
```
Result: 1 wave, 4x speedup. Best case for parallelism.

**Diamond** (balanced dependencies):
```
    Phase 1
   /       \
Phase 2   Phase 3
   \       /
    Phase 4
```
Result: 3 waves (Wave 1: [1], Wave 2: [2,3], Wave 3: [4]). Max parallelism = 2.

**Feature Tracks** (independent tracks with shared root):
```
     Phase 1 (foundation)
    /        \
Phase 2    Phase 4
  |           |
Phase 3    Phase 5
```
Result: 3 waves. Two independent tracks (2→3 and 4→5) run in parallel after Phase 1.

### Restructuring Tips

1. **Only declare true data dependencies.** If Phase B does not read artifacts from Phase A, do not add a dependency.

2. **Split large phases.** A phase with 2 independent feature tracks can be split into 2 phases that run in parallel.

3. **Move shared infrastructure earlier.** If multiple phases need the same foundation, make that a separate phase in Wave 1.

4. **Minimize critical path length.** The critical path determines total wave count. Restructure to shorten the longest dependency chain.

### v2.3 Example

SpecNode v2.3 (YOLO Orchestration Engine) has 8 phases:

```
Wave 1: Phase 27 (Dependency Graph), Phase 34 (Bug Hunter)    — parallel, no deps
Wave 2: Phase 28 (Wave Engine)                                 — depends on 27
Wave 3: Phase 29 (Project YOLO), Phase 30 (Milestone-New YOLO) — depend on 28
Wave 4: Phase 31 (Orchestrator)                                 — depends on 28, 29, 30
(Phase 32 depends on 31; Phase 33 depends on 31, 32)
```

**Metrics:** 4+ waves for 8 phases. Critical path: 27→28→29→31. Max parallelism: 2. Speedup: ~2x vs sequential.

**What made this work:** Phase 34 (Bug Hunter) has no dependencies on YOLO infrastructure, so it runs in Wave 1 alongside Phase 27.

## Cost Estimation

### Per-Model Pricing

| Model | Input (per 1K tokens) | Output (per 1K tokens) |
|-------|----------------------|------------------------|
| claude-opus-4-6 | $0.015 | $0.075 |
| claude-sonnet-4-20250514 | $0.003 | $0.015 |
| claude-haiku-3-20250414 | $0.0008 | $0.004 |
| gpt-4o | $0.005 | $0.015 |
| gpt-4o-mini | $0.00015 | $0.0006 |
| gemini-2.0-flash | $0.0001 | $0.0004 |

Source: `PRICING` constant in `src/core/execution/YoloCostTracker.ts`

### Phase Cost Estimates

| Pipeline Type | Estimated Cost | Steps |
|--------------|---------------|-------|
| Standard Phase YOLO | ~$4.90 | 6 steps (discuss through execute) |
| Full Pipeline Phase YOLO | ~$6.50 | 8 steps (adds verify + transition) |

These estimates assume the default SUITABILITY-based model dispatch. Using `--model` to force a cheaper model reduces cost.

### Milestone Cost Formula

```
Milestone Cost = Sum of all phase costs
               = N_phases x avg_phase_cost

Wall Time = Sum of wave wall times (not sum of phase wall times)
          = Reduced by parallelism

Speedup = Sequential estimate / (Actual wall time - Checkpoint pauses)
```

**Example:** 8 phases at $6.50 each = $52 total API cost. With 4 waves and parallelism, wall time is ~4x faster than sequential. API cost is the same regardless of parallelism — parallelism reduces wall time, not token spend.

### Budget Configuration

| Setting | Value | Description |
|---------|-------|-------------|
| Default budget | $50 | Per milestone YOLO run |
| Warning threshold | 80% ($40) | Fires once when reached |
| Hard stop threshold | 100% ($50) | Pipeline halts, completed work preserved |

Budget is per-run, not cumulative. Each `sn milestone yolo` invocation starts a fresh budget tracker.

### Cost Optimization Tips

1. **Use --model for cheaper execution:** `sn milestone yolo --model claude-haiku-3-20250414` forces all steps to use the cheapest model. Good for simple, well-defined phases.

2. **Batch simple phases together:** Group small phases in early waves where cheaper models suffice.

3. **Use Phase YOLO for expensive phases:** Run complex phases individually with `sn phase yolo N` to control cost per phase.

4. **Monitor with dry-run first:** `sn milestone yolo --dry-run` shows the wave plan and estimated cost before committing.

5. **Check telemetry after runs:** StateManager stores historical cost data per run for trend analysis.

## Quick Reference

| Command | Purpose |
|---------|---------|
| `sn project new --yolo` | Initialize project from repo context |
| `sn milestone new --yolo` | Create milestone with auto-carry-forward |
| `sn milestone yolo` | Full milestone orchestration with wave parallelism |
| `sn milestone yolo --dry-run` | Preview wave plan without executing |
| `sn milestone yolo --auto-approve` | Skip human checkpoints (highest risk) |
| `sn phase yolo N` | Automate single phase (6 steps) |
| `sn phase yolo N --full-pipeline` | Automate single phase (8 steps, through transition) |
| `sn phase yolo N --from=execute` | Resume from a specific step |
| `sn phase yolo N --dry-run` | Preview pipeline without executing |
| `sn wave --dry-run` | Visualize wave groups and critical path |
| `sn roadmap migrate` | Convert prose dependencies to structured format |

## Related References

- **Command details & troubleshooting:** See `specnode/references/yolo-user-guide.md`
- **Architecture & component catalog:** See `specnode/references/yolo-architecture.md`
