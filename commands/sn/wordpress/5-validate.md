---
name: sn:wordpress-validate
cli: sn wordpress validate
version: 1.0.0
description: Validate WordPress code against WPP/WPT rules, WPCS patterns, security, and i18n completeness
scope: PROJECT
argument-hint: "[project-directory]"
argument-instructions: |
  Optional argument is the project directory path. If omitted, scans current directory
  for WordPress plugin or theme structure.
allowed-tools:
  - Read
  - Bash
  - Glob
  - Grep
---

## <intent>
  Audit an existing WordPress plugin or theme against all WPP-* and WPT-* rules,
  checking security patterns, coding standards, and i18n completeness — producing
  a structured PASS/WARN/FAIL report so the user knows exactly what needs fixing
  before deployment or submission to wordpress.org.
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
    "@specnode/references/wordpress-plugin-architecture.md",
    "@specnode/references/wordpress-theme-architecture.md"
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

  1. Locate project and determine type:
     - If $ARGUMENTS provides a path, use it.
     - Scan for plugin header (Plugin Name:) or theme header (Theme Name: in style.css).
     - If both found: ask user which to validate.
     - If neither found: "No WordPress project detected." — exit.
     - Detect block theme: check for theme.json.

  2. **Header validation** (WPP-1 / WPT-1):
     - Plugin: verify Plugin Name, Description, Version, Author, License, Text Domain.
     - Theme: verify Theme Name, Version, Description, Author, License, Text Domain in style.css.
     - Report missing fields.

  3. **Security checks — plugins** (WPP-6 through WPP-10, WPP-12):
     - Scan PHP files for:
       - $_POST/$_GET/$_REQUEST usage without sanitization (WPP-6): FAIL
       - echo/print without esc_html/esc_attr/esc_url/wp_kses_post (WPP-7): FAIL
       - Form submissions without wp_nonce_field/wp_verify_nonce (WPP-8): FAIL
       - Admin operations without current_user_can (WPP-9): WARN
       - REST routes without permission_callback (WPP-10): FAIL
       - $wpdb queries without $wpdb->prepare (WPP-12): FAIL

  4. **Structure checks — plugins** (WPP-2 through WPP-5):
     - Verify centralized hook registration (WPP-2).
     - Check all functions/classes are prefixed with slug (WPP-3).
     - Verify activation/deactivation hooks exist (WPP-4).
     - Verify uninstall.php exists and checks defined('WP_UNINSTALL_PLUGIN') (WPP-5).

  5. **Structure checks — themes** (WPT-2 through WPT-8):
     - Classic themes:
       - wp_enqueue_style/wp_enqueue_script usage (WPT-2): check for hardcoded tags.
       - register_nav_menus in after_setup_theme (WPT-3).
       - add_theme_support calls (WPT-4).
       - index.php exists (WPT-5).
       - Templates use get_header/get_footer/get_sidebar (WPT-6).
     - Block themes:
       - theme.json exists and is valid JSON (WPT-7).
       - Templates in templates/ are HTML only (WPT-8).

  6. **i18n checks** (WPP-3 text domain / WPT-9):
     - Scan for hardcoded user-facing strings not wrapped in __(), _e(), esc_html__(), etc.
     - Verify text domain matches declared text domain in header.
     - Check for missing text domain argument in i18n functions.

  7. **Customizer checks — themes** (WPT-10):
     - If Customizer code exists: verify all settings have sanitize_callback.

  8. Generate report:
     ```
     ## WordPress Validation Report

     Project: {name}
     Type: {plugin | classic-theme | block-theme}
     Date: {date}

     ### Summary
     PASS: {count} | WARN: {count} | FAIL: {count}

     ### Security
     {per-rule results with file:line citations}

     ### Structure
     {per-rule results}

     ### Internationalization
     {per-rule results}

     ### Recommendations
     {prioritized fix list — FAIL items first, then WARN}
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
    "Every applicable WPP-* rule was checked (for plugins)",
    "Every applicable WPT-* rule was checked (for themes)",
    "Security checks include file:line citations for every finding",
    "Report includes per-rule PASS/WARN/FAIL status",
    "i18n check covers all PHP files in the project"
  ]
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.25"
  COST_MODEL: "BEST_REASONING"
</budget>
