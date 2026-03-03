---
name: sn:milestone-yolo
cli: sn milestone yolo
version: 1.0.0
description: Execute all unshipped phases in dependency order with parallel waves and human checkpoints
scope: PROJECT
argument-hint: "[--dry-run] [--auto-approve] [--model <model>] [--from-wave=<N>] [--roadmap <path>]"
argument-instructions: |
  No positional arguments. Operates on the current milestone from STATE.md.
  --dry-run displays the wave plan and model dispatch without executing.
  --auto-approve skips human checkpoints between waves (fully autonomous).
  --model forces all phases to use a specific model (overrides SUITABILITY mapping).
  --from-wave=N resumes from wave N (skips earlier waves).
  --roadmap overrides ROADMAP.md path (default: .planning/ROADMAP.md).
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Task
  - AskUserQuestion
---

## <intent>
  Execute an entire milestone's phases autonomously in dependency order. The orchestrator
  reads ROADMAP.md, filters out shipped phases, computes parallel wave groups via WaveEngine,
  and launches Phase YOLO agents per wave. Between waves, a human checkpoint allows review
  and abort. Each Phase YOLO runs the full pipeline (discuss through transition) in an
  isolated Task agent with its own context window. The orchestrator carries only ~3K tokens
  between waves.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: FASTEST
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: [
    "@.specnode/project/constraints.json"
  ]
</inheritance>

## <execution_context>
  WORKFLOWS: [
    "@specnode/workflows/yolo-milestone.md"
  ]
  TEMPLATES: []
  REFERENCES: []
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--dry-run", description: "Display wave plan without executing" },
    { flag: "--auto-approve", description: "Skip human checkpoints between waves" },
    { flag: "--model", description: "Override model for all phases" },
    { flag: "--from-wave", description: "Resume from specific wave number" },
    { flag: "--roadmap", description: "Override ROADMAP.md path" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Validation

  1. Verify project exists:
     test -f .planning/STATE.md && echo "exists" || echo "missing"
     If missing: "No SpecNode project found. Run /sn:project-new first." — exit.

  2. Parse flags from $ARGUMENTS: --dry-run, --auto-approve, --model, --from-wave, --roadmap.

  3. Resolve ROADMAP.md path (default: .planning/ROADMAP.md).
     If file missing: "ROADMAP.md not found at {path}." — exit.

  4. Compute milestone wave plan:
     - Read ROADMAP.md via RoadmapParser
     - Filter out phases with completed === true (SHIPPED)
     - Remove dependency edges pointing to shipped phases
     - Build DependencyGraph from unshipped phases
     - Compute waves via WaveEngine.computeWaves()

  5. If no unshipped phases: "All phases are shipped! Nothing to execute." — exit.

  6. Display wave plan (reuse formatWaveResult from wave.ts).

  7. Compute model dispatch table:
     - Read SUITABILITY from each phase pipeline command spec
     - Map max SUITABILITY across pipeline steps to a Claude model
     - If --model flag set, override all assignments
     - Display model dispatch per phase

  8. If --dry-run: display summary and exit.

  ### Workflow Delegation

  9. DELEGATE: @specnode/workflows/yolo-milestone.md
     Pass: wave plan, model assignments, --auto-approve flag, --from-wave value.
     Returns: MILESTONE_COMPLETE | MILESTONE_FAILED | MILESTONE_ABORTED

  ### Frozen Steps — Post-Workflow

  10. If MILESTONE_COMPLETE:
      Display: "Milestone YOLO complete. All {N} phases shipped."
      Show: wave summary, total duration, phases shipped.

  11. If MILESTONE_FAILED(wave, phase, reason):
      Display: failure details, completed work, resume instructions.
      "Resume: sn milestone yolo [--from-wave={N}]"

  12. If MILESTONE_ABORTED:
      Display: abort summary, completed work.
      "Resume: sn milestone yolo"
</logic>

## <contract_out>
  PRODUCED_STATE: "All milestone phases SHIPPED via automated orchestration"
  ARTIFACTS: [
    "Updated ROADMAP.md with all phases SHIPPED",
    "Updated STATE.md"
  ]
  NEXT_PHASE_EXPECTATION: "sn milestone audit or sn milestone complete"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.80
  VALIDATION: [
    "All unshipped phases reach SHIPPED status (or orchestrator halted on failure)",
    "Each Phase YOLO ran in an isolated Task agent",
    "Human checkpoints occurred between waves (unless --auto-approve)",
    "Orchestrator context stayed under ~5K tokens between waves",
    "Model dispatch logged per phase"
  ]
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER with --from-wave resume"
</gate>

## <budget>
  ESTIMATED_COST: "$0.50"
  COST_MODEL: "FASTEST"
</budget>
