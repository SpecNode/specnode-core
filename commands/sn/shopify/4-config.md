---
name: sn:shopify-config
cli: sn shopify config
version: 1.0.0
description: Generate Shopify theme configuration files — settings_schema.json, locale files, and settings_data.json
scope: PROJECT
argument-hint: "[--locales fr,de,ja]"
argument-instructions: |
  --locales accepts comma-separated locale codes for additional language files.
  If omitted, only en.default.json is generated.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Generate or regenerate the Shopify theme configuration layer — settings_schema.json
  with theme_info and setting groups, locale files for i18n, and settings_data.json
  with default presets — so the theme is properly configurable through the Shopify admin.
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
    "@specnode/references/shopify-theme-architecture.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: null
  FLAGS: [
    { flag: "--locales", description: "Comma-separated locale codes for additional language files (e.g., fr,de,ja)" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Locate theme config directory:
     ```bash
     ls config/settings_schema.json 2>/dev/null || ls */config/settings_schema.json 2>/dev/null
     ```
     If existing config found: ask user to overwrite or merge.
     If no config directory: create config/ and locales/ directories.

  2. Scan existing sections for translation keys:
     ```bash
     grep -rh "| t" sections/ snippets/ layout/ 2>/dev/null | sort -u
     ```
     Build translation key inventory from existing Liquid files.

  3. ASK_USER: Gather config details.
     - "Theme name and author for settings_schema.json theme_info?"
     - "What setting groups do you need?" (colors, typography, social media, layout, header, footer)

  4. Generate `config/settings_schema.json` per SHOP-7:
     - First entry: theme_info block with name, version, author, documentation_url
     - Subsequent entries: setting groups with typed inputs (per SHOP-4)

  5. Generate `config/settings_data.json`:
     - Default preset with sensible values for all settings

  6. Generate `locales/en.default.json` per SHOP-8:
     - Include all translation keys found in step 2
     - Add standard keys: general, header, footer, cart, product, collection, accessibility

  7. If --locales flag provided, for each locale code:
     - Generate `locales/{code}.json` with same key structure as en.default.json
     - Values set to empty strings (ready for translation)

  8. Display completion:
     ```
     ## Config Generated

     Files:
     - config/settings_schema.json ({group_count} setting groups)
     - config/settings_data.json (default preset)
     - locales/en.default.json ({key_count} keys)
     {additional locale files}

     → Edit settings in Shopify Admin > Online Store > Themes > Customize
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Theme config and locale files generated"
  ARTIFACTS: [
    "config/settings_schema.json",
    "config/settings_data.json",
    "locales/en.default.json"
  ]
  NEXT_PHASE_EXPECTATION: "Theme settings are visible and editable in the Shopify admin"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "settings_schema.json is valid JSON and starts with theme_info block",
    "settings_data.json is valid JSON with a default preset",
    "en.default.json follows {locale}.default.json naming pattern",
    "All translation keys referenced in sections exist in locale files",
    "Additional locale files have matching key structure"
  ]
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.12"
  COST_MODEL: "BEST_EXECUTION"
</budget>
