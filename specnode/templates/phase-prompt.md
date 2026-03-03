---
name: phase-prompt
version: 2.0.0
description: "Planner subagent prompt template — structures multi-plan output with context, research, and per-plan format"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-{NN}-PLAN.md"
produced-by:
  - agent: "sn-planner"
    when: "During plan-phase workflow Phase B (Plan) — one file per microplan"
consumed-by:
  - agent: "sn-plan-checker"
    reads: "All plan files — to validate inter-plan consistency, wave ordering, and BOM coverage"
  - agent: "sn-executor"
    reads: "Individual plan files — each plan is a self-contained executor prompt"
  - agent: "user"
    reads: "Plan 01 for phase overview, individual plans for task details"
---

## <purpose>
  Defines the output structure for PLAN.md files produced by the sn-planner agent.
  Each phase produces multiple microplan files ({N}-01-PLAN.md, {N}-02-PLAN.md, etc.)
  with 3-6 tasks each. Plan 01 is the master plan containing the phase header,
  must-haves, infrastructure BOM, and wave dependency diagram. Subsequent plans
  are self-contained executor prompts.

  Each plan IS the prompt the executor receives — not a document that becomes one.
  Every instruction will be followed literally.
</purpose>

## <scaffold>

  ### Plan 01 (Master Plan) — Phase Overview + First Microplan

  ```markdown
  ---
  phase: {N}-{slug}
  plan: 01
  type: execute
  wave: 1
  depends_on: []
  files_modified: []
  autonomous: true
  requirements: [REQ-XX, REQ-YY]
  must_haves:
    truths: []
    artifacts: []
    key_links: []
  ---

  # Phase {N} Plan: {phase_name}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: DRAFT
  > Planner: sn-planner
  > Plans: {total_plan_count}
  > Complexity: {S | M | L}

  ## Executive Summary
  <!-- 3-5 sentences: what will be built, how many plans, key risks. -->

  ## Must-Haves
  <!-- Goal-backward derivation. 3-7 must-haves numbered MH-1 through MH-N.
       Each: observable, necessary, atomic.
       Cross-referenced against CONTEXT.md locked decisions. -->

  - MH-1: {must-have description}
  - MH-2: {must-have description}

  ## Approach
  <!-- Selected approach with rationale. What was rejected and why. -->

  ## <infrastructure_bom>
    ### Required SN Components
    <!-- Components this phase USES (must already exist). Covers ALL plans. -->
    - AGENTS: ["{agent-name} (existing)"]
    - WORKFLOWS: ["{workflow-name} (existing)"]
    - REFERENCES: ["{reference-name}"]
    - COMMANDS: ["{command-name}"]

    ### Production Targets
    <!-- Components this phase CREATES (new files). Covers ALL plans. -->
    - NEW_AGENTS: ["{filename}"]
    - NEW_COMMANDS: ["{filename}"]
    - NEW_ARTIFACTS: ["{filename}"]
    - NEW_WORKFLOWS: ["{filename}"]
    - NEW_REFERENCES: ["{filename}"]
  </infrastructure_bom>

  ## Wave Dependency Diagram
  <!-- Inter-plan wave structure. -->

  | Wave | Plans | Autonomous | Files |
  |------|-------|------------|-------|
  | 1 | {N}-01, {N}-02 | yes, yes | {files} |
  | 2 | {N}-03 | yes | {files} |

  ## Risk Flags
  <!-- Must-haves with uncertain feasibility, unverified external deps,
       CONTESTED items from revision mode. -->

  ## Plan 01 Tasks

  <interfaces>
  <!-- Key types and contracts the executor needs from existing code.
       Extracted via grep. Executor uses these directly — no codebase
       exploration needed. OMIT if plan is self-contained. -->
  </interfaces>

  <tasks>

  <task type="auto">
    <name>Task 1: {action-oriented name}</name>
    <files>{exact file paths}</files>
    <action>{specific implementation instructions}</action>
    <verify>{automated command}</verify>
    <done>{acceptance criteria} | Serves: MH-{N}</done>
  </task>

  <task type="auto">
    <name>Task 2: {action-oriented name}</name>
    <files>{exact file paths}</files>
    <action>{specific implementation instructions}</action>
    <verify>{automated command}</verify>
    <done>{acceptance criteria} | Serves: MH-{N}</done>
  </task>

  </tasks>

  <verification>
  <!-- Overall plan-level checks after all tasks complete. -->
  </verification>

  <success_criteria>
  <!-- Measurable completion state for this plan. -->
  </success_criteria>
  ```

  ### Plans 02+ (Subsequent Microplans) — Self-Contained Executor Prompts

  ```markdown
  ---
  phase: {N}-{slug}
  plan: {NN}
  type: execute
  wave: {N}
  depends_on: [{N}-01]
  files_modified: []
  autonomous: true
  requirements: [REQ-XX]
  must_haves:
    truths: []
    artifacts: []
    key_links: []
  ---

  <objective>
  {What this plan accomplishes}

  Purpose: {Why this matters — which must-haves it serves}
  Output: {Artifacts created}
  </objective>

  <interfaces>
  <!-- Key types from prior plans or existing code. OMIT if self-contained. -->
  From {file}:
    {exported interfaces/types the executor needs}
  </interfaces>

  <context>
  @.planning/PROJECT.md
  @.planning/ROADMAP.md
  <!-- Only reference prior plan SUMMARYs if genuinely needed. -->
  </context>

  <tasks>

  <task type="auto">
    <name>Task 1: {action-oriented name}</name>
    <files>{exact file paths}</files>
    <action>{specific implementation instructions}</action>
    <verify>{automated command}</verify>
    <done>{acceptance criteria} | Serves: MH-{N}</done>
  </task>

  <!-- 3-6 tasks per plan. Never more than 6. -->

  </tasks>

  <verification>
  {Overall plan checks}
  </verification>

  <success_criteria>
  {Measurable completion}
  </success_criteria>
  ```

  ### Task Types

  ```xml
  <!-- Fully autonomous — executor completes without user interaction -->
  <task type="auto">...</task>

  <!-- Pauses for user to verify visual/functional result -->
  <task type="checkpoint:human-verify" gate="blocking">
    <what-built>{what was automated}</what-built>
    <how-to-verify>{exact steps, URLs, expected behavior}</how-to-verify>
    <resume-signal>Type "approved" or describe issues</resume-signal>
  </task>

  <!-- Pauses for user to make implementation choice -->
  <task type="checkpoint:decision" gate="blocking">
    <decision>{what's being decided}</decision>
    <context>{why it matters}</context>
    <options>
      <option id="a"><name>{name}</name><pros>{benefits}</pros><cons>{tradeoffs}</cons></option>
      <option id="b"><name>{name}</name><pros>{benefits}</pros><cons>{tradeoffs}</cons></option>
    </options>
    <resume-signal>Select: a, b, or ...</resume-signal>
  </task>
  ```

  ### Revision History (appended when in revision mode)

  ```markdown
  ## Revision History

  | Issue | Classification | Change |
  |-------|---------------|--------|
  | {checker finding} | FIXED / CONTESTED / DEFERRED | {what changed} |
  ```

