---
name: scaffold-wordpress
version: 1.0.0
description: "Orchestrates full WordPress plugin or theme scaffolding from requirements through validation"
triggered-by: sn:wordpress-scaffold
pulse: true
budget-sensitivity: standard
agents: []
---

## <purpose>
  Generate a complete, standards-compliant WordPress plugin or theme from a set of requirements. This workflow handles the three project types (plugin, classic theme, block theme) with shared requirements gathering and validation phases but type-specific generation. Without this workflow, WordPress scaffolding would produce inconsistent or insecure code.
</purpose>

## <contract>
  RECEIVES: {
    arguments: "$ARGUMENTS (project name, validated by command)",
    flags: [
      "--type: plugin | theme (required)",
      "--block-theme: generate FSE block theme instead of classic (only with --type theme)",
      "--features: comma-separated feature list (e.g., rest-api,cpt,admin-page,cron)"
    ],
    state: "current working directory",
    context: [],
    inheritance: "constraint chain from calling command's <inheritance>"
  }

  RETURNS: {
    success: "COMPLETED(file_count, type)",
    failure: "FAILED(phase, reason)",
    drift: "DRIFT_DETECTED(intent_delta, details)",
    partial: "NEEDS_INPUT(question)"
  }

  PRODUCES: [
    "{project-name}/ (complete plugin or theme directory)"
  ]
</contract>

## <context_load>
  PROJECT:    []
  PHASE:      []
  REFERENCES: [
    "@specnode/references/wordpress-plugin-architecture.md",
    "@specnode/references/wordpress-theme-architecture.md"
  ]
  AGENTS:     []
</context_load>

