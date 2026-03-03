# SN Reference Template

> Version: 1.0.0
> Status: LOCKED
> Purpose: Standard structure for all `specnode/references/*.md` files.
> Definition: A shared knowledge document loaded into context to provide rules, patterns, and conventions for a specific domain.

---

```markdown
---
name: reference-name
version: 1.0.0
description: "One-line description of what knowledge this reference provides"
domain: "git | models | testing | parsing | verification | checkpoints | questioning"
authority: "The specific topic this reference is the single source of truth for"
token-estimate: 1200                              # approximate token count when loaded
last-validated-with: "Claude 4.6 Sonnet"          # model used to validate rule comprehension
---

## <scope>
  COVERS: [
    "Topic 1 this reference is authoritative on",
    "Topic 2 this reference is authoritative on",
    "Topic 3 this reference is authoritative on"
  ]
  DOES_NOT_COVER: [
    "Related topic that belongs to a different reference",
    "Adjacent concern that is out of scope"
  ]
  CONSULT_WHEN: "One-sentence trigger — when should a consumer load this reference?"
  <!-- The scope section prevents authority overlap between references.
       If you're unsure whether a topic belongs here, check DOES_NOT_COVER
       in adjacent references. Every topic has exactly one authoritative reference. -->
</scope>

## <rules>
  <!--
    Numbered rules with citable IDs.
    Format: {DOMAIN}-{N}: {Rule statement}
    Followed by: Rationale explaining WHY this rule exists.

    Rules are constraints — they tell consumers what they MUST or MUST NOT do.
    Each rule should be:
    - Specific enough to be testable ("always", "never", "exactly N")
    - Justified with a rationale (not "because I said so")
    - Independent — one rule per concern, no compound rules

    Minimum: 3 rules. Maximum: 15 rules.
    If you need more than 15, the reference scope is too broad — split it.

    Rule IDs are permanent. Once assigned, never reassigned to a different rule.
    Delete the rule and leave a gap, or mark it deprecated.
  -->

  ### {DOMAIN}-1: {Rule statement}
  **Rationale:** {Why this rule exists. What goes wrong if violated.}

  ### {DOMAIN}-2: {Rule statement}
  **Rationale:** {Why this rule exists. What goes wrong if violated.}

  ### {DOMAIN}-3: {Rule statement}
  **Rationale:** {Why this rule exists. What goes wrong if violated.}
</rules>

## <patterns>                                     # [optional — include if reference has procedural knowledge]
  <!--
    Named patterns for multi-step processes.
    Format: {DOMAIN}-PATTERN-{N}: {Pattern name}
    Each pattern has: TRIGGER, STEPS, OUTCOME.

    Patterns are recipes — they tell consumers HOW to do something.
    Rules constrain. Patterns instruct.

    Not all references need patterns. Rule-only references (like
    decimal-phase-calculation) skip this section entirely.
  -->

  ### {DOMAIN}-PATTERN-1: {Pattern Name}
  **Trigger:** {When to use this pattern — what condition or situation activates it}
  **Steps:**
  1. {First step — specific, imperative}
  2. {Second step}
  3. {Third step}
  **Outcome:** {What the consumer should have after following the steps}

  ### {DOMAIN}-PATTERN-2: {Pattern Name}
  **Trigger:** {Condition}
  **Steps:**
  1. {Step}
  2. {Step}
  **Outcome:** {Result}
</patterns>

## <examples>                                     # [optional — include for complex rules/patterns]
  <!--
    Concrete examples showing rules and patterns applied.
    Use real-looking data, not abstract placeholders.

    Good example: "Phase 5.1 inserted between phase 5 and phase 6.
                   DECIMAL-1 applied: next_number = anchor + 0.1 * (insert_count + 1)"
    Bad example:  "A decimal phase is inserted."

    Include at least one example per complex rule or pattern.
    Simple, self-evident rules don't need examples.
  -->

  ### Example: {Scenario Name}
  **Context:** {Setup — what state exists before the example}
  **Action:** {What the consumer does, citing rule/pattern IDs}
  **Result:** {What happens, showing the rule/pattern correctly applied}
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/namespace/N-name.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules {DOMAIN}-1 through {DOMAIN}-3 for {purpose}"
    },
    {
      file: "specnode/workflows/workflow-name.md",
      via: "<context_load> REFERENCES",
      uses: "Pattern {DOMAIN}-PATTERN-1 for {purpose}"
    }
  ]
  <!-- Bidirectional consumer registry. Every consumer is listed here.
       When adding a new consumer, update both the consumer's file AND this list.
       When removing a consumer, update both sides.

       CHANGE_IMPACT: If you modify a rule, every file in LOADED_BY
       may need to be reviewed. The more consumers, the higher the
       blast radius of changes. -->
</consumers>
```

---

## Section Reference

| # | Section | Required | Purpose |
|---|---------|----------|---------|
| — | **Frontmatter** | Always | Identity: name, version, domain, authority, token-estimate, last-validated-with |
| 1 | `<scope>` | Always | Authority boundaries: COVERS, DOES_NOT_COVER, CONSULT_WHEN |
| 2 | `<rules>` | Always | Numbered rules with citable IDs and rationale |
| 3 | `<patterns>` | Optional | Named procedures: trigger → steps → outcome |
| 4 | `<examples>` | Optional | Concrete applications of rules/patterns |
| 5 | `<consumers>` | Always | Bidirectional consumer registry with change impact |

**5 sections total** (3 required + 2 optional). No tier-2 sections — references are passive knowledge with no future infrastructure dependencies.

---

## Frontmatter Field Reference

| Field | Required | Type | Description |
|-------|----------|------|-------------|
| `name` | Always | string | Reference identifier (matches filename without .md) |
| `version` | Always | string | Semver |
| `description` | Always | string | One-line purpose |
| `domain` | Always | string | Topic area (git, models, testing, parsing, verification, checkpoints, questioning) |
| `authority` | Always | string | What this reference is the single source of truth for |
| `token-estimate` | Always | number | Approximate token count when loaded into context |
| `last-validated-with` | Always | string | Model used to validate rule comprehension. Helps Model Scout warn if a budget model loads a high-complexity reference. |

---

## Design Constraints

1. **Token budget:** Each reference must stay under 2,000 tokens (~1,500 words).
2. **Rule count:** 3-15 rules per reference. Under 3 = too narrow. Over 15 = too broad.
3. **No reference-to-reference dependencies:** References are leaf nodes in the dependency graph.
4. **Authority is exclusive:** No two references can claim authority over the same topic.
5. **Rule IDs are permanent:** Once assigned, never reassigned even if the original is deleted.
