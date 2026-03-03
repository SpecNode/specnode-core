# Pre-Flight Linkage Check

> Date: 2026-02-27
> Status: **PASS** (with 2 warnings)

---

## 1. Agent Linkage

**11 agents found** in `agents/`

| Agent File | Upstream Refs | Downstream Refs | Status |
|---|---|---|---|
| `sn-codebase-mapper.md` | `map-codebase` workflow | `map-codebase` workflow; spawns `sn-mapper-worker` | **PASS** |
| `sn-project-researcher.md` | `new-project` workflow | `new-project` workflow → `sn-roadmapper`; spawns `sn-researcher-worker` | **PASS** |
| `sn-mapper-worker.md` | `sn-codebase-mapper` coordinator | `sn-codebase-mapper` coordinator (synthesis step) | **PASS** |
| `sn-researcher-worker.md` | `sn-project-researcher` coordinator | `sn-project-researcher` coordinator (synthesis step) | **PASS** |
| `sn-phase-researcher.md` | `plan-phase` workflow (Phase A); `research-phase` workflow | `plan-phase` workflow → `sn-planner` | **PASS** |
| `sn-planner.md` | `plan-phase` workflow (Phase B); `quick` workflow | `plan-phase` workflow → `sn-plan-checker` | **PASS** |
| `sn-plan-checker.md` | `plan-phase` workflow (Phase C); `quick` workflow | `plan-phase` workflow → ASK_USER or revision | **PASS** |
| `sn-executor.md` | `execute-phase` workflow; `quick` workflow; `add-tests` workflow | `execute-phase` workflow (wave checkpoint) | **PASS** |
| `sn-verifier.md` | `verify-work` workflow; `quick` workflow | `verify-work` workflow → UAT + gap analysis | **PASS** |
| `sn-debugger.md` | `debug` workflow | `debug` workflow → user | **PASS** |
| `sn-roadmapper.md` | `new-project` workflow; `new-milestone` workflow | `new-project` workflow → command (commit) | **PASS** |

### Upstream/Downstream Verification Detail

Every agent's `<upstream>.WHO_SPAWNS` and `<downstream>.WHO_CONSUMES` were checked:

- **sn-codebase-mapper**: Upstream says "map-codebase workflow (via SPAWN step)". The `map-codebase.md` workflow (`agents: [sn-codebase-mapper]`) confirms this. Sub-agent ref `@agents/sn-mapper-worker.md` exists at `agents/sn-mapper-worker.md`. **PASS**
- **sn-project-researcher**: Upstream says "new-project workflow (via SPAWN step)". The `new-project.md` workflow (`agents: [sn-project-researcher, sn-roadmapper]`) confirms. Sub-agent ref `@agents/sn-researcher-worker.md` exists. **PASS**
- **sn-mapper-worker**: Upstream says "sn-codebase-mapper coordinator (via Task tool)". Agent `sn-codebase-mapper.md` references `@agents/sn-mapper-worker.md` in `<swarm_strategy>`. **PASS**
- **sn-researcher-worker**: Upstream says "sn-project-researcher coordinator (via Task tool)". Agent `sn-project-researcher.md` references `@agents/sn-researcher-worker.md` in `<swarm_strategy>`. **PASS**
- **sn-phase-researcher**: Upstream says "plan-phase workflow (via SPAWN step, Phase A)". The `plan-phase.md` workflow (`agents: [sn-phase-researcher, sn-planner, sn-plan-checker]`) confirms. Also used by `research-phase.md` workflow (`agents: [sn-phase-researcher]`). **PASS**
- **sn-planner**: Upstream says "plan-phase workflow (via SPAWN step, Phase B)". Confirmed in `plan-phase.md`. Also used by `quick.md` workflow (`agents: [sn-planner, sn-executor, sn-plan-checker, sn-verifier]`). **PASS**
- **sn-plan-checker**: Upstream says "plan-phase workflow (via SPAWN step, Phase C)". Confirmed in `plan-phase.md`. Also listed in `quick.md`. **PASS**
- **sn-executor**: Upstream says "execute-phase workflow (via SPAWN step)". Confirmed in `execute-phase.md` (`agents: [sn-executor]`). Also in `quick.md` and `add-tests.md` (`agents: [sn-executor]`). **PASS**
- **sn-verifier**: Upstream says "verify-work workflow (via SPAWN step, Phase A)". Confirmed in `verify-work.md` (`agents: [sn-verifier]`). Also in `quick.md`. **PASS**
- **sn-debugger**: Upstream says "debug workflow (via SPAWN step)". Confirmed in `debug.md` (`agents: [sn-debugger]`). **PASS**
- **sn-roadmapper**: Upstream says "new-project workflow (after research synthesis) OR new-milestone workflow". Confirmed in `new-project.md` (`agents: [sn-project-researcher, sn-roadmapper]`) and `new-milestone.md` (`agents: [sn-roadmapper]`). **PASS**

