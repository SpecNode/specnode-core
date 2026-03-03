---
name: codebase-architecture
version: 1.0.0
description: "Architecture analysis — component structure, data flow, boundaries, and key patterns"
type: codebase
output-path: ".planning/codebase/architecture.md"
produced-by:
  - agent: "sn-mapper-worker"
    when: "During map-codebase workflow, architecture variant"
consumed-by:
  - agent: "sn-phase-researcher"
    reads: "Component boundaries, data flow — to understand where new code fits"
  - agent: "sn-planner"
    reads: "Module structure, dependency graph — to plan file placement and imports"
  - agent: "sn-plan-checker"
    reads: "Architectural boundaries — to flag plans that violate module boundaries"
---

## <purpose>
  Maps the codebase's structural organization — what components exist, how they
  connect, where the boundaries are. Without this, agents place new files in
  wrong directories, create circular dependencies, or duplicate functionality
  that already exists in another module. The architecture map is the difference
  between code that fits the system and code that fights it.
</purpose>

## <scaffold>
  # Codebase Architecture Analysis

  > Scanned: {YYYY-MM-DD}
  > Status: COMPLETE
  > Mapper: sn-mapper-worker (architecture)

  ## Directory Structure
  <!-- Top-level directory tree with purpose annotations.
       Format: tree view with inline comments.
       Depth: 2-3 levels. Only include directories with source code.
       Example:
       src/
         core/          # Business logic — no CLI dependencies
           execution/   # DAG node execution, validation, debugging
           planner/     # Plan generation, peer review
         cli/           # User-facing commands — thin wrappers over core -->

  ## Component Map
  <!-- One subsection per major component.
       Format per component:
       ### {ComponentName}
       - **Location:** {directory path}
       - **Responsibility:** {one sentence — what this component does}
       - **Key exports:** {list of main classes/functions}
       - **Dependencies:** {what it imports from other components}
       - **Depended on by:** {what imports from this component}

       Minimum: 5 components for non-trivial projects. -->

  ## Data Flow
  <!-- How data moves through the system.
       Describe the primary execution path from user input to final output.
       Format: numbered steps with component names.
       Example:
       1. User runs `spn plan` → cli/commands/plan.ts
       2. plan.ts creates PlanEngine → core/planner/PlanEngine.ts
       3. PlanEngine calls LLMRouter → core/connectivity/LLMRouter.ts
       4. Generated plan saved via StateManager → core/StateManager.ts -->

  ## Singleton & Shared State
  <!-- Classes or modules that maintain global state.
       Format: table | Singleton | Location | What It Manages |
       Important for agents to know what they can/cannot instantiate. -->

  ## Boundary Rules
  <!-- Architectural invariants the codebase enforces.
       Format: numbered list with evidence.
       Example:
       1. core/ never imports from cli/ (enforced by import analysis)
       2. All LLM calls route through LLMRouter (no direct provider imports)
       3. All state mutations go through StateManager (no direct SQLite access)
       These are constraints agents must obey. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/codebase/architecture.md`
  - [ ] All 5 section headers are present (Directory Structure through Boundary Rules)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Directory Structure includes at least 2 levels of depth with annotations
  - [ ] Component Map has at least 5 entries with dependencies listed
  - [ ] Data Flow describes the primary execution path with specific file paths
  - [ ] Boundary Rules lists at least 2 architectural invariants with evidence
</completeness>

## <quality_signals>
  ### Component Map
  GOOD: "### PlanEngine
        - **Location:** src/core/planner/PlanEngine.ts
        - **Responsibility:** Generates DAG plans from context + repomap via LLM
        - **Key exports:** PlanEngine.generate(), PlanEngine.refine()
        - **Dependencies:** LLMRouter, StateManager, ContextParser, MCPClientManager
        - **Depended on by:** cli/commands/plan.ts"
  BAD: "### Planning
        - Handles plan generation
        - Uses various dependencies"
  WHY: "Agents need specific file paths and function names to write correct imports
        and call sites. Vague descriptions force re-scanning the codebase."

  ### Boundary Rules
  GOOD: "1. All LLM calls route through LLMRouter — no direct @ai-sdk imports outside
           connectivity/. Evidence: grep for 'generateText\|generateObject' returns hits
           only in LLMRouter.ts."
  BAD: "1. The code is organized into modules."
  WHY: "Boundary rules are enforceable constraints. The plan-checker uses them to flag
        violations. Stating the obvious provides no constraint value."
</quality_signals>
