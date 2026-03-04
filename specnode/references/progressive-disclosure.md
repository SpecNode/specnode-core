---
name: progressive-disclosure
version: 1.0.0
description: "3-stage context loading protocol — registry index, command spec, references/templates"
domain: framework
authority: "Context loading strategy — when and how much knowledge to load into agent context at each pipeline stage"
token-estimate: 1000
last-validated-with: "Claude Opus 4.6"
---

## <scope>
  COVERS: [
    "3-stage context loading protocol for agent pipelines",
    "Token budgets per loading stage",
    "Escalation rules for when to load deeper context",
    "Context efficiency principles for agent dispatch"
  ]
  DOES_NOT_COVER: [
    "Context compression after loading (see compression-anchors.md)",
    "Skill discovery and matching (see skill template)",
    "Agent context management during execution (see agent template tool_strategy)"
  ]
  CONSULT_WHEN: "Designing a new command, workflow, or agent dispatch that needs to decide how much context to load upfront versus on-demand."
</scope>

## <rules>
  ### PD-1: Stage 1 (Registry) — Load skill names and descriptions only
  **Rationale:** The registry stage answers "which command should handle this?" with minimal token cost. Loading full command specs at discovery time wastes context on commands that won't be activated.
  **Budget:** <300 tokens per skill description. Total registry: ~3000 tokens for 60+ skills.

  ### PD-2: Stage 2 (Command Spec) — Load the full command spec for the activated command only
  **Rationale:** Once the command is identified, its full logic section provides execution instructions. Only the activated command is loaded — peer commands remain at Stage 1.
  **Budget:** <1500 tokens per command spec. One command loaded at a time.

  ### PD-3: Stage 3 (References + Templates) — Load on demand per execution_context declarations
  **Rationale:** References and templates are the deepest knowledge layer. Loading them all would exhaust context. Load only what the activated command declares in its `<execution_context>` section.
  **Budget:** <2000 tokens per reference. <1500 tokens per template. Load only declared items.

  ### PD-4: Never preload Stage 3 content — load only when the activated command declares it
  **Rationale:** Speculative loading wastes tokens. If a command doesn't declare a reference in execution_context, that reference is not needed for this execution.

  ### PD-5: Escalation is one-way during a single command execution — Stage 1 to 2 to 3, never backwards
  **Rationale:** Once a command is activated (Stage 2), you never re-scan the registry (Stage 1). Once references are loaded (Stage 3), you don't unload and reload different ones. Each stage commits to its loading decisions.

  ### PD-6: Total context budget for a single agent dispatch should not exceed 30% of the model's context window
  **Rationale:** Agents need context headroom for their work — reading files, generating output, tool call results. Loading more than 30% in setup leaves insufficient room for productive work.
</rules>

## <patterns>
  ### PD-PATTERN-1: Standard Command Activation
  **Trigger:** User invokes a skill or command.
  **Steps:**
  1. Stage 1: Scan skill registry (~3000 tokens) to match user intent to a skill
  2. Stage 2: Load the matched command spec (~1500 tokens) for execution logic
  3. Stage 3: Load each reference/template declared in `<execution_context>` (~2000 tokens each)
  4. Execute the command's `<logic>` section with all loaded context
  **Outcome:** Command executes with exactly the context it needs, no more.

  ### PD-PATTERN-2: Workflow Agent Dispatch
  **Trigger:** Workflow spawns an agent via Task tool.
  **Steps:**
  1. Load agent spec (Stage 2 equivalent — ~1000 tokens)
  2. Pass files_to_read as references (Stage 3 equivalent — agent reads on demand)
  3. Agent reads only the files listed in files_to_read, not the entire phase directory
  **Outcome:** Agent starts with its spec and reads task-relevant files, staying within context budget.
</patterns>

## <examples>
  ### Example: Phase Execution Loading
  **Context:** User runs `/sn:phase-execute 56`. The skill registry matches to `commands/sn/phase/7-execute.md`.
  **Action:** Stage 1 matches skill (~100 tokens). Stage 2 loads execute command spec (~1200 tokens). Stage 3 loads declared references: `verify-dont-trust.md` (~1400 tokens), `phase-locked-scope.md` (~1200 tokens). Total setup: ~3900 tokens.
  **Result:** Command executes with focused context. 96% of context window remains available for file reads, tool calls, and artifact generation.
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "FRAMEWORK.md",
      via: "inline reference link",
      uses: "Describes the progressive disclosure architecture for context efficiency"
    },
    {
      file: "specnode/workflows/yolo-phase.md",
      via: "context efficiency guidance",
      uses: "Orchestrator carries ~3K tokens between steps, aligning with PD-6 budget principle"
    }
  ]
</consumers>
