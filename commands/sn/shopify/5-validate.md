---
name: sn:shopify-validate
cli: sn shopify validate
version: 1.0.0
description: Validate a Shopify theme against OS 2.0 rules, Liquid patterns, performance, and accessibility
scope: PROJECT
argument-hint: "[theme-directory]"
argument-instructions: |
  Optional argument is the theme directory path. If omitted, scans current directory
  for OS 2.0 theme structure.
allowed-tools:
  - Read
  - Bash
  - Glob
  - Grep
---

## <intent>
  Audit an existing Shopify theme against all SHOP-* and LIQ-* rules, producing a
  structured PASS/WARN/FAIL report — so the user knows exactly what needs fixing
  before deploying to production or submitting to the Shopify Theme Store.
</intent>

## <capability>
  ROLE: AUDITOR
  SUITABILITY: BEST_REASONING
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
  FLAGS: []
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Locate theme directory:
     - If $ARGUMENTS provides a path, use it.
     - Otherwise, check current directory for OS 2.0 structure (layout/, templates/, sections/).
     - If no theme found: "No Shopify theme detected. Provide a path or run from theme root." — exit.

  2. **Structure checks** (SHOP-1, SHOP-2):
     - Verify all required directories exist: layout, templates, sections, snippets, assets, config, locales.
     - Verify templates are JSON files (not .liquid).
     - Report: PASS/FAIL per directory.

  3. **Layout checks** (SHOP-6):
     - Read layout/*.liquid files.
     - Verify {{ content_for_header }} in <head>.
     - Verify {{ content_for_layout }} in <body>.

  4. **Section checks** (SHOP-3, SHOP-4, SHOP-5, SHOP-9, SHOP-10):
     - For each sections/*.liquid file:
       - Verify {% schema %} block exists.
       - Parse schema JSON: check name matches filename, settings use valid types,
         block types are unique with limits, presets exist with defaults.

  5. **Liquid pattern checks** (LIQ-1 through LIQ-8):
     - Scan for {% include %} usage — FAIL if found (LIQ-1).
     - Scan for img_url usage — WARN if found (LIQ-2).
     - Check image tags for srcset attributes (LIQ-3).
     - Scan for hardcoded strings not using | t filter (LIQ-4).
     - Check image loading attributes (LIQ-5).
     - Check interactive elements for aria labels (LIQ-6).
     - Scan for chained append filters (LIQ-7).
     - Check for render-blocking scripts (LIQ-8).

  6. **Config checks** (SHOP-7, SHOP-8):
     - Verify settings_schema.json starts with theme_info block.
     - Verify en.default.json exists with .default suffix.
     - Cross-reference translation keys used in templates vs defined in locales.

  7. Generate report:
     ```
     ## Shopify Theme Validation Report

     Theme: {theme-name}
     Date: {date}

     ### Summary
     PASS: {count} | WARN: {count} | FAIL: {count}

     ### Structure
     {per-rule results}

     ### Sections
     {per-section results}

     ### Liquid Patterns
     {per-rule results}

     ### Config & Locales
     {per-rule results}

     ### Recommendations
     {prioritized fix list}
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Validation report displayed to user"
  ARTIFACTS: []
  NEXT_PHASE_EXPECTATION: "User fixes reported issues or proceeds with deployment"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.85
  VALIDATION: [
    "Every SHOP-* rule was checked against applicable files",
    "Every LIQ-* rule was checked against Liquid files",
    "Report includes per-rule PASS/WARN/FAIL status",
    "No false positives from missing files (absent files = FAIL, not error)"
  ]
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.20"
  COST_MODEL: "BEST_REASONING"
</budget>
