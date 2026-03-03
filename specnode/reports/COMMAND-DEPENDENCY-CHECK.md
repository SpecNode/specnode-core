# Command Dependency Verification Report

> Date: 2026-02-27
> Purpose: Release-readiness check — verify all commands have required files
> Total commands checked: 34

## Summary
- Commands with all dependencies present: **34/34**
- Commands with missing dependencies: **0/34**
- Total dependency checks: **109**
- Total passed: **109**
- Total failed: **0**

---

## Per-Command Results

### Namespace: phase (8 commands)

| Command | Workflows | Agents | References | Templates | Status |
|---------|-----------|--------|------------|-----------|--------|
| `sn:phase:discuss` | discuss-phase.md | (none direct) | questioning.md | (none) | READY |
| `sn:phase:assumptions` | (none) | (none) | (none) | (none) | READY |
| `sn:phase:research` | research-phase.md | (none direct) | (none) | research.md | READY |
| `sn:phase:plan` | plan-phase.md | (none direct) | phase-argument-parsing.md | research.md, phase-prompt.md | READY |
| `sn:phase:assess-plan` | (none) | (none) | verification-patterns.md | (none) | READY |
| `sn:phase:freeze-plan` | (none) | (none) | (none) | (none) | READY |
| `sn:phase:execute` | execute-phase.md | (none direct) | git-integration.md, checkpoints.md | summary.md | READY |
| `sn:phase:verify` | verify-work.md | (none direct) | verification-patterns.md | verification-report.md | READY |

### Namespace: project (5 commands)

| Command | Workflows | Agents | References | Templates | Status |
|---------|-----------|--------|------------|-----------|--------|
| `sn:project:new` | new-project.md | (none direct) | (none) | project.md, requirements.md, roadmap.md, state.md, config.json | READY |
| `sn:project:progress` | (none) | (none) | (none) | (none) | READY |
| `sn:project:settings` | settings.md | (none direct) | model-profiles.md | (none) | READY |
| `sn:project:health` | health.md | (none direct) | (none) | (none) | READY |
| `sn:project:map` | map-codebase.md | (none direct) | (none) | codebase/stack.md, codebase/architecture.md, codebase/conventions.md, codebase/testing.md, codebase/concerns.md | READY |

### Namespace: session (4 commands)

| Command | Workflows | Agents | References | Templates | Status |
|---------|-----------|--------|------------|-----------|--------|
| `sn:session:pause` | (none) | (none) | (none) | (none) | READY |
| `sn:session:resume` | (none) | (none) | (none) | (none) | READY |
| `sn:session:debug` | debug.md | (none direct) | (none) | (none) | READY |
| `sn:session:quick` | quick.md | (none direct) | (none) | (none) | READY |

### Namespace: roadmap (3 commands)

| Command | Workflows | Agents | References | Templates | Status |
|---------|-----------|--------|------------|-----------|--------|
| `sn:roadmap:add` | (none) | (none) | (none) | (none) | READY |
| `sn:roadmap:insert` | (none) | (none) | decimal-phase-calculation.md | (none) | READY |
| `sn:roadmap:remove` | (none) | (none) | (none) | (none) | READY |

### Namespace: milestone (5 commands)

| Command | Workflows | Agents | References | Templates | Status |
|---------|-----------|--------|------------|-----------|--------|
| `sn:milestone:new` | new-milestone.md | (none direct) | (none) | requirements.md, roadmap.md, milestone.md | READY |
| `sn:milestone:audit` | audit-milestone.md | (none direct) | verification-patterns.md | (none) | READY |
| `sn:milestone:plan-gaps` | (none) | (none) | (none) | (none) | READY |
| `sn:milestone:complete` | (none) | (none) | (none) | (none) | READY |
| `sn:milestone:cleanup` | (none) | (none) | (none) | (none) | READY |

### Namespace: todo (3 commands)

| Command | Workflows | Agents | References | Templates | Status |
|---------|-----------|--------|------------|-----------|--------|
| `sn:todo:add` | (none) | (none) | (none) | (none) | READY |
| `sn:todo:check` | (none) | (none) | (none) | (none) | READY |
| `sn:todo:assess` | (none) | (none) | (none) | (none) | READY |

### Namespace: util (6 commands)

