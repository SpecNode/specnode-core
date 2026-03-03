---
name: scaffold-shopify-theme
version: 1.0.0
description: "Orchestrates full Shopify OS 2.0 theme scaffolding from requirements through validation"
triggered-by: sn:shopify-scaffold
pulse: true
budget-sensitivity: standard
agents: []
---

## <purpose>
  Generate a complete, valid Shopify Online Store 2.0 theme from a set of requirements. This workflow coordinates the four phases of theme creation: requirements gathering, directory structure generation, wave-based code generation, and validation. Without this workflow, theme scaffolding would be unstructured and produce incomplete or non-compliant themes.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (theme name, validated by command)",
    flags: [
      "--minimal: generate minimal theme with only required files",
      "--features: comma-separated feature list (e.g., mega-menu,cart-drawer,quick-view)"
    ],
    state: "current working directory",
    context: [],
    inheritance: "constraint chain from calling command's <inheritance>"
  }

  RETURNS: {
    success: "COMPLETED(file_count, section_count)",
    failure: "FAILED(phase, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "NEEDS_INPUT(question)"
  }

  PRODUCES: [
    "{theme-name}/layout/theme.liquid",
    "{theme-name}/templates/*.json",
    "{theme-name}/sections/*.liquid",
    "{theme-name}/snippets/*.liquid",
    "{theme-name}/assets/",
    "{theme-name}/config/settings_schema.json",
    "{theme-name}/config/settings_data.json",
    "{theme-name}/locales/en.default.json"
  ]
</contract>

## <context_load>
  PROJECT:    []
  PHASE:      []
  REFERENCES: [
    "@specnode/references/shopify-theme-architecture.md",
    "@specnode/references/shopify-liquid-patterns.md"
  ]
  AGENTS:     []
</context_load>

## <process>
  ### Phase A — Requirements Gathering
  <!-- Condition: always -->

  1. ASK_USER: Gather theme requirements.
     Questions:
     - Theme type: "What kind of store is this?" (fashion, electronics, food, general)
     - Features: "Which features do you need?" (mega-menu, cart-drawer, quick-view, product-tabs, collection-filters, newsletter-popup)
     - Design tokens: "Any design preferences?" (colors, fonts, layout style)
     DECISION_JOURNAL: Record all user choices and rejected alternatives.
     OPTIONS: [
       "Proceed with selections" → continue,
       "Use defaults" → use general store with all standard features,
       "Cancel" → RETURN FAILED(requirements, "User cancelled")
     ]

  2. BRANCH:
     - IF `--minimal` flag: reduce feature set to layout + product + collection only.
     - ELSE: use full feature set from user selections.

  ### Phase B — Directory Structure
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "Theme name, feature list, design tokens"
    DISCARD: "Raw user interaction logs"
  </context_filter>

  3. WRITE: Create OS 2.0 directory structure per SHOP-1:
     ```
     {theme-name}/
     ├── layout/
     ├── templates/
     ├── sections/
     ├── snippets/
     ├── assets/
     ├── config/
     └── locales/
     ```

  4. WRITE: Generate `layout/theme.liquid` per SHOP-6 with:
     - DOCTYPE, head with {{ content_for_header }}, body with {{ content_for_layout }}
     - Header and footer section includes via {% section 'header' %} and {% section 'footer' %}

  ### Phase C — Wave-Based Code Generation
  <!-- Condition: always -->

  5. WRITE: **Wave 1 — Core templates** (JSON per SHOP-2):
     - `templates/index.json` (homepage)
     - `templates/product.json`
     - `templates/collection.json`
     - `templates/page.json`
     - `templates/cart.json`
     - `templates/404.json`

  6. WRITE: **Wave 2 — Core sections** (per SHOP-3, SHOP-4, SHOP-5):
     - `sections/header.liquid` (logo, navigation, cart icon)
     - `sections/footer.liquid` (links, newsletter, copyright)
     - `sections/hero-banner.liquid` (image, heading, CTA)
     - `sections/featured-collection.liquid` (product grid)
     - `sections/rich-text.liquid` (content section)

  7. WRITE: **Wave 3 — Feature sections** (based on requirements):
     - For each selected feature, generate the corresponding section with schema.
     - Apply LIQ-1 through LIQ-8 patterns for all Liquid code.

  8. WRITE: **Wave 4 — Snippets and assets**:
     - `snippets/product-card.liquid` (reusable product card via {% render %} per LIQ-1)
     - `snippets/responsive-image.liquid` (image helper per LIQ-2, LIQ-3, LIQ-5)
     - `snippets/icon.liquid` (SVG icon system)
     - `assets/base.css` (design token variables, reset, typography)

  9. WRITE: **Wave 5 — Config and locales**:
     - `config/settings_schema.json` per SHOP-7
     - `config/settings_data.json` with default preset
     - `locales/en.default.json` per SHOP-8 with all translation keys (per LIQ-4)

  ### Phase D — Validation
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "File manifest, feature list, error list"
    DISCARD: "Generated file contents (already on disk)"
  </context_filter>

  10. VALIDATE: Check all generated files against SHOP-* and LIQ-* rules:
      - Every section has {% schema %} (SHOP-3)
      - All templates are JSON (SHOP-2)
      - All strings use translation keys (LIQ-4)
      - All images use responsive patterns (LIQ-2, LIQ-3)
      - All snippets use {% render %} (LIQ-1)
      - IF issues found: fix inline and log corrections.

  11. WRITE: Theme README with setup instructions and file manifest.

  12. RETURN COMPLETED(file_count, section_count)
