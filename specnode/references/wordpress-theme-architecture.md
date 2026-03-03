---
name: wordpress-theme-architecture
version: 1.0.0
description: "WordPress theme template hierarchy, functions.php, Customizer API, block themes, and theme.json"
domain: wordpress
authority: "WordPress theme file structure, template hierarchy, Customizer, and Full Site Editing (FSE) block theme patterns"
token-estimate: 1400
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Template hierarchy (index.php through singular.php, archive.php, search.php)",
    "functions.php patterns (enqueue, menus, sidebars, theme support)",
    "Customizer API sections, settings, and controls",
    "Block theme structure (theme.json, block templates, template parts)",
    "style.css header requirements"
  ]
  DOES_NOT_COVER: [
    "WordPress plugin development (see wordpress-plugin-architecture reference)",
    "Gutenberg block creation (handled by wordpress-block command)",
    "Child theme specifics beyond basic structure"
  ]
  CONSULT_WHEN: "Generating or validating WordPress theme files, whether classic PHP themes or FSE block themes."
</scope>

## <rules>
  ### WPT-1: style.css MUST include a valid theme header comment with Theme Name, Version, Description, Author, License, and Text Domain
  **Rationale:** WordPress identifies themes by the style.css header. Missing required fields prevent theme activation.

  ### WPT-2: functions.php MUST use wp_enqueue_style and wp_enqueue_script hooked to wp_enqueue_scripts — never hardcode link/script tags
  **Rationale:** The enqueue system handles dependencies, versioning, and deduplication. Hardcoded tags bypass these and cause load-order bugs.

  ### WPT-3: Register navigation menus with register_nav_menus in an after_setup_theme hook
  **Rationale:** after_setup_theme fires after the theme is loaded but before init. Registering later causes menus to not appear in the Customizer.

  ### WPT-4: Declare theme support features (title-tag, post-thumbnails, html5, custom-logo) in after_setup_theme
  **Rationale:** Theme supports must be declared early so WordPress can configure itself accordingly. Late declaration causes features to silently not work.

  ### WPT-5: Classic themes MUST include index.php as the ultimate fallback template
  **Rationale:** The template hierarchy always falls back to index.php. A theme without it causes a fatal error when no more specific template matches.

  ### WPT-6: Template files MUST call get_header(), get_footer(), and get_sidebar() instead of including files directly
  **Rationale:** These functions fire hooks that plugins depend on (wp_head, wp_footer). Direct includes skip those hooks and break plugin compatibility.

  ### WPT-7: Block themes MUST include a theme.json file defining settings (colors, typography, spacing) and styles
  **Rationale:** theme.json is the configuration layer for FSE. Without it, the block editor uses WordPress defaults and the theme has no design control.

  ### WPT-8: Block theme templates MUST live in templates/ and template parts in parts/ — using only HTML with block markup
  **Rationale:** FSE templates are HTML files parsed by the block parser, not PHP. Using PHP in FSE templates causes them to be ignored by the Site Editor.

  ### WPT-9: All translatable strings in theme PHP files MUST use __(), _e(), or esc_html__() with the theme's text domain
  **Rationale:** Missing text domain arguments cause strings to be untranslatable even when the base function is correct.

  ### WPT-10: Customizer sections MUST use the customize_register hook and sanitize all settings with appropriate sanitize_callback
  **Rationale:** Unsanitized Customizer settings are a stored XSS vector. WordPress does not auto-sanitize Customizer values.
</rules>

## <patterns>
  ### WPT-PATTERN-1: Classic Theme Bootstrap
  **Trigger:** Creating a new classic PHP theme.
  **Steps:**
  1. Create `style.css` with theme header (WPT-1).
  2. Create `functions.php` with enqueue hooks (WPT-2), menu registration (WPT-3), and theme supports (WPT-4).
  3. Create `index.php` as fallback template (WPT-5) calling get_header/get_footer (WPT-6).
  4. Create `header.php`, `footer.php`, `sidebar.php` with wp_head/wp_footer hooks.
  5. Add specific templates: `single.php`, `page.php`, `archive.php`, `search.php`, `404.php`.
  **Outcome:** A complete classic theme skeleton with correct hook integration.

  ### WPT-PATTERN-2: Block Theme Bootstrap
  **Trigger:** Creating a new FSE block theme.
  **Steps:**
  1. Create `style.css` with theme header (WPT-1).
  2. Create `theme.json` with version 2, settings (colors, typography, spacing), and styles (WPT-7).
  3. Create `templates/index.html` with block markup (WPT-8).
  4. Create `parts/header.html` and `parts/footer.html` as template parts (WPT-8).
  5. Create `functions.php` with minimal setup (enqueue styles, text domain loading).
  **Outcome:** A complete block theme skeleton compatible with the Site Editor.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/wordpress/1-scaffold.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules WPT-1 through WPT-10 for generating correct theme structure"
    },
    {
      file: "commands/sn/wordpress/3-theme.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules WPT-1 through WPT-10, Patterns WPT-PATTERN-1 and WPT-PATTERN-2 for theme component generation"
    },
    {
      file: "commands/sn/wordpress/5-validate.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules WPT-1 through WPT-10 for validation checks"
    },
    {
      file: "specnode/workflows/scaffold-wordpress.md",
      via: "<context_load> REFERENCES",
      uses: "Patterns WPT-PATTERN-1 and WPT-PATTERN-2 for scaffold orchestration"
    }
  ]
</consumers>