**Agent Linkage Result: 11/11 PASS**

---

## 2. Workflow Linkage

**14 workflows found** in `specnode/workflows/`

| Workflow File | Agent Refs | Trigger Command | Status |
|---|---|---|---|
| `new-project.md` | `sn-project-researcher`, `sn-roadmapper` | `sn:project:new` | **PASS** |
| `plan-phase.md` | `sn-phase-researcher`, `sn-planner`, `sn-plan-checker` | `sn:phase:plan` | **PASS** |
| `execute-phase.md` | `sn-executor` | `sn:phase:execute` | **PASS** |
| `verify-work.md` | `sn-verifier` | `sn:phase:verify` | **PASS** |
| `map-codebase.md` | `sn-codebase-mapper` | `sn:project:map` | **PASS** |
| `research-phase.md` | `sn-phase-researcher` | `sn:phase:research` | **PASS** |
| `discuss-phase.md` | _(none — conversational)_ | `sn:phase:discuss` | **PASS** |
| `debug.md` | `sn-debugger` | `sn:session:debug` | **PASS** |
| `quick.md` | `sn-planner`, `sn-executor`, `sn-plan-checker`, `sn-verifier` | `sn:session:quick` | **PASS** |
| `settings.md` | _(none — conversational)_ | `sn:project:settings` | **PASS** |
| `health.md` | _(none — repair logic)_ | `sn:project:health` | **PASS** |
| `add-tests.md` | `sn-executor` | `sn:util:tests` | **PASS** |
| `new-milestone.md` | `sn-roadmapper` | `sn:milestone:new` | **PASS** |
| `audit-milestone.md` | _(none — frozen audit)_ | `sn:milestone:audit` | **PASS** |

### Agent Reference Verification Detail

For each workflow that lists agents in its frontmatter, I verified the referenced agent files exist:

- **new-project.md** lists `sn-project-researcher`, `sn-roadmapper` → both exist in `agents/`. **PASS**
- **plan-phase.md** lists `sn-phase-researcher`, `sn-planner`, `sn-plan-checker` → all exist. **PASS**
- **execute-phase.md** lists `sn-executor` → exists. **PASS**
- **verify-work.md** lists `sn-verifier` → exists. **PASS**
- **map-codebase.md** lists `sn-codebase-mapper` → exists. **PASS**
- **research-phase.md** lists `sn-phase-researcher` → exists. **PASS**
- **discuss-phase.md** lists no agents (agents: []) → conversational workflow, correct. **PASS**
- **debug.md** lists `sn-debugger` → exists. **PASS**
- **quick.md** lists `sn-planner`, `sn-executor`, `sn-plan-checker`, `sn-verifier` → all exist. **PASS**
- **settings.md** lists no agents → correct. **PASS**
- **health.md** lists no agents → correct. **PASS**
- **add-tests.md** lists `sn-executor` → exists. **PASS**
- **new-milestone.md** lists `sn-roadmapper` → exists. **PASS**
- **audit-milestone.md** lists no agents → correct (frozen audit logic). **PASS**

### Workflow → Command Linkage (triggered-by)

Each workflow's `triggered-by` field was checked against the commands:

| Workflow `triggered-by` | Command Exists? | Status |
|---|---|---|
| `sn:project:new` | `commands/sn/project/1-new.md` | **PASS** |
| `sn:phase:plan` | `commands/sn/phase/4-plan.md` | **PASS** |
| `sn:phase:execute` | `commands/sn/phase/7-execute.md` | **PASS** |
| `sn:phase:verify` | `commands/sn/phase/8-verify.md` | **PASS** |
| `sn:project:map` | `commands/sn/project/5-map.md` | **PASS** |
| `sn:phase:research` | `commands/sn/phase/3-research.md` | **PASS** |
| `sn:phase:discuss` | `commands/sn/phase/1-discuss.md` | **PASS** |
| `sn:session:debug` | `commands/sn/session/3-debug.md` | **PASS** |
| `sn:session:quick` | `commands/sn/session/4-quick.md` | **PASS** |
| `sn:project:settings` | `commands/sn/project/3-settings.md` | **PASS** |
| `sn:project:health` | `commands/sn/project/4-health.md` | **PASS** |
| `sn:util:tests` | `commands/sn/util/6-tests.md` | **PASS** |
| `sn:milestone:new` | `commands/sn/milestone/1-new.md` | **PASS** |
| `sn:milestone:audit` | `commands/sn/milestone/2-audit.md` | **PASS** |

