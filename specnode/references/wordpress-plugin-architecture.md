---
name: wordpress-plugin-architecture
version: 1.0.0
description: "WordPress plugin structure, hooks, Settings API, REST API, custom post types, and security patterns"
domain: wordpress
authority: "WordPress plugin file structure, hook system, API patterns, and security best practices"
token-estimate: 1600
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Plugin directory structure and main file header",
    "Action and filter hook registration patterns",
    "Settings API, REST API, and Custom Post Type registration",
    "Security: nonces, capability checks, data sanitization and escaping",
    "Activation, deactivation, and uninstall hooks"
  ]
  DOES_NOT_COVER: [
    "WordPress theme development (see wordpress-theme-architecture reference)",
    "Gutenberg block development specifics",
    "WP-CLI command registration"
  ]
  CONSULT_WHEN: "Generating or validating WordPress plugin code, including hooks, APIs, and security patterns."
</scope>

## <rules>
  ### WPP-1: The main plugin file MUST include a valid plugin header comment with Plugin Name, Description, Version, Author, License, and Text Domain
  **Rationale:** WordPress reads the header to identify the plugin. Missing fields cause the plugin to not appear in the admin or fail activation.

  ### WPP-2: All hook callbacks MUST be registered in a central initialization function hooked to plugins_loaded or init
  **Rationale:** Scattered hook registration across files makes the plugin impossible to audit. Centralized init ensures predictable load order.

  ### WPP-3: Prefix all function names, class names, and global variables with the plugin slug to avoid namespace collisions
  **Rationale:** WordPress has no module isolation. Unprefixed names collide with other plugins and core, causing fatal errors.

  ### WPP-4: Use register_activation_hook and register_deactivation_hook for setup and teardown operations
  **Rationale:** These hooks run exactly once during lifecycle transitions. Putting setup code in init runs it on every request, wasting resources.

  ### WPP-5: Uninstall logic MUST live in uninstall.php (not a deactivation hook) and MUST delete all plugin data
  **Rationale:** Deactivation is temporary; uninstall is permanent. Deleting data on deactivation causes data loss when users temporarily disable plugins.

  ### WPP-6: All user input MUST be sanitized with sanitize_text_field, sanitize_email, absint, or wp_kses before storage
  **Rationale:** Unsanitized input enables stored XSS and SQL injection. WordPress provides purpose-built sanitization functions for every data type.

  ### WPP-7: All output MUST be escaped with esc_html, esc_attr, esc_url, or wp_kses_post at render time
  **Rationale:** Late escaping is the WordPress security model. Even trusted database values must be escaped at output to prevent XSS from compromised data.

  ### WPP-8: All form submissions MUST include a nonce field (wp_nonce_field) and verify it (wp_verify_nonce or check_admin_referer)
  **Rationale:** Nonces prevent CSRF attacks. Without verification, any site can submit forms to the WordPress admin on behalf of a logged-in user.

  ### WPP-9: All privileged operations MUST check capabilities with current_user_can before execution
  **Rationale:** Capability checks enforce WordPress's role system. Missing checks let subscribers perform admin actions.

  ### WPP-10: REST API endpoints MUST declare a permission_callback — never use __return_true for authenticated routes
  **Rationale:** WordPress 5.5+ requires permission_callback. Using __return_true exposes the endpoint to unauthenticated requests.

  ### WPP-11: Custom Post Types MUST set public, has_archive, show_in_rest, and supports arguments explicitly
  **Rationale:** CPT defaults are restrictive (not public, no archive, no REST). Omitting these arguments creates post types that are invisible in the admin or API.

  ### WPP-12: Database operations MUST use $wpdb->prepare for all queries with user-supplied values
  **Rationale:** Direct string interpolation in SQL enables injection. prepare uses parameterized queries that are immune to SQL injection.
</rules>

## <patterns>
  ### WPP-PATTERN-1: Plugin Bootstrap
  **Trigger:** Creating a new plugin from scratch.
  **Steps:**
  1. Create main file with header comment (WPP-1).
  2. Add `defined('ABSPATH') || exit;` guard at top.
  3. Define constants: `PLUGIN_VERSION`, `PLUGIN_DIR`, `PLUGIN_URL`.
  4. Require class autoloader or include files.
  5. Hook initialization to `plugins_loaded`.
  **Outcome:** A plugin that loads cleanly, is identifiable, and initializes at the correct time.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/wordpress/1-scaffold.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules WPP-1 through WPP-12 for generating correct plugin structure"
    },
    {
      file: "commands/sn/wordpress/2-plugin.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules WPP-2, WPP-3, WPP-6 through WPP-12 for plugin component generation"
    },
    {
      file: "commands/sn/wordpress/5-validate.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules WPP-1 through WPP-12 for validation checks"
    },
    {
      file: "specnode/workflows/scaffold-wordpress.md",
      via: "<context_load> REFERENCES",
      uses: "Rules WPP-1 through WPP-5, Pattern WPP-PATTERN-1 for scaffold orchestration"
    }
  ]
</consumers>