## <process>
  ### Phase A — Requirements Gathering
  <!-- Condition: always -->

  1. ASK_USER: Determine project type and features.
     Questions:
     - Type: "Plugin or theme?" (if not specified via --type flag)
     - For plugins: "Which components?" (admin page, REST API, custom post types, cron jobs, shortcodes, widgets)
     - For themes: "Classic PHP or block theme?" (if --block-theme not specified)
     - For themes: "Which features?" (custom header, custom background, Customizer sections, widget areas)
     - Text domain: confirm slug matches project name
     DECISION_JOURNAL: Record type selection and feature choices.
     OPTIONS: [
       "Proceed" → continue with selections,
       "Cancel" → RETURN FAILED(requirements, "User cancelled")
     ]

  2. BRANCH:
     - IF type = "plugin": proceed to Phase B-Plugin.
     - IF type = "theme" AND --block-theme: proceed to Phase B-BlockTheme.
     - IF type = "theme" AND NOT --block-theme: proceed to Phase B-ClassicTheme.

  ### Phase B-Plugin — Plugin Structure Generation
  <!-- Condition: if type = "plugin" -->
  <context_filter>
    CARRY_FORWARD: "Project name, slug, feature list, text domain"
    DISCARD: "Raw user interaction logs"
  </context_filter>

  3. WRITE: **Wave 1 — Core files** per WPP-PATTERN-1:
     - `{slug}/{slug}.php` — main plugin file with header (WPP-1), ABSPATH guard, constants, init hook (WPP-2)
     - `{slug}/uninstall.php` — data cleanup per WPP-5
     - `{slug}/includes/class-{slug}.php` — main plugin class
     - `{slug}/includes/class-{slug}-loader.php` — hook registration class

  4. WRITE: **Wave 2 — Feature files** (based on selections):
     - IF admin-page: `{slug}/admin/class-{slug}-admin.php` with Settings API, nonces (WPP-8), capability checks (WPP-9)
     - IF rest-api: `{slug}/includes/class-{slug}-rest.php` with permission_callback (WPP-10), sanitization (WPP-6)
     - IF cpt: `{slug}/includes/class-{slug}-post-types.php` with register_post_type (WPP-11)
     - IF cron: `{slug}/includes/class-{slug}-cron.php` with wp_schedule_event hooks

  5. WRITE: **Wave 3 — Public and assets**:
     - `{slug}/public/class-{slug}-public.php` — front-end hooks
     - `{slug}/admin/css/{slug}-admin.css` — admin styles
     - `{slug}/admin/js/{slug}-admin.js` — admin scripts
     - `{slug}/public/css/{slug}-public.css` — front styles
     - `{slug}/public/js/{slug}-public.js` — front scripts
     - `{slug}/languages/{slug}.pot` — translation template

  ### Phase B-ClassicTheme — Classic Theme Generation
  <!-- Condition: if type = "theme" AND NOT --block-theme -->
  <context_filter>
    CARRY_FORWARD: "Project name, slug, feature list, text domain"
    DISCARD: "Raw user interaction logs"
  </context_filter>

  6. WRITE: **Wave 1 — Core files** per WPT-PATTERN-1:
     - `{slug}/style.css` — theme header (WPT-1)
     - `{slug}/functions.php` — enqueue (WPT-2), menus (WPT-3), theme supports (WPT-4)
     - `{slug}/index.php` — fallback template (WPT-5) with get_header/get_footer (WPT-6)

  7. WRITE: **Wave 2 — Template hierarchy**:
     - `{slug}/header.php` with wp_head()
     - `{slug}/footer.php` with wp_footer()
     - `{slug}/sidebar.php` with dynamic_sidebar()
     - `{slug}/single.php`, `{slug}/page.php`, `{slug}/archive.php`
     - `{slug}/search.php`, `{slug}/404.php`

  8. WRITE: **Wave 3 — Template parts and features**:
     - `{slug}/template-parts/content.php`, `{slug}/template-parts/content-page.php`
     - IF customizer: Customizer sections in functions.php (WPT-10)
     - IF custom-header/custom-background: add_theme_support calls
     - `{slug}/languages/{slug}.pot`

  ### Phase B-BlockTheme — Block Theme Generation
  <!-- Condition: if type = "theme" AND --block-theme -->
  <context_filter>
    CARRY_FORWARD: "Project name, slug, feature list, text domain"
    DISCARD: "Raw user interaction logs"
  </context_filter>

  9. WRITE: **Wave 1 — Core files** per WPT-PATTERN-2:
     - `{slug}/style.css` — theme header (WPT-1)
     - `{slug}/theme.json` — settings and styles (WPT-7)
     - `{slug}/functions.php` — minimal (enqueue + text domain)

  10. WRITE: **Wave 2 — Templates and parts** (HTML block markup per WPT-8):
      - `{slug}/templates/index.html`
      - `{slug}/templates/single.html`
      - `{slug}/templates/page.html`
      - `{slug}/templates/archive.html`
      - `{slug}/templates/404.html`
      - `{slug}/parts/header.html`
      - `{slug}/parts/footer.html`

  ### Phase C — Validation
  <!-- Condition: always -->
  <context_filter>
    CARRY_FORWARD: "File manifest, project type, error list"
    DISCARD: "Generated file contents (already on disk)"
  </context_filter>

  11. VALIDATE: Check all generated files against applicable rules:
      - For plugins: WPP-1 through WPP-12 (header, hooks, prefixing, security)
      - For classic themes: WPT-1 through WPT-6, WPT-9, WPT-10
      - For block themes: WPT-1, WPT-7, WPT-8, WPT-9
      - All strings use i18n functions (WPP-3 prefixing / WPT-9)
      - All output escaped (WPP-7)
      - IF issues found: fix inline and log corrections.

  12. WRITE: Project README with setup instructions and file manifest.

  13. RETURN COMPLETED(file_count, type)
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
    trigger: "Code generation produces invalid PHP or JSON",
    action: "Attempt auto-fix. If unfixable: RETURN FAILED(generation, details)",
    rollback: "Delete incomplete files from current wave"
  }

  PHASE_C_FAILURE: {
    trigger: "Validation finds unfixable security or structural issues",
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
  - [ ] All files for the selected type exist and are non-empty
  - [ ] Plugin header or theme style.css header is valid
  - [ ] All user input is sanitized (WPP-6) and output escaped (WPP-7)
  - [ ] All forms have nonce protection (WPP-8)
  - [ ] All privileged operations check capabilities (WPP-9)
  - [ ] Block theme templates use only HTML block markup (WPT-8)
  - [ ] All strings use i18n functions with correct text domain
  - [ ] Return value matches declared RETURNS
</success_criteria>
