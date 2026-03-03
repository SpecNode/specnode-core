# SN Command Template

> Version: 1.0.0
> Status: LOCKED
> Purpose: Standard command format for the SpecNode orchestrator.
> Used internally for SN commands and by the command builder for user projects.

---

```markdown
---
name: sn:command-name
version: 1.0.0
description: One-line description of what the command does
scope: PROJECT | MILESTONE | PHASE
argument-hint: "<phase> [--flags]"                    # [optional] shows in /sn:help
argument-instructions: |                              # [optional] how to parse complex args
  Parse the argument as a phase number plus optional flags.
allowed-tools:                                        # tools this command may use
  - Read
  - Write
  - Bash
  - Task
---

## <intent>
  The qualitative WHY behind this command.
  Not what it does technically — what outcome the user expects.
  Ghost Audit uses this to verify the output matches the user's intent.

  Example: "Create a phase plan so the executor has unambiguous, step-by-step
  instructions that require zero interpretation."
</intent>

## <capability>                                       # [tier-2: activates when Model Scout exists]
  ROLE: [STRATEGIC_PLANNER | DETERMINISTIC_CODE | DEEP_RESEARCHER | AUDITOR]
  SUITABILITY: [BEST_REASONING | CHEAPEST | BEST_EXECUTION | FASTEST]
  <!-- Model Scout maps ROLE + SUITABILITY to a model at runtime. -->
  <!-- Until Model Scout exists, the orchestrator's model is used. -->
</capability>

## <persona>                                          # [optional, tier-2: activates when AOOP exists]
  PERSONA_ID: "senior-sre-auditor-v2"
  MEMORY_QUERY: "past failures with JWT libraries"
  <!-- Loads persistent agent persona + memory context. -->
  <!-- Until AOOP exists, this section is ignored. -->
</persona>

## <inheritance>
  CONSTRAINTS: [
    "@.specnode/project/constraints.json",
    "@.specnode/milestone/interface_contract.json"
  ]
  <!-- Top-down + horizontal constraints from parent scopes. -->
  <!-- Command MUST NOT produce output that violates these. -->
  <!-- If no constraints exist yet, use: CONSTRAINTS: [] -->
</inheritance>

## <execution_context>
  <!-- Files to load BEFORE execution begins. -->
  <!-- Use @ references for workflows, templates, and references. -->

  WORKFLOWS: [
    "@specnode/workflows/plan-phase.md"
  ]
  TEMPLATES: [
    "@specnode/templates/research.md"
  ]
  REFERENCES: [
    "@specnode/references/verification-patterns.md"
  ]
  <!-- Any section can be empty: TEMPLATES: [] -->
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: @.planning/STATE.md
  FLAGS: [
    { flag: "--auto", description: "Skip user confirmations" },
    { flag: "--gaps", description: "Gap closure mode" }
  ]
  <!-- Runtime inputs: arguments, state files, flags. -->
</context>

## <state>                                            # [tier-2: activates when CCT runtime exists]
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
  <!-- Links command to fractal run's state and compressed history. -->
  <!-- Until CCT runtime exists, state is read from STATE.md via <context>. -->
</state>

## <logic>
  <!--
    Execution steps. Two modes:

    FROZEN — deterministic, no interpretation, no adjectives.
             Used for steps that must be exact every time.

    WORKFLOW — delegates to a loaded workflow file for steps that
              need flexibility, branching, or user interaction.

    Mix both freely. Mark each step clearly.
  -->

  ### Frozen Steps
  1. Read `$ARGUMENTS` and validate phase number exists in ROADMAP.md.
  2. If phase directory does not exist, create `.planning/phases/{N}-{slug}/`.
  3. Write `{N}-RESEARCH.md` using template from `<execution_context>`.

  ### Workflow Delegation
  4. DELEGATE: @specnode/workflows/plan-phase.md
     <!-- Workflow handles: research spawning, plan iteration, user approval gates. -->
     <!-- Workflow may branch based on flags and user input. -->

  ### Frozen Steps (post-workflow)
  5. Verify output files exist: `{N}-PLAN.md`, `{N}-RESEARCH.md`.
  6. Update STATE.md with phase status = "planned".
  7. Commit with message `plan(phase-{N}): {slug}`.
</logic>

## <contract_out>
  PRODUCED_STATE: "Phase {N} planned with executable PLAN.md"
  ARTIFACTS: [
    ".planning/phases/{N}-{slug}/{N}-PLAN.md",
    ".planning/phases/{N}-{slug}/{N}-RESEARCH.md"
  ]
  NEXT_PHASE_EXPECTATION: "execute-phase can load PLAN.md and execute without asking questions"
  <!-- Declares upfront what this command produces. -->
  <!-- Downstream commands and Ghost Audit verify against this. -->
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "All ARTIFACTS listed in <contract_out> exist and are non-empty",
    "PLAN.md contains no vague instructions (no 'handle errors', 'implement properly')",
    "STATE.md updated correctly"
  ]
  ALTERNATIVES: [                                     # [optional]
    {
      path: "skip-research",
      cost: "faster but riskier plans",
      rejected_reason: "research improves plan quality by ~40%"
    }
  ]
  ON_FAIL: "RETRY(max=2) | ESCALATE_TO_USER | ABORT"
  <!-- Gate determines: auto-approve, retry, or ask user. -->
</gate>

## <budget>                                           # [optional, tier-2: activates when cost tracking exists]
  ESTIMATED_COST: "$0.42"
  COST_MODEL: "OPUS_4.6"
  <!-- Pre-execution cost estimate. -->
  <!-- Until cost tracking exists, this section is informational only. -->
</budget>
```

