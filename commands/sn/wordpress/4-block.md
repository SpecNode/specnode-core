---
name: sn:wordpress-block
cli: sn wordpress block
version: 1.0.0
description: Generate a Gutenberg block — block.json, edit.js, save.js, styles, and optional server-side render
scope: PROJECT
argument-hint: "<block-name> [--dynamic] [--inner-blocks]"
argument-instructions: |
  First argument is the block name (kebab-case).
  --dynamic generates a server-rendered block with render.php instead of save.js.
  --inner-blocks enables InnerBlocks support for nested block content.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Generate a complete Gutenberg block with all required files — block.json registration,
  editor component (edit.js), save component or server-side render, and stylesheets —
  so the user has a functional custom block ready for the WordPress block editor.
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
    { flag: "--dynamic", description: "Generate server-rendered block with render.php instead of save.js" },
    { flag: "--inner-blocks", description: "Enable InnerBlocks support for nested block content" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps

  1. Parse $ARGUMENTS to extract block name, --dynamic, and --inner-blocks flags.
     If no block name: "Usage: `/sn:wordpress-block <name> [--dynamic] [--inner-blocks]`" — exit.

  2. Detect existing plugin or theme for block registration:
     ```bash
     find . -name "*.php" -maxdepth 2 -exec grep -l "Plugin Name:\|Theme Name:" {} \; 2>/dev/null
     ```
     Extract namespace (plugin slug or theme slug) for block registration.
     If none found: ask user for namespace or suggest running scaffold first.

  3. Derive block identifiers:
     - Full name: `{namespace}/{block-name}` (e.g., `my-plugin/hero-banner`)
     - Directory: `src/blocks/{block-name}/` (or `blocks/{block-name}/`)

  4. ASK_USER: Gather block details.
     - "What does this block display?" (brief description)
     - "What attributes should be editable?" (heading, content, image, color, alignment)
     - "What category?" (text, media, design, widgets, embed)

  5. Generate `block.json`:
     - $schema, apiVersion 3, name, title, category, description
     - icon, attributes with types and defaults
     - supports (align, color, typography, spacing as applicable)
     - editorScript, editorStyle, style, viewScript references
     - If --dynamic: add render property pointing to render.php
     - If --inner-blocks: add "supports": { "innerBlocks": true }

  6. Generate `edit.js`:
     - Import useBlockProps, InspectorControls, RichText (as needed)
     - Import InnerBlocks if --inner-blocks flag
     - Block edit function with:
       - useBlockProps() for wrapper
       - InspectorControls for sidebar settings
       - RichText or other edit controls for content
       - InnerBlocks component with allowedBlocks if --inner-blocks

  7. BRANCH on --dynamic:
     **IF --dynamic:**
     - Generate `render.php`:
       - Receive $attributes and $content parameters
       - Output escaped HTML (per WPP-7)
       - Use esc_html, esc_attr, wp_kses_post for output
     - Generate `save.js` returning null (or InnerBlocks.Content if --inner-blocks)

     **ELSE:**
     - Generate `save.js`:
       - Import useBlockProps.save, RichText.Content
       - Return static HTML with saved attributes
       - If --inner-blocks: include InnerBlocks.Content

  8. Generate stylesheets:
     - `style.scss` — front-end + editor styles
     - `editor.scss` — editor-only styles

  9. Register block in parent plugin/theme:
     - Add `register_block_type(__DIR__ . '/blocks/{block-name}')` call
     - Or add to existing block registration array

  10. Display completion:
      ```
      ## Gutenberg Block Generated: {namespace}/{block-name}

      Files:
      - {path}/block.json
      - {path}/edit.js
      - {path}/{save.js | render.php}
      - {path}/style.scss
      - {path}/editor.scss

      Type: {static | dynamic}
      Inner Blocks: {yes | no}

      → Build: `npm run build` (or `wp-scripts build`)
      → Validate: `/sn:wordpress-validate`
      ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Complete Gutenberg block ready for build and use"
  ARTIFACTS: [
    "{path}/block.json",
    "{path}/edit.js",
    "{path}/save.js or {path}/render.php",
    "{path}/style.scss",
    "{path}/editor.scss"
  ]
  NEXT_PHASE_EXPECTATION: "Block appears in the block inserter after building and activating the plugin/theme"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "block.json is valid JSON with apiVersion, name, title, and category",
    "edit.js uses useBlockProps and proper React patterns",
    "save.js returns valid static markup (or null for dynamic blocks)",
    "render.php escapes all output (WPP-7) if --dynamic",
    "Block is registered in parent plugin/theme",
    "InnerBlocks properly configured if --inner-blocks flag used"
  ]
  ON_FAIL: "ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.20"
  COST_MODEL: "BEST_EXECUTION"
</budget>
