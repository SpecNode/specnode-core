---
name: sn:shopify-component
cli: sn shopify component
version: 1.0.0
description: Generate an individual Shopify theme component (snippet, template, or layout)
scope: PROJECT
argument-hint: "<component-name> --type snippet|template|layout"
argument-instructions: |
  First argument is the component name (kebab-case).
  --type is required: snippet, template, or layout.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Generate a single Shopify theme file — a reusable snippet, a JSON template, or a
  layout file — following OS 2.0 patterns, so the user can extend their theme with
  correctly structured components without manual boilerplate.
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
    { flag: "--type", description: "Component type: snippet, template, or layout (required)" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS to extract component name and --type flag.
     If no component name: "Usage: `/sn:shopify-component <name> --type snippet|template|layout`" — exit.
     If no --type flag: "The --type flag is required. Choose: snippet, template, or layout." — exit.

  2. Determine output directory based on type:
     - snippet → snippets/
     - template → templates/
     - layout → layout/

  3. BRANCH based on --type:

     **IF snippet:**
     - ASK_USER: "What does this snippet render?" (e.g., product card, price display, icon)
     - Generate `snippets/{name}.liquid` with:
       - Parameterized input via Liquid variables (per LIQ-1 render scope)
       - Translation keys for strings (per LIQ-4)
       - Responsive images if applicable (per LIQ-2, LIQ-3)
       - Accessibility attributes (per LIQ-6)

     **IF template:**
     - ASK_USER: "What resource type is this template for?" (product, collection, page, blog, article, custom)
     - Generate `templates/{resource}.json` (or `templates/{resource}.{name}.json` for alternates) with:
       - sections object mapping section IDs to types (per SHOP-2)
       - order array for section display sequence

     **IF layout:**
     - ASK_USER: "Is this an alternate layout or replacement for theme.liquid?"
     - Generate `layout/{name}.liquid` with:
       - DOCTYPE and html structure
       - {{ content_for_header }} in <head> (per SHOP-6)
       - {{ content_for_layout }} in <body> (per SHOP-6)
       - Header/footer section includes

  4. Display completion:
     ```
     ## Component Generated: {name} ({type})

     File: {directory}/{filename}

     → Reference in templates or sections as needed
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "New component file in the correct theme directory"
  ARTIFACTS: [
    "{directory}/{component-name}.{ext}"
  ]
  NEXT_PHASE_EXPECTATION: "Component can be referenced from other theme files immediately"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "File exists in the correct directory for its type",
    "Snippets use isolated variable scope (no global state mutation)",
    "Templates are valid JSON with sections and order keys",
    "Layouts include content_for_header and content_for_layout",
    "All Liquid code follows LIQ-* patterns"
  ]
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.10"
  COST_MODEL: "BEST_EXECUTION"
</budget>