</process>

## <telemetry_hooks>
  ON_PHASE_START:    "emit(RUN_ID, PHASE_ID, 'started', timestamp)"
  ON_STEP_START:     "emit(RUN_ID, STEP_ID, 'running', agent_id)"
  ON_STEP_FAIL:      "emit(RUN_ID, STEP_ID, 'failed', error_code)"
  ON_PHASE_COMPLETE: "emit(RUN_ID, PHASE_ID, 'complete', drift_score)"
</telemetry_hooks>

## <error_protocol>
  PHASE_A_FAILURE: {
    trigger: "User cancels during requirements gathering",
    action: "RETURN FAILED(requirements, 'User cancelled')",
    rollback: "None — no files created yet"
  }

  PHASE_B_FAILURE: {
    trigger: "Directory creation fails (permissions, disk space)",
    action: "RETURN FAILED(structure, reason)",
    rollback: "Delete partial directory tree"
  }

  PHASE_C_FAILURE: {
    trigger: "Code generation produces invalid Liquid or schema",
    action: "Attempt auto-fix. If unfixable: RETURN FAILED(generation, details)",
    rollback: "Delete incomplete files from current wave"
  }

  PHASE_D_FAILURE: {
    trigger: "Validation finds unfixable issues",
    action: "RETURN FAILED(validation, issue_list)",
    rollback: "None — leave files for user to manually fix"
  }

  GLOBAL_TIMEOUT: {
    trigger: "Total workflow duration exceeds reasonable limit",
    action: "Snapshot state to debug log. RETURN FAILED(timeout, 'workflow exceeded time limit')",
    rollback: "Preserve completed waves. Delete in-progress wave files."
  }
</error_protocol>

## <success_criteria>
  - [ ] All PRODUCES artifacts exist and are non-empty
  - [ ] Every section contains a valid {% schema %} block
  - [ ] All JSON templates are valid JSON with sections and order keys
  - [ ] Layout includes content_for_header and content_for_layout
  - [ ] Config settings_schema.json starts with theme_info block
  - [ ] Locale file contains all referenced translation keys
  - [ ] All Liquid code uses {% render %} not {% include %}
  - [ ] Return value matches declared RETURNS
</success_criteria>
