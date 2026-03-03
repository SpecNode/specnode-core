---
name: git-planning-commit
version: 1.0.0
description: "Commit conventions for planning artifacts vs code changes"
domain: git
authority: "Commit message format, staging rules, and conventions for .planning/ directory changes"
token-estimate: 900
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Commit conventions for .planning/ directory artifacts",
    "Prefix rules for planning vs code commits",
    "Co-commit requirements for STATE.md and ROADMAP.md",
    "Staging discipline for planning artifacts"
  ]
  DOES_NOT_COVER: [
    "Wave-atomic code commits during execution (see git-integration reference)",
    "Checkpoint persistence and recovery (see checkpoints reference)",
    "Branch management or PR workflows"
  ]
  CONSULT_WHEN: "A command commits planning artifacts (PLAN.md, RESEARCH.md, CONTEXT.md, SUMMARY.md, ROADMAP.md) to git."
</scope>

## <rules>
  ### GITPLAN-1: Planning commits use `docs(phase-{N}):` prefix — never `feat()`
  **Rationale:** Planning artifacts are documentation, not features. Using `feat()` for a PLAN.md inflates the feature changelog and makes `git log --grep=feat` unreliable. The `docs()` prefix keeps planning work visible in history without polluting feature tracking.

  ### GITPLAN-2: Research, plan, and context files CAN be committed independently of code
  **Rationale:** Planning work has value even before execution begins. A RESEARCH.md committed after the research phase preserves findings regardless of whether execution happens in the same session. Forcing planning to wait for code means losing work if the session ends.

  ### GITPLAN-3: SUMMARY.md and VERIFICATION.md are committed WITH their final code wave
  **Rationale:** Summary and verification are delivery artifacts — they document what was built and whether it meets the spec. Committing them separately from the code they describe creates a window where the code exists without its verification record. Co-committing ensures atomic delivery.

  ### GITPLAN-4: STATE.md is ALWAYS co-committed with the change it records
  **Rationale:** STATE.md tracks execution progress (current phase, wave, task status). If STATE.md is committed separately from the change it describes, a crash between the two commits produces inconsistent state. Co-committing is the only way to guarantee consistency.

  ### GITPLAN-5: Never commit .planning/ changes in the same commit as unrelated code changes
  **Rationale:** Clean git history for `git blame` and `git bisect`. A commit that mixes planning edits with unrelated code changes makes it impossible to isolate either change. Planning commits should be self-contained and reviewable on their own.

  ### GITPLAN-6: ROADMAP.md changes use `docs(roadmap):` prefix — not phase-scoped
  **Rationale:** The roadmap is a project-level artifact, not a phase-level one. Using `docs(phase-N):` for roadmap changes implies the roadmap belongs to a specific phase, which is incorrect. `docs(roadmap):` clearly signals project-level documentation changes.
</rules>

## <patterns>
  ### GITPLAN-PATTERN-1: Planning Phase Commit
  **Trigger:** User completes a planning step (research, plan, freeze) and the artifacts need to be committed.
  **Steps:**
  1. Stage only the planning artifacts: `git add .planning/phases/{N}-{slug}/RESEARCH.md .planning/phases/{N}-{slug}/PLAN.md`
  2. Co-stage STATE.md if it was updated (per GITPLAN-4)
  3. Commit with `docs(phase-{N}):` prefix (per GITPLAN-1): `docs(phase-7): complete research and planning`
  4. Do NOT include any code files in this commit (per GITPLAN-5)
  **Outcome:** Planning artifacts are committed in a clean, self-contained commit with the correct prefix.

  ### GITPLAN-PATTERN-2: Delivery Commit (Final Wave)
  **Trigger:** Final wave of phase execution completes, SUMMARY.md and VERIFICATION.md are ready.
  **Steps:**
  1. Stage all code files from the final wave
  2. Stage SUMMARY.md and VERIFICATION.md (per GITPLAN-3)
  3. Stage STATE.md (per GITPLAN-4)
  4. Commit with `feat(phase-{N}):` prefix (this is a code commit, not a planning commit)
  **Outcome:** Code, summary, verification, and state are atomically committed as a single delivery unit.

  ### GITPLAN-PATTERN-3: Roadmap Update
  **Trigger:** Phases are added, removed, or reordered in the roadmap.
  **Steps:**
  1. Stage ROADMAP.md: `git add .planning/ROADMAP.md`
  2. Co-stage STATE.md if the roadmap change affects current state (per GITPLAN-4)
  3. Commit with `docs(roadmap):` prefix (per GITPLAN-6): `docs(roadmap): add phase 19 learning-loop`
  **Outcome:** Roadmap change is committed with project-level prefix, separate from any phase work.
</patterns>

## <examples>
  ### Example: Research Committed Independently
  **Context:** Phase 15 research complete. RESEARCH.md written. No code exists yet.
  **Action:** Per GITPLAN-2, planning artifacts can be committed without code. Per GITPLAN-1, use `docs()` prefix.
  **Result:** `git add .planning/phases/15-user-manual-basic/RESEARCH.md .planning/STATE.md && git commit -m "docs(phase-15): complete research for user manual generator"`

  ### Example: Avoiding Mixed Commits
  **Context:** Developer fixed a typo in `src/cli/index.ts` while writing PLAN.md for phase 16.
  **Action:** Per GITPLAN-5, these are separate concerns. Two commits, not one.
  **Result:** First: `git commit -m "chore: fix typo in CLI index"` (code fix). Then: `git commit -m "docs(phase-16): draft initial plan for wishlist feature"` (planning artifact).
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/phase/4-plan.md",
      via: "<execution_context> REFERENCES",
      uses: "GITPLAN-PATTERN-1 for committing planning artifacts after plan creation"
    },
    {
      file: "commands/sn/phase/7-execute.md",
      via: "<execution_context> REFERENCES",
      uses: "GITPLAN-PATTERN-2 for final wave delivery commit with SUMMARY.md"
    },
    {
      file: "commands/sn/milestone/4-complete.md",
      via: "<execution_context> REFERENCES",
      uses: "GITPLAN-3 and GITPLAN-4 for co-committing milestone completion state"
    },
    {
      file: "commands/sn/roadmap/1-add.md",
      via: "<execution_context> REFERENCES",
      uses: "GITPLAN-PATTERN-3 for roadmap update commits"
    },
    {
      file: "specnode/references/git-integration.md",
      via: "Cross-reference",
      uses: "GITPLAN-1 prefix convention complements GIT-5 prefix system"
    }
  ]
</consumers>