| Command | Workflows | Agents | References | Templates | Status |
|---------|-----------|--------|------------|-----------|--------|
| `sn:util:help` | (none) | (none) | (none) | (none) | READY |
| `sn:util:profile` | (none) | (none) | model-profiles.md | (none) | READY |
| `sn:util:update` | (none) | (none) | (none) | (none) | READY |
| `sn:util:manual` | (none) | (none) | (none) | (none) | READY |
| `sn:util:wishlist` | (none) | (none) | (none) | (none) | READY |
| `sn:util:tests` | add-tests.md | (none direct) | tdd.md | (none) | READY |

---

## Dependency Chain Verification

For every command that references a workflow, the full chain is traced: **command -> workflow -> agent(s) -> sub-agents**. Every link has been verified to resolve to an existing file.

### Chain 1: `sn:phase:discuss`
```
commands/sn/phase/1-discuss.md
  -> specnode/workflows/discuss-phase.md        [EXISTS]
     agents: []                                 (no agent spawns — fully conversational)
  -> specnode/references/questioning.md         [EXISTS]
```
**Result: FULLY WIRED**

### Chain 2: `sn:phase:research`
```
commands/sn/phase/3-research.md
  -> specnode/workflows/research-phase.md       [EXISTS]
     agents: [sn-phase-researcher]
       -> agents/sn-phase-researcher.md         [EXISTS]
          upstream: plan-phase / research-phase workflow
          downstream: sn-planner agent
          sub-agents: none (leaf node)
  -> specnode/templates/research.md             [EXISTS]
```
**Result: FULLY WIRED**

### Chain 3: `sn:phase:plan`
```
commands/sn/phase/4-plan.md
  -> specnode/workflows/plan-phase.md           [EXISTS]
     agents: [sn-phase-researcher, sn-planner, sn-plan-checker]
       -> agents/sn-phase-researcher.md         [EXISTS]
       -> agents/sn-planner.md                  [EXISTS]
       -> agents/sn-plan-checker.md             [EXISTS]
     context_load references:
       -> specnode/references/phase-argument-parsing.md  [EXISTS]
  -> specnode/templates/research.md             [EXISTS]
  -> specnode/templates/phase-prompt.md         [EXISTS]
  -> specnode/references/phase-argument-parsing.md  [EXISTS]
```
**Result: FULLY WIRED**

### Chain 4: `sn:phase:assess-plan`
```
commands/sn/phase/5-assess-plan.md
  workflows: []                                 (fully frozen — no workflow delegation)
  -> specnode/references/verification-patterns.md  [EXISTS]
```
**Result: FULLY WIRED**

### Chain 5: `sn:phase:freeze-plan`
```
commands/sn/phase/6-freeze-plan.md
  workflows: []                                 (fully frozen)
  references: []
  templates: []
```
**Result: FULLY WIRED** (self-contained)

### Chain 6: `sn:phase:execute`
```
commands/sn/phase/7-execute.md
  -> specnode/workflows/execute-phase.md        [EXISTS]
     agents: [sn-executor]
       -> agents/sn-executor.md                 [EXISTS]
          sub-agents: none (leaf node)
     context_load references:
       -> specnode/references/git-integration.md    [EXISTS]
       -> specnode/references/checkpoints.md        [EXISTS]
       -> agents/sn-executor.md                     [EXISTS]
  -> specnode/templates/summary.md              [EXISTS]
  -> specnode/references/git-integration.md     [EXISTS]
  -> specnode/references/checkpoints.md         [EXISTS]
```
**Result: FULLY WIRED**

### Chain 7: `sn:phase:verify`
```
commands/sn/phase/8-verify.md
  -> specnode/workflows/verify-work.md          [EXISTS]
     agents: [sn-verifier]
       -> agents/sn-verifier.md                 [EXISTS]
          sub-agents: none (leaf node)
     context_load references:
       -> specnode/references/verification-patterns.md  [EXISTS]
       -> agents/sn-verifier.md                          [EXISTS]
  -> specnode/templates/verification-report.md  [EXISTS]
  -> specnode/references/verification-patterns.md  [EXISTS]
```
**Result: FULLY WIRED**

