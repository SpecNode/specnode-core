---
name: sn:shopify-scaffold
cli: sn shopify scaffold
version: 1.0.0
description: Generate a complete Shopify Online Store 2.0 theme from scratch
scope: PROJECT
argument-hint: "<theme-name> [--minimal] [--features mega-menu,cart-drawer]"
argument-instructions: |
  First argument is the theme name (kebab-case, used as directory name).
  --minimal generates only required files (layout, product, collection).
  --features accepts comma-separated feature names.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Generate a production-ready Shopify OS 2.0 theme directory with all required files —
  layout, JSON templates, configurable sections with schemas, reusable snippets,
  design tokens, config files, and locale files — so the user has a working theme
  they can immediately customize in the Shopify theme editor.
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
  WORKFLOWS: [
    "@specnode/workflows/scaffold-shopify-theme.md"
  ]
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
    { flag: "--minimal", description: "Generate minimal theme with only required files" },
    { flag: "--features", description: "Comma-separated feature list to include" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Validation

  1. Parse $ARGUMENTS to extract theme name and flags.
     If no theme name provided: "Usage: `/sn:shopify-scaffold <theme-name>`" — exit.

  2. Validate theme name is kebab-case and does not already exist as a directory.
     ```bash
     test -d "$THEME_NAME" && echo "exists" || echo "available"
     ```
     If exists: ask user to overwrite or choose a different name.

  3. Parse --features flag into feature list. Valid features:
     mega-menu, cart-drawer, quick-view, product-tabs, collection-filters,
     newsletter-popup, slideshow, testimonials, image-with-text, video.

  ### Workflow Delegation

  4. DELEGATE: @specnode/workflows/scaffold-shopify-theme.md
     <!-- Workflow handles:
          Phase A — Requirements: gather theme type, features, design tokens from user
          Phase B — Structure: create OS 2.0 directories per SHOP-1
          Phase C — Generation: wave-based file creation (templates, sections, snippets, config)
          Phase D — Validation: check all files against SHOP-* and LIQ-* rules
          Returns: COMPLETED | FAILED -->

  ### Frozen Steps — Post-Workflow

  5. If `FAILED`: display error details — exit.

  6. Display completion summary:
     ```
     ## Shopify Theme Generated: {theme-name}

     Files: {file_count}
     Sections: {section_count}
     Features: {feature_list}

     Directory: ./{theme-name}/

     → Open in Shopify CLI: `shopify theme dev --path ./{theme-name}`
     → Add a section: `/sn:shopify-section <name>`
     → Validate theme: `/sn:shopify-validate`
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Complete Shopify OS 2.0 theme directory"
  ARTIFACTS: [
    "{theme-name}/ (complete theme directory with all generated files)"
  ]
  NEXT_PHASE_EXPECTATION: "User can run shopify theme dev or customize via theme editor immediately"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Theme directory exists with OS 2.0 structure (layout, templates, sections, snippets, assets, config, locales)",
    "All JSON templates are valid JSON with sections and order keys",
    "All sections contain {% schema %} blocks",
    "Layout includes content_for_header and content_for_layout",
    "Config settings_schema.json starts with theme_info block",
    "Locale file contains all referenced translation keys"
  ]
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.60"
  COST_MODEL: "BEST_EXECUTION"
</budget>
