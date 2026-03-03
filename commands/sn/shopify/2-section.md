---
name: sn:shopify-section
cli: sn shopify section
version: 1.0.0
description: Generate a single Shopify section with schema, blocks, and presets
scope: PROJECT
argument-hint: "<section-name> [--blocks type1,type2]"
argument-instructions: |
  First argument is the section name (kebab-case).
  --blocks accepts comma-separated block type names to include in the schema.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Generate a single, fully configured Shopify section file with Liquid markup,
  a complete {% schema %} block (settings, blocks, presets), and optional CSS/JS
  snippets — so the user can immediately add this section to any JSON template
  via the theme editor.
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: BEST_EXECUTION
</capability>

## <persona>
  PERSONA_ID: null
  MEMORY_QUERY: null
</persona>

## <inheritance>
  CONSTRAINTS: []
</inheritance>

## <execution_context>
  WORKFLOWS: []
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/shopify-theme-architecture.md",
    "@specnode/references/shopify-liquid-patterns.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: null
  FLAGS: [
    { flag: "--blocks", description: "Comma-separated block type names to include in the section schema" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS to extract section name and --blocks flag.
     If no section name provided: "Usage: `/sn:shopify-section <name>`" — exit.

  2. Determine output directory. Look for existing theme structure:
     ```bash
     ls sections/ 2>/dev/null || ls */sections/ 2>/dev/null
     ```
     If found: use that sections/ directory.
     If not found: ask user for target directory.

  3. ASK_USER: Gather section details.
     - "What does this section display?" (brief description for generating markup)
     - "What settings should be configurable?" (heading text, colors, layout options)
     - If --blocks not provided: "Should this section support blocks? If so, what types?"

  4. Generate `sections/{section-name}.liquid` with:
     - Liquid/HTML markup at top using section settings (per LIQ-1, LIQ-4, LIQ-6)
     - Block rendering loop if blocks are defined
     - Responsive images where applicable (per LIQ-2, LIQ-3, LIQ-5)
     - {% schema %} block at bottom with:
       - name matching filename (per SHOP-9)
       - settings array with typed inputs (per SHOP-4)
       - blocks array with unique types and limits (per SHOP-5)
       - presets with defaults (per SHOP-10)

  5. If section uses custom styles or scripts:
     - Generate `snippets/{section-name}-styles.liquid` or add {% stylesheet %} block.

  6. Display completion:
     ```
     ## Section Generated: {section-name}

     File: sections/{section-name}.liquid
     Settings: {setting_count}
     Blocks: {block_types}

     → Add to template: include "{section-name}" in any JSON template's sections object
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "New section file ready for use in theme editor"
  ARTIFACTS: [
    "sections/{section-name}.liquid"
  ]
  NEXT_PHASE_EXPECTATION: "Section can be added to any JSON template and customized in theme editor"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Section file exists at sections/{section-name}.liquid",
    "File contains valid {% schema %} block with name, settings, and presets",
    "Block types have unique identifiers (if blocks defined)",
    "All settings use Shopify typed input system",
    "Liquid code uses {% render %} not {% include %}"
  ]
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.15"
  COST_MODEL: "BEST_EXECUTION"
</budget>