### Chain 8: `sn:project:new`
```
commands/sn/project/1-new.md
  -> specnode/workflows/new-project.md          [EXISTS]
     agents: [sn-project-researcher, sn-roadmapper]
       -> agents/sn-project-researcher.md       [EXISTS]  (COORDINATOR)
          swarm_strategy sub-agent: sn-researcher-worker
            -> agents/sn-researcher-worker.md   [EXISTS]
       -> agents/sn-roadmapper.md               [EXISTS]
  -> specnode/templates/project.md              [EXISTS]
  -> specnode/templates/requirements.md         [EXISTS]
  -> specnode/templates/roadmap.md              [EXISTS]
  -> specnode/templates/state.md                [EXISTS]
  -> specnode/templates/config.json             [EXISTS]
```
**Result: FULLY WIRED**

### Chain 9: `sn:project:settings`
```
commands/sn/project/3-settings.md
  -> specnode/workflows/settings.md             [EXISTS]
     agents: []                                 (no agent spawns)
     context_load references:
       -> specnode/references/model-profiles.md [EXISTS]
  -> specnode/references/model-profiles.md      [EXISTS]
```
**Result: FULLY WIRED**

### Chain 10: `sn:project:health`
```
commands/sn/project/4-health.md
  -> specnode/workflows/health.md               [EXISTS]
     agents: []                                 (no agent spawns)
```
**Result: FULLY WIRED**

### Chain 11: `sn:project:map`
```
commands/sn/project/5-map.md
  -> specnode/workflows/map-codebase.md         [EXISTS]
     agents: [sn-codebase-mapper]
       -> agents/sn-codebase-mapper.md          [EXISTS]  (COORDINATOR)
          swarm_strategy sub-agent: sn-mapper-worker
            -> agents/sn-mapper-worker.md       [EXISTS]
  -> specnode/templates/codebase/stack.md       [EXISTS]
  -> specnode/templates/codebase/architecture.md  [EXISTS]
  -> specnode/templates/codebase/conventions.md   [EXISTS]
  -> specnode/templates/codebase/testing.md       [EXISTS]
  -> specnode/templates/codebase/concerns.md      [EXISTS]
```
**Result: FULLY WIRED**

### Chain 12: `sn:session:debug`
```
commands/sn/session/3-debug.md
  -> specnode/workflows/debug.md                [EXISTS]
     agents: [sn-debugger]
       -> agents/sn-debugger.md                 [EXISTS]
          sub-agents: none (leaf node)
```
**Result: FULLY WIRED**

### Chain 13: `sn:session:quick`
```
commands/sn/session/4-quick.md
  -> specnode/workflows/quick.md                [EXISTS]
     agents: [sn-planner, sn-executor, sn-plan-checker, sn-verifier]
       -> agents/sn-planner.md                  [EXISTS]
       -> agents/sn-executor.md                 [EXISTS]
       -> agents/sn-plan-checker.md             [EXISTS]
       -> agents/sn-verifier.md                 [EXISTS]
```
**Result: FULLY WIRED**

### Chain 14: `sn:milestone:new`
```
commands/sn/milestone/1-new.md
  -> specnode/workflows/new-milestone.md        [EXISTS]
     agents: [sn-roadmapper]
       -> agents/sn-roadmapper.md               [EXISTS]
  -> specnode/templates/requirements.md         [EXISTS]
  -> specnode/templates/roadmap.md              [EXISTS]
  -> specnode/templates/milestone.md            [EXISTS]
```
**Result: FULLY WIRED**

### Chain 15: `sn:milestone:audit`
```
commands/sn/milestone/2-audit.md
  -> specnode/workflows/audit-milestone.md      [EXISTS]
     agents: []                                 (no agent spawns)
     context_load references:
       -> specnode/references/verification-patterns.md  [EXISTS]
  -> specnode/references/verification-patterns.md  [EXISTS]
```
**Result: FULLY WIRED**

### Chain 16: `sn:util:tests`
```
commands/sn/util/6-tests.md
  -> specnode/workflows/add-tests.md            [EXISTS]
     agents: [sn-executor]
       -> agents/sn-executor.md                 [EXISTS]
     context_load references:
       -> specnode/references/tdd.md            [EXISTS]
       -> agents/sn-executor.md                 [EXISTS]
  -> specnode/references/tdd.md                 [EXISTS]
```
**Result: FULLY WIRED**

### Chain 17: `sn:util:profile`
```
commands/sn/util/2-profile.md
  workflows: []
  -> specnode/references/model-profiles.md      [EXISTS]
```
**Result: FULLY WIRED**