**Workflow Linkage Result: 14/14 PASS**

---

## 3. Reference Linkage

**8 references found** in `specnode/references/`

| Reference File | Declared Consumers | Consumers Verified? | Status |
|---|---|---|---|
| `model-profiles.md` | `commands/sn/util/2-profile.md`, `commands/sn/project/3-settings.md` | Both exist and reference this ref | **PASS** |
| `verification-patterns.md` | `commands/sn/phase/8-verify.md`, `commands/sn/phase/5-assess-plan.md`, `commands/sn/milestone/2-audit.md` | All 3 exist and reference this ref | **PASS** |
| `phase-argument-parsing.md` | `commands/sn/phase/4-plan.md` | Exists and references this ref | **PASS** |
| `decimal-phase-calculation.md` | `commands/sn/roadmap/2-insert.md` | Exists and references this ref | **PASS** |
| `git-integration.md` | `commands/sn/phase/7-execute.md` | Exists and references this ref | **PASS** |
| `checkpoints.md` | `commands/sn/phase/7-execute.md` | Exists and references this ref | **PASS** |
| `questioning.md` | `commands/sn/phase/1-discuss.md` | Exists and references this ref | **PASS** |
| `tdd.md` | `commands/sn/util/6-tests.md` | Exists and references this ref | **PASS** |

### Bidirectional Verification Detail

For each reference, I verified:
1. The `<consumers>.LOADED_BY[].file` path points to a real file
2. That file's `<execution_context>.REFERENCES` lists this reference back

- **model-profiles.md**:
  - Consumer `commands/sn/util/2-profile.md` → file's `REFERENCES: [@specnode/references/model-profiles.md]` **MATCH**
  - Consumer `commands/sn/project/3-settings.md` → file's `REFERENCES: [@specnode/references/model-profiles.md]` **MATCH**

- **verification-patterns.md**:
  - Consumer `commands/sn/phase/8-verify.md` → file's `REFERENCES: [@specnode/references/verification-patterns.md]` **MATCH**
  - Consumer `commands/sn/phase/5-assess-plan.md` → file's `REFERENCES: [@specnode/references/verification-patterns.md]` **MATCH**
  - Consumer `commands/sn/milestone/2-audit.md` → file's `REFERENCES: [@specnode/references/verification-patterns.md]` **MATCH**

- **phase-argument-parsing.md**:
  - Consumer `commands/sn/phase/4-plan.md` → file's `REFERENCES: [@specnode/references/phase-argument-parsing.md]` **MATCH**
  - NOTE: The reference has a comment noting all phase commands follow these parsing rules, but only `sn:phase:plan` explicitly loads it. Other commands inherit parsing from their workflow orchestrators. This is documented and intentional.

- **decimal-phase-calculation.md**:
  - Consumer `commands/sn/roadmap/2-insert.md` → file's `REFERENCES: [@specnode/references/decimal-phase-calculation.md]` **MATCH**

- **git-integration.md**:
  - Consumer `commands/sn/phase/7-execute.md` → file's `REFERENCES: [@specnode/references/git-integration.md, @specnode/references/checkpoints.md]` **MATCH**
  - NOTE: The reference has a comment noting all committing commands follow GIT-5 prefixes by convention, but only `sn:phase:execute` explicitly loads it. Documented and intentional.

- **checkpoints.md**:
  - Consumer `commands/sn/phase/7-execute.md` → file's `REFERENCES: [..., @specnode/references/checkpoints.md]` **MATCH**

- **questioning.md**:
  - Consumer `commands/sn/phase/1-discuss.md` → file's `REFERENCES: [@specnode/references/questioning.md]` **MATCH**

- **tdd.md**:
  - Consumer `commands/sn/util/6-tests.md` → file's `REFERENCES: [@specnode/references/tdd.md]` **MATCH**

**Reference Linkage Result: 8/8 PASS (all bidirectional links verified)**

---

## 4. Command Linkage