</scaffold>

## <section_reference>

  | # | Section | Location | Condition |
  |---|---------|----------|-----------|
  | 1 | Frontmatter (YAML) | Every plan | Always |
  | 2 | Phase Header | Plan 01 only | Always |
  | 3 | Executive Summary | Plan 01 only | Always |
  | 4 | Must-Haves | Plan 01 only | Always |
  | 5 | Approach | Plan 01 only | Always |
  | 6 | Infrastructure BOM | Plan 01 only | Always |
  | 7 | Wave Dependency Diagram | Plan 01 only | Always |
  | 8 | Risk Flags | Plan 01 only | Always |
  | 9 | Objective | Plans 02+ | Always |
  | 10 | Interfaces | Any plan | When depending on existing/prior code |
  | 11 | Context (@refs) | Plans 02+ | Always |
  | 12 | Tasks | Every plan | Always (3-6 per plan) |
  | 13 | Verification | Every plan | Always |
  | 14 | Success Criteria | Every plan | Always |
  | 15 | Revision History | Any plan | When revised from checker feedback |

</section_reference>

## <completeness>
  ### Per-Plan Checks
  - [ ] Frontmatter has: phase, plan, type, wave, depends_on, files_modified, autonomous, requirements, must_haves
  - [ ] Tasks section has 3-6 tasks (never more than 6)
  - [ ] Every task has: name, files, action, verify, done
  - [ ] Every task done includes "Serves: MH-N" traceability
  - [ ] Every task verify has an automated command (or MISSING flag for Wave 0)
  - [ ] Task types are valid (auto, checkpoint:human-verify, checkpoint:decision)
  - [ ] No step uses vague verbs (handle, implement, process) without specifics

  ### Plan 01 Additional Checks
  - [ ] Executive Summary is 3-5 sentences
  - [ ] Must-Haves list has 3-7 items numbered MH-1 through MH-N
  - [ ] infrastructure_bom has both Required SN Components and Production Targets
  - [ ] Wave Dependency Diagram covers all plans
  - [ ] BOM production targets match files created across ALL plans

  ### Cross-Plan Checks
  - [ ] Plans in same wave have no overlapping files_modified
  - [ ] All inter-plan dependencies resolve (depends_on references exist)
  - [ ] Every MH-N is served by at least one task across all plans
  - [ ] Every ROADMAP requirement ID appears in at least one plan's requirements frontmatter
</completeness>

## <quality_signals>
  ### Task Action
  GOOD: "1. In src/core/execution/NodeExecutor.ts, add a `pipelineResult` field to
           the `NodeResult` interface (line 12). Type: `PipelineResult | undefined`.
        2. After the `execute()` call (line 89), invoke `ValidationPipeline.run()`
           with the node's output files. Store the result in `pipelineResult`.
        3. If `pipelineResult.passed === false`, set `node.status = 'failed'` and
           include `pipelineResult.stages` in the error payload for the debugger."
  BAD: "1. Add validation to NodeExecutor
        2. Handle pipeline failures
        3. Update error handling"
  WHY: "The executor follows steps literally. Vague steps force the executor to
        make architectural decisions it's not qualified to make, producing code
        that diverges from the plan's intent."

  ### Infrastructure BOM
  GOOD: "### Required SN Components
        - AGENTS: ['sn-executor (existing)', 'sn-verifier (existing)']
        - REFERENCES: ['git-integration.md', 'checkpoints.md']
        ### Production Targets
        - NEW_AGENTS: ['sn-new-validator.md']
        - NEW_COMMANDS: ['sn:validate:custom']"
  BAD: "### Required SN Components
        - Various agents and references will be used"
  WHY: "The BOM is a dependency checklist. The plan-checker verifies every listed
        component exists. Vague BOMs bypass dependency checking entirely."

  ### Interfaces Block
  GOOD: "<interfaces>
        From src/types/user.ts:
          export interface User { id: string; email: string; name: string; }
        From src/api/auth.ts:
          export function validateToken(token: string): Promise<User | null>;
        </interfaces>"
  BAD: "Uses types from the auth module"
  WHY: "Interface blocks give the executor concrete contracts. Without them, the
        executor must explore the codebase to understand types — a waste of context
        and a source of interpretation errors."
</quality_signals>
