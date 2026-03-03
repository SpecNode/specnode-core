---
name: sn:wordpress-plugin
cli: sn wordpress plugin
version: 1.0.0
description: Generate WordPress plugin components — hooks, admin pages, REST endpoints, CPTs, cron jobs
scope: PROJECT
argument-hint: "--type hooks|admin|rest|cpt|cron [component-name]"
argument-instructions: |
  --type is required: hooks, admin, rest, cpt, or cron.
  Optional second argument is the component name (e.g., endpoint path for rest, post type slug for cpt).
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Generate a specific WordPress plugin component — a hook registration file, admin
  settings page, REST API endpoint, Custom Post Type, or cron job — with correct
  security patterns (nonces, sanitization, escaping, capability checks) so the user
  can extend their plugin without writing boilerplate.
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
    "@specnode/references/wordpress-plugin-architecture.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: null
  FLAGS: [
    { flag: "--type", description: "Component type: hooks, admin, rest, cpt, or cron (required)" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS to extract --type and optional component name.
     If no --type: "Usage: `/sn:wordpress-plugin --type hooks|admin|rest|cpt|cron`" — exit.

  2. Detect existing plugin structure:
     ```bash
     find . -name "*.php" -maxdepth 2 -exec grep -l "Plugin Name:" {} \; 2>/dev/null
     ```
     Extract plugin slug and text domain from main file.
     If no plugin found: "No WordPress plugin detected. Run `/sn:wordpress-scaffold --type plugin` first." — exit.

  3. BRANCH based on --type:

     **IF hooks:**
     - ASK_USER: "What hooks do you need?" (action hooks, filter hooks, or both)
     - Generate hook registration class with add_action/add_filter calls (per WPP-2)
     - Prefix all function names with plugin slug (per WPP-3)

     **IF admin:**
     - ASK_USER: "What admin page type?" (top-level menu, submenu, settings page)
     - Generate admin class with:
       - add_menu_page or add_submenu_page registration
       - Settings API integration (register_setting, add_settings_section, add_settings_field)
       - Form with wp_nonce_field (per WPP-8)
       - Capability check in callback (per WPP-9)
       - Sanitization callbacks (per WPP-6)
       - Escaped output (per WPP-7)

     **IF rest:**
     - ASK_USER: "Endpoint path and methods?" (e.g., /wp-json/plugin/v1/items, GET+POST)
     - Generate REST controller class with:
       - register_rest_route calls
       - permission_callback (per WPP-10) — never __return_true
       - sanitize_callback and validate_callback for params
       - Sanitized input (per WPP-6) and escaped output (per WPP-7)

     **IF cpt:**
     - ASK_USER: "Post type name and features?" (title, editor, thumbnail, custom fields)
     - Generate CPT registration with:
       - register_post_type with explicit args (per WPP-11)
       - Labels array with i18n (per WPP-3)
       - show_in_rest: true for Gutenberg support
       - Custom meta boxes if needed

     **IF cron:**
     - ASK_USER: "Schedule and task description?" (hourly, daily, weekly + what it does)
     - Generate cron class with:
       - wp_schedule_event in activation hook (per WPP-4)
       - wp_clear_scheduled_hook in deactivation hook
       - Callback function with error handling

  4. Integrate component into existing plugin:
     - Add require/include in main plugin file
     - Register hooks in the loader class

  5. Display completion:
     ```
     ## Plugin Component Generated: {type}

     File: {path}
     Integrated: {main-plugin-file}

     → Validate: `/sn:wordpress-validate`
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "New plugin component integrated into existing plugin"
  ARTIFACTS: [
    "{plugin-slug}/includes/class-{slug}-{type}.php"
  ]
  NEXT_PHASE_EXPECTATION: "Component is loaded and functional when plugin is activated"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Component file exists and is valid PHP",
    "All function/class names prefixed with plugin slug (WPP-3)",
    "Admin forms have nonce protection (WPP-8)",
    "REST endpoints have permission_callback (WPP-10)",
    "All input sanitized (WPP-6) and output escaped (WPP-7)",
    "Capability checks present on privileged operations (WPP-9)",
    "Component is required/included from main plugin file"
  ]
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.18"
  COST_MODEL: "BEST_EXECUTION"
</budget>