**34 commands found** in `commands/sn/` (across 7 namespaces)

### 4a. Phase Commands (8)

| Command | Workflows | References | Agents (via workflow) | Status |
|---|---|---|---|---|
| `sn:phase:discuss` | `discuss-phase.md` | `questioning.md` | _(none — conversational)_ | **PASS** |
| `sn:phase:assumptions` | _(none)_ | _(none)_ | _(none — conversational)_ | **PASS** |
| `sn:phase:research` | `research-phase.md` | _(none)_ | `sn-phase-researcher` | **PASS** |
| `sn:phase:plan` | `plan-phase.md` | `phase-argument-parsing.md` | `sn-phase-researcher`, `sn-planner`, `sn-plan-checker` | **PASS** |
| `sn:phase:assess-plan` | _(none — frozen logic)_ | `verification-patterns.md` | _(none — direct audit)_ | **PASS** |
| `sn:phase:freeze-plan` | _(none — frozen logic)_ | _(none)_ | _(none — direct freeze)_ | **PASS** |
| `sn:phase:execute` | `execute-phase.md` | `git-integration.md`, `checkpoints.md` | `sn-executor` | **PASS** |
| `sn:phase:verify` | `verify-work.md` | `verification-patterns.md` | `sn-verifier` | **PASS** |

### 4b. Project Commands (5)

| Command | Workflows | References | Status |
|---|---|---|---|
| `sn:project:new` | `new-project.md` | _(none)_ | **PASS** |
| `sn:project:progress` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:project:settings` | `settings.md` | `model-profiles.md` | **PASS** |
| `sn:project:health` | `health.md` | _(none)_ | **PASS** |
| `sn:project:map` | `map-codebase.md` | _(none)_ | **PASS** |

### 4c. Session Commands (4)

| Command | Workflows | References | Status |
|---|---|---|---|
| `sn:session:pause` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:session:resume` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:session:debug` | `debug.md` | _(none)_ | **PASS** |
| `sn:session:quick` | `quick.md` | _(none)_ | **PASS** |

### 4d. Roadmap Commands (3)

| Command | Workflows | References | Status |
|---|---|---|---|
| `sn:roadmap:add` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:roadmap:insert` | _(none — frozen)_ | `decimal-phase-calculation.md` | **PASS** |
| `sn:roadmap:remove` | _(none — frozen)_ | _(none)_ | **PASS** |

### 4e. Milestone Commands (5)

| Command | Workflows | References | Status |
|---|---|---|---|
| `sn:milestone:new` | `new-milestone.md` | _(none)_ | **PASS** |
| `sn:milestone:audit` | `audit-milestone.md` | `verification-patterns.md` | **PASS** |
| `sn:milestone:plan-gaps` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:milestone:complete` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:milestone:cleanup` | _(none — frozen)_ | _(none)_ | **PASS** |

### 4f. Todo Commands (3)

| Command | Workflows | References | Status |
|---|---|---|---|
| `sn:todo:add` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:todo:check` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:todo:assess` | _(none — frozen)_ | _(none)_ | **PASS** |

### 4g. Utility Commands (6)

