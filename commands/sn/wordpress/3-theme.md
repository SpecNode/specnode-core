---
name: sn:wordpress-theme
cli: sn wordpress theme
version: 1.0.0
description: Generate WordPress theme components — templates, template parts, Customizer sections, or block theme templates
scope: PROJECT
argument-hint: "--type template|parts|customizer|block-theme [template-name]"
argument-instructions: |
  --type is required: template, parts, customizer, or block-theme.
  Optional second argument is the specific template name (e.g., single, archive, page).
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Generate a specific WordPress theme component — a template file, template parts,
  Customizer sections, or FSE block templates — following the correct patterns for
  classic or block themes, so the user can extend their theme with properly structured files.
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
    "@specnode/references/wordpress-theme-architecture.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: null
  FLAGS: [
    { flag: "--type", description: "Component type: template, parts, customizer, or block-theme (required)" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS to extract --type and optional template name.
     If no --type: "Usage: `/sn:wordpress-theme --type template|parts|customizer|block-theme`" — exit.

  2. Detect existing theme:
     ```bash
     test -f style.css && grep -l "Theme Name:" style.css 2>/dev/null
     ```
     If no theme found: "No WordPress theme detected. Run `/sn:wordpress-scaffold --type theme` first." — exit.

  3. Detect theme type (classic vs block):
     ```bash
     test -f theme.json && echo "block" || echo "classic"
     ```

  4. BRANCH based on --type:

     **IF template:**
     - BRANCH by theme type:
       - Classic: Generate PHP template file per WPT-5, WPT-6:
         - get_header(), get_footer(), get_sidebar() calls
         - The Loop with proper template tags
         - Template-specific logic (single.php, archive.php, search.php, etc.)
         - i18n strings with text domain (per WPT-9)
       - Block: Generate HTML template in templates/ per WPT-8:
         - Block markup only (no PHP)
         - wp:template-part references for header/footer
         - wp:query-loop, wp:post-title, wp:post-content blocks

     **IF parts:**
     - BRANCH by theme type:
       - Classic: Generate template-parts/{name}.php with get_template_part() convention
       - Block: Generate parts/{name}.html with HTML block markup (per WPT-8)

     **IF customizer:**
     - Validate theme is classic (Customizer not used in block themes).
     - ASK_USER: "What Customizer sections?" (colors, layout, header, footer, hero)
     - Generate Customizer registration code for functions.php (per WPT-10):
       - customize_register hook
       - add_section, add_setting (with sanitize_callback), add_control
       - Transport: refresh or postMessage

     **IF block-theme:**
     - Validate theme has theme.json (per WPT-7).
     - ASK_USER: "What to generate?" (new template, template part, theme.json section)
     - Generate requested FSE component with HTML block markup (per WPT-8)

  5. Display completion:
     ```
     ## Theme Component Generated: {type}

     File: {path}
     Theme type: {classic | block}

     → Validate: `/sn:wordpress-validate`
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "New theme component file in the correct location"
  ARTIFACTS: [
    "{theme-slug}/{component-path}"
  ]
  NEXT_PHASE_EXPECTATION: "Component is loaded via WordPress template hierarchy or Site Editor"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "File exists in the correct directory for its type",
    "Classic templates use get_header/get_footer/get_sidebar (WPT-6)",
    "Block templates use only HTML block markup (WPT-8)",
    "Customizer settings have sanitize_callback (WPT-10)",
    "All strings use i18n functions with text domain (WPT-9)"
  ]
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.15"
  COST_MODEL: "BEST_EXECUTION"
</budget>