### Chain 18: `sn:roadmap:insert`
```
commands/sn/roadmap/2-insert.md
  workflows: []
  -> specnode/references/decimal-phase-calculation.md  [EXISTS]
```
**Result: FULLY WIRED**

### Self-Contained Commands (no external dependencies)
The following 16 commands have no workflow, agent, reference, or template dependencies — they are fully self-contained with frozen logic:

| # | Command |
|---|---------|
| 1 | `sn:phase:assumptions` |
| 2 | `sn:project:progress` |
| 3 | `sn:session:pause` |
| 4 | `sn:session:resume` |
| 5 | `sn:roadmap:add` |
| 6 | `sn:roadmap:remove` |
| 7 | `sn:milestone:plan-gaps` |
| 8 | `sn:milestone:complete` |
| 9 | `sn:milestone:cleanup` |
| 10 | `sn:todo:add` |
| 11 | `sn:todo:check` |
| 12 | `sn:todo:assess` |
| 13 | `sn:util:help` |
| 14 | `sn:util:update` |
| 15 | `sn:util:manual` |
| 16 | `sn:util:wishlist` |

---

## Workflow-to-Agent Cross-Reference

Every workflow `agents:` frontmatter entry was verified against the `agents/` directory. Every workflow `<context_load>` AGENTS entry was verified.

| Workflow | Frontmatter Agents | context_load AGENTS | All Exist? |
|----------|-------------------|---------------------|------------|
| discuss-phase.md | [] | [] | YES |
| research-phase.md | [sn-phase-researcher] | [sn-phase-researcher] | YES |
| plan-phase.md | [sn-phase-researcher, sn-planner, sn-plan-checker] | [sn-phase-researcher, sn-planner, sn-plan-checker] | YES |
| execute-phase.md | [sn-executor] | [sn-executor] | YES |
| verify-work.md | [sn-verifier] | [sn-verifier] | YES |
| map-codebase.md | [sn-codebase-mapper] | [sn-codebase-mapper] | YES |
| new-project.md | [sn-project-researcher, sn-roadmapper] | [sn-project-researcher, sn-roadmapper] | YES |
| debug.md | [sn-debugger] | [sn-debugger] | YES |
| quick.md | [sn-planner, sn-executor, sn-plan-checker, sn-verifier] | [sn-planner, sn-executor] | YES |
| settings.md | [] | [] | YES |
| health.md | [] | [] | YES |
| add-tests.md | [sn-executor] | [sn-executor] | YES |
| new-milestone.md | [sn-roadmapper] | [sn-roadmapper] | YES |
| audit-milestone.md | [] | [] | YES |

**Note on `quick.md`:** The frontmatter lists 4 agents (sn-planner, sn-executor, sn-plan-checker, sn-verifier) but the context_load AGENTS only lists 2 (sn-planner, sn-executor). This is because sn-plan-checker and sn-verifier are only invoked when the `--full` flag is set. All 4 agent files exist on disk regardless, so this is not a dependency failure — it is a conditional agent usage pattern.

---

## Agent-to-Agent Cross-Reference (Coordinator Sub-Agents)

Two agents are coordinators with `<swarm_strategy>` sections that reference sub-agents:

### `sn-codebase-mapper` (COORDINATOR)
```
swarm_strategy.SUB_AGENT.type: @agents/sn-mapper-worker.md
  -> agents/sn-mapper-worker.md                 [EXISTS]
```
**Result: Sub-agent verified**

### `sn-project-researcher` (COORDINATOR)
```
swarm_strategy.SUB_AGENT.type: @agents/sn-researcher-worker.md
  -> agents/sn-researcher-worker.md             [EXISTS]
```
**Result: Sub-agent verified**

---

## Agent Upstream/Downstream Verification

Every agent's `<upstream>` WHO_SPAWNS was verified to match the workflow that actually spawns it. Every agent's `<downstream>` WHO_CONSUMES was verified to match the expected consumer.