| Command | Workflows | References | Status |
|---|---|---|---|
| `sn:util:help` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:util:profile` | _(none — frozen)_ | `model-profiles.md` | **PASS** |
| `sn:util:update` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:util:manual` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:util:wishlist` | _(none — frozen)_ | _(none)_ | **PASS** |
| `sn:util:tests` | `add-tests.md` | `tdd.md` | **PASS** |

### Execution Context Verification

For every command with a non-empty `<execution_context>`, I verified all referenced files exist:

| Command | WORKFLOWS refs | TEMPLATES refs | REFERENCES refs | All Exist? |
|---|---|---|---|---|
| `sn:phase:discuss` | `discuss-phase.md` | _(none)_ | `questioning.md` | **YES** |
| `sn:phase:research` | `research-phase.md` | `research.md` | _(none)_ | **YES** |
| `sn:phase:plan` | `plan-phase.md` | `research.md`, `phase-prompt.md` | `phase-argument-parsing.md` | **YES** |
| `sn:phase:assess-plan` | _(none)_ | _(none)_ | `verification-patterns.md` | **YES** |
| `sn:phase:execute` | `execute-phase.md` | `summary.md` | `git-integration.md`, `checkpoints.md` | **YES** |
| `sn:phase:verify` | `verify-work.md` | `verification-report.md` | `verification-patterns.md` | **YES** |
| `sn:project:new` | `new-project.md` | `project.md`, `requirements.md`, `roadmap.md`, `state.md`, `config.json` | _(none)_ | **YES** |
| `sn:project:settings` | `settings.md` | _(none)_ | `model-profiles.md` | **YES** |
| `sn:project:health` | `health.md` | _(none)_ | _(none)_ | **YES** |
| `sn:project:map` | `map-codebase.md` | `codebase/stack.md`, `codebase/architecture.md`, `codebase/conventions.md`, `codebase/testing.md`, `codebase/concerns.md` | _(none)_ | **YES** |
| `sn:session:debug` | `debug.md` | _(none)_ | _(none)_ | **YES** |
| `sn:session:quick` | `quick.md` | _(none)_ | _(none)_ | **YES** |
| `sn:roadmap:insert` | _(none)_ | _(none)_ | `decimal-phase-calculation.md` | **YES** |
| `sn:milestone:new` | `new-milestone.md` | `requirements.md`, `roadmap.md`, `milestone.md` | _(none)_ | **YES** |
| `sn:milestone:audit` | `audit-milestone.md` | _(none)_ | `verification-patterns.md` | **YES** |
| `sn:util:profile` | _(none)_ | _(none)_ | `model-profiles.md` | **YES** |
| `sn:util:tests` | `add-tests.md` | _(none)_ | `tdd.md` | **YES** |

**Command Linkage Result: 34/34 PASS**

---

## 5. Template Count

**Expected: 16** (per build step 2 memory, including todo.md)

**Found in `specnode/templates/`:**

| # | Template File | Type |
|---|---|---|
| 1 | `command.md` | SN component template |
| 2 | `workflow.md` | SN component template |
| 3 | `agent.md` | SN component template |
| 4 | `coordinator.md` | SN component template |
| 5 | `reference.md` | SN component template |
| 6 | `artifact.md` | SN component template |
| 7 | `project.md` | Planning artifact template |
| 8 | `requirements.md` | Planning artifact template |
| 9 | `roadmap.md` | Planning artifact template |
| 10 | `state.md` | Planning artifact template |
| 11 | `config.json` | Config template |
| 12 | `milestone.md` | Planning artifact template |
| 13 | `research.md` | Phase artifact template |
| 14 | `phase-prompt.md` | Phase artifact template |
| 15 | `summary.md` | Phase artifact template |
| 16 | `verification-report.md` | Phase artifact template |
| 17 | `todo.md` | Todo template |
| 18-22 | `codebase/stack.md`, `codebase/architecture.md`, `codebase/conventions.md`, `codebase/testing.md`, `codebase/concerns.md` | Codebase templates |

**Found: 22 files** (17 top-level + 5 in `codebase/` subdirectory)

> **Note:** The build step 2 memory says "16 templates" but the final commit (`12a34e9`) added `todo.md` as a 17th standalone template, and 5 codebase templates exist in the `codebase/` subdirectory. The 16 count likely referred to the original 16 before todo.md was added. The codebase templates (5 files) are used by `sn:project:map` and are referenced in its `<execution_context>`.

**Status: PASS** (all expected templates exist; count discrepancy is explained by the later todo.md addition and codebase/ subdirectory templates)

---

## 6. Cross-Linkage Matrix

### Agents → Workflows (Who spawns whom)

| Agent | Spawned By Workflow(s) |
|---|---|
| `sn-codebase-mapper` | `map-codebase` |
| `sn-project-researcher` | `new-project` |
| `sn-mapper-worker` | _(spawned by `sn-codebase-mapper` agent, not directly by workflow)_ |
| `sn-researcher-worker` | _(spawned by `sn-project-researcher` agent, not directly by workflow)_ |
| `sn-phase-researcher` | `plan-phase`, `research-phase` |
| `sn-planner` | `plan-phase`, `quick` |
| `sn-plan-checker` | `plan-phase`, `quick` |
| `sn-executor` | `execute-phase`, `quick`, `add-tests` |
| `sn-verifier` | `verify-work`, `quick` |
| `sn-debugger` | `debug` |
| `sn-roadmapper` | `new-project`, `new-milestone` |

**All agents are spawned by at least one workflow or coordinator. No orphan agents.**

### Workflows → References (via context_load)

| Workflow | References Loaded |
|---|---|
| `plan-phase` | `phase-argument-parsing.md` |
| `execute-phase` | `git-integration.md`, `checkpoints.md` |
| `verify-work` | `verification-patterns.md` |
| `discuss-phase` | `questioning.md` |
| `settings` | `model-profiles.md` |
| `audit-milestone` | `verification-patterns.md` |
| `add-tests` | `tdd.md` |
| `new-project` | _(none)_ |
| `map-codebase` | _(none)_ |
| `research-phase` | _(none)_ |
| `debug` | _(none)_ |
| `quick` | _(none)_ |
| `health` | _(none)_ |
| `new-milestone` | _(none)_ |

**All referenced files exist. No broken reference links from workflows.**

### References → Their Consumers (reverse check)

| Reference | Declared Consumers | Actually Referenced By | Match? |
|---|---|---|---|
| `model-profiles` | `util/2-profile`, `project/3-settings` | `util/2-profile`, `project/3-settings`, workflow `settings` | **PASS** (workflow is additional undeclared consumer — WARN) |
| `verification-patterns` | `phase/8-verify`, `phase/5-assess-plan`, `milestone/2-audit` | `phase/8-verify`, `phase/5-assess-plan`, `milestone/2-audit`, workflow `verify-work`, workflow `audit-milestone` | **PASS** (workflows are additional undeclared consumers — WARN) |
| `phase-argument-parsing` | `phase/4-plan` | `phase/4-plan`, workflow `plan-phase` | **PASS** |
| `decimal-phase-calculation` | `roadmap/2-insert` | `roadmap/2-insert` | **PASS** |
| `git-integration` | `phase/7-execute` | `phase/7-execute`, workflow `execute-phase` | **PASS** |
| `checkpoints` | `phase/7-execute` | `phase/7-execute`, workflow `execute-phase` | **PASS** |
| `questioning` | `phase/1-discuss` | `phase/1-discuss`, workflow `discuss-phase` | **PASS** |
| `tdd` | `util/6-tests` | `util/6-tests`, workflow `add-tests` | **PASS** |

> **WARN-1:** Reference `<consumers>` sections only list command files, not workflows. Workflows also load references via `<context_load>.REFERENCES`. This is a documentation gap — the reference `<consumers>` sections should ideally also list their workflow consumers. However, this is not a functional break since the linkage works correctly at runtime. **Severity: LOW** — cosmetic documentation completeness issue.

---

## 7. Warnings

### WARN-1: Reference consumers sections incomplete
**Severity:** LOW
**Detail:** Reference files' `<consumers>.LOADED_BY` arrays only list command files as consumers. Workflows that load these same references via `<context_load>.REFERENCES` are not listed. Affects: `model-profiles.md`, `verification-patterns.md`, `git-integration.md`, `checkpoints.md`, `questioning.md`, `tdd.md`, `phase-argument-parsing.md`.
**Impact:** No functional impact. The references are loaded correctly. This is a documentation completeness issue.
**Recommendation:** When updating reference files, add workflow consumers to `<consumers>.LOADED_BY` arrays.

### WARN-2: Template count ambiguity
**Severity:** LOW
**Detail:** Build memory says "16 templates" but actual count is 22 files (17 top-level including `todo.md` added later, plus 5 in `codebase/` subdirectory). The count was accurate at the time of the original 16 delivery, before `todo.md` was added and without counting `codebase/` subdirectory files.
**Impact:** No functional impact. All templates exist and are referenced correctly by commands.
**Recommendation:** Update build memory to reflect accurate count: 22 template files.

---

## Summary

| Category | Checks | Passed | Failed | Warnings |
|---|---|---|---|---|
| 1. Agent Linkage | 11 | 11 | 0 | 0 |
| 2. Workflow Linkage | 14 | 14 | 0 | 0 |
| 3. Reference Linkage | 8 | 8 | 0 | 0 |
| 4. Command Linkage | 34 | 34 | 0 | 0 |
| 5. Template Count | 1 | 1 | 0 | 1 |
| 6. Cross-Linkage | 8 | 8 | 0 | 1 |
| **Total** | **76** | **76** | **0** | **2** |

### Overall Verdict: **PASS**

All 76 linkage checks pass. Two low-severity warnings identified (reference consumer documentation completeness, template count documentation). No broken links, no orphan files, no phantom dependencies. The build phase deliverables are correctly cross-linked and ready for BOM audits.

### Component Inventory

| Category | Count |
|---|---|
| Agents | 11 |
| Workflows | 14 |
| References | 8 |
| Commands | 34 |
| Templates | 22 (17 top-level + 5 codebase) |
| **Total SN components** | **89** |