---

## Section Reference

| # | Section | Required | Purpose |
|---|---------|----------|---------|
| — | **Frontmatter** | Always | Identity: name, version, description, scope, tools, args |
| 1 | `<intent>` | Always | WHY — auditable goal for Ghost Audit |
| 2 | `<capability>` | Tier-2 | Model routing via ROLE + SUITABILITY |
| 3 | `<persona>` | Tier-2 | Agent persona + memory (AOOP) |
| 4 | `<inheritance>` | Always | Constraint chain from parent scopes |
| 5 | `<execution_context>` | Always | Files to load: workflows, templates, references |
| 6 | `<context>` | Always | Runtime inputs: args, state, flags |
| 7 | `<state>` | Tier-2 | CCT + RUN_ID session linking |
| 8 | `<logic>` | Always | **Frozen steps** (deterministic) + **Workflow delegation** (flexible) |
| 9 | `<contract_out>` | Always | Output declaration: artifacts, state, downstream expectations |
| 10 | `<gate>` | Always | Validation: threshold, checks, alternatives, on-fail behavior |
| 11 | `<budget>` | Tier-2 | Cost estimate (when tracking exists) |

---

## Tier System

**Tier-1 (functional now):** frontmatter, intent, inheritance, execution_context, context, logic, contract_out, gate
— These 8 sections make a command work TODAY.

**Tier-2 (activate later):** capability, persona, state, budget
— These 4 sections are included in the template but marked as tier-2. They become active when their backing infrastructure is built. Until then, they serve as documentation of future capability.

---

## Key Design Decisions

### 1. `<logic>` supports both frozen and flexible execution
Allows mixing deterministic steps (FROZEN) with flexible delegation (WORKFLOW) in a single section. Commands that are fully deterministic use only frozen steps. Commands that need user interaction or branching delegate to workflows. Most commands will use both.

### 2. `<execution_context>` is structured
Organized into WORKFLOWS, TEMPLATES, REFERENCES — making it clear what role each loaded file plays.

### 3. `<gate>` includes ON_FAIL behavior
Defines what happens when validation fails: retry, escalate, or abort. Not a passive checklist — an active decision point.

### 4. Version in frontmatter
Every command is versioned. When a command template changes, the version bumps. This enables: migration tooling, changelog tracking, and compatibility checks between commands and the runtime.

### 5. Scope in frontmatter (not a body section)
Scope is metadata about the command, not execution logic. It belongs with name/description/version as an identity field.