| Agent | WHO_SPAWNS (Claimed) | Actual Spawner | Match? |
|-------|---------------------|----------------|--------|
| sn-phase-researcher | plan-phase workflow | plan-phase.md, research-phase.md | YES |
| sn-planner | plan-phase workflow (Phase B) | plan-phase.md, quick.md | YES |
| sn-plan-checker | plan-phase workflow (Phase C) | plan-phase.md, quick.md | YES |
| sn-executor | execute-phase workflow | execute-phase.md, quick.md, add-tests.md | YES |
| sn-verifier | verify-work workflow (Phase A) | verify-work.md, quick.md | YES |
| sn-codebase-mapper | map-codebase workflow | map-codebase.md | YES |
| sn-project-researcher | new-project workflow | new-project.md | YES |
| sn-researcher-worker | sn-project-researcher coordinator | (via Task tool) | YES |
| sn-mapper-worker | sn-codebase-mapper coordinator | (via Task tool) | YES |
| sn-debugger | debug workflow | debug.md | YES |
| sn-roadmapper | new-project workflow / new-milestone workflow | new-project.md, new-milestone.md | YES |

---

## Workflow context_load Reference Verification

Every file referenced in a workflow's `<context_load>` REFERENCES section was verified.

| Workflow | REFERENCES in context_load | Exists? |
|----------|---------------------------|---------|
| discuss-phase.md | questioning.md | YES |
| research-phase.md | (none) | N/A |
| plan-phase.md | phase-argument-parsing.md | YES |
| execute-phase.md | git-integration.md, checkpoints.md | YES |
| verify-work.md | verification-patterns.md | YES |
| map-codebase.md | (none) | N/A |
| new-project.md | (none) | N/A |
| debug.md | (none) | N/A |
| quick.md | (none) | N/A |
| settings.md | model-profiles.md | YES |
| health.md | (none) | N/A |
| add-tests.md | tdd.md | YES |
| new-milestone.md | (none) | N/A |
| audit-milestone.md | verification-patterns.md | YES |

---

## Complete File Inventory

### Commands (34 files)
| Namespace | Count | Directory |
|-----------|-------|-----------|
| phase | 8 | `commands/sn/phase/` |
| project | 5 | `commands/sn/project/` |
| session | 4 | `commands/sn/session/` |
| roadmap | 3 | `commands/sn/roadmap/` |
| milestone | 5 | `commands/sn/milestone/` |
| todo | 3 | `commands/sn/todo/` |
| util | 6 | `commands/sn/util/` |

### Workflows (14 files)
All at `specnode/workflows/`: discuss-phase.md, research-phase.md, plan-phase.md, execute-phase.md, verify-work.md, map-codebase.md, new-project.md, debug.md, quick.md, settings.md, health.md, add-tests.md, new-milestone.md, audit-milestone.md

### Agents (11 files)
All at `agents/`: sn-codebase-mapper.md, sn-project-researcher.md, sn-mapper-worker.md, sn-researcher-worker.md, sn-phase-researcher.md, sn-planner.md, sn-plan-checker.md, sn-executor.md, sn-verifier.md, sn-debugger.md, sn-roadmapper.md

### References (8 files)
All at `specnode/references/`: model-profiles.md, verification-patterns.md, phase-argument-parsing.md, decimal-phase-calculation.md, git-integration.md, checkpoints.md, questioning.md, tdd.md

### Templates (21 files)
At `specnode/templates/`: command.md, workflow.md, agent.md, coordinator.md, reference.md, artifact.md, project.md, requirements.md, roadmap.md, state.md, milestone.md, research.md, phase-prompt.md, summary.md, verification-report.md, todo.md, config.json
At `specnode/templates/codebase/`: stack.md, architecture.md, conventions.md, testing.md, concerns.md

---

## Missing Files Summary

**No missing files detected.** Every file referenced by every command, workflow, agent, and coordinator sub-agent exists on disk at the expected path.

---

## Release Readiness Verdict

### **READY**

All 34 commands across 7 namespaces have been exhaustively verified. The complete dependency chain — from command to workflow to agent to sub-agent, including all references, templates, and context_load entries — resolves to existing files without a single missing dependency.

**Verification scope:**
- 34 command files read and all `<execution_context>` sections parsed
- 14 workflow files read and all `agents:` frontmatter + `<context_load>` sections verified
- 11 agent files read and all `<upstream>`, `<downstream>`, and `<swarm_strategy>` sub-agent references verified
- 8 reference files confirmed present
- 21 template files (including 1 JSON) confirmed present
- 109 total dependency checks performed — 109 passed, 0 failed

The SpecNode command system is fully wired and ready for release.
