---
name: shopify-theme-architecture
version: 1.0.0
description: "Shopify Online Store 2.0 theme directory structure, section schemas, JSON templates, settings, and locales"
domain: shopify
authority: "Shopify OS 2.0 theme structure, section schema format, and settings architecture"
token-estimate: 1400
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "OS 2.0 directory structure (layout, templates, sections, snippets, assets, config, locales)",
    "Section schema format (settings, blocks, presets, default values)",
    "JSON templates and their relationship to sections",
    "Settings schema (settings_schema.json) and settings_data.json",
    "Locale file structure and naming conventions"
  ]
  DOES_NOT_COVER: [
    "Liquid syntax and coding patterns (see shopify-liquid-patterns reference)",
    "Shopify API or Storefront API usage",
    "Theme app extensions or Shopify CLI tooling"
  ]
  CONSULT_WHEN: "Generating or validating Shopify theme file structure, section schemas, or config files."
</scope>

## <rules>
  ### SHOP-1: Every theme MUST use the OS 2.0 directory structure with exactly these top-level directories — layout/, templates/, sections/, snippets/, assets/, config/, locales/
  **Rationale:** OS 2.0 is the current standard. Legacy themes without JSON templates cannot use the theme editor's drag-and-drop section reordering.

  ### SHOP-2: Templates MUST be JSON files (not Liquid) to enable section-based customization
  **Rationale:** JSON templates define which sections appear on a page. Liquid templates bypass the theme editor entirely and lock merchants out of visual customization.

  ### SHOP-3: Every section MUST include a {% schema %} block defining name, settings, blocks (if applicable), and presets
  **Rationale:** The schema block is what makes sections configurable in the theme editor. Without it, the section is static and uncustomizable.

  ### SHOP-4: Section settings MUST use Shopify's typed input system — text, richtext, image_picker, url, select, checkbox, range, color, font_picker
  **Rationale:** Using unsupported types causes silent failures in the theme editor. Only official input types render correctly.

  ### SHOP-5: Block types within sections MUST have unique type identifiers and limit declarations
  **Rationale:** Duplicate type names cause blocks to override each other. Missing limits allow merchants to add unlimited blocks, breaking layouts.

  ### SHOP-6: Layout files MUST include {{ content_for_header }} in <head> and {{ content_for_layout }} in <body>
  **Rationale:** content_for_header injects Shopify's required scripts (analytics, checkout). content_for_layout renders the page content. Missing either breaks the store.

  ### SHOP-7: Config settings_schema.json MUST begin with a theme_info block containing name, version, author, and documentation_url
  **Rationale:** Theme info is required for Theme Store submissions and displayed in the admin. Missing fields cause submission rejection.

  ### SHOP-8: Locale files MUST follow the {locale}.default.json naming pattern for the primary language
  **Rationale:** The .default suffix tells Shopify which language is the fallback. Without it, translation keys resolve to empty strings.

  ### SHOP-9: Section filenames MUST use kebab-case and match the section name in their schema
  **Rationale:** Mismatched filenames and schema names cause confusion in the theme editor and break JSON template references.

  ### SHOP-10: Presets in section schemas MUST include a name and sensible default settings values
  **Rationale:** Presets define how a section appears when first added via the theme editor. Missing presets mean the section shows with all fields empty.
</rules>

## <patterns>
  ### SHOP-PATTERN-1: Section File Structure
  **Trigger:** Creating a new section file.
  **Steps:**
  1. Create `sections/{section-name}.liquid` with HTML/Liquid markup at top.
  2. Add `{% schema %}` JSON block at bottom with: name, class, settings array, blocks array (if needed), presets array.
  3. Optionally add `{% stylesheet %}` and `{% javascript %}` blocks (or reference external assets).
  **Outcome:** A fully functional section that appears in the theme editor with configurable settings.

  ### SHOP-PATTERN-2: JSON Template Wiring
  **Trigger:** Adding a new page type or customizing template structure.
  **Steps:**
  1. Create `templates/{resource}.json` (e.g., `product.json`, `collection.json`).
  2. Define `sections` object with key-value pairs mapping section IDs to section types.
  3. Define `order` array listing section IDs in display sequence.
  **Outcome:** A template that renders sections in order and is fully editable in the theme editor.
</patterns>

## <examples>
  ### Example: Product Section Schema
  **Context:** Need a product section with image gallery and variant picker.
  **Action:** Per SHOP-3 and SHOP-4, create section with typed settings. Per SHOP-5, define block types with limits.
  **Result:**
  ```json
  {% schema %}
  {
    "name": "Product details",
    "settings": [
      { "type": "checkbox", "id": "show_vendor", "label": "Show vendor", "default": true }
    ],
    "blocks": [
      { "type": "gallery", "name": "Image gallery", "limit": 1 },
      { "type": "variant_picker", "name": "Variant picker", "limit": 1 }
    ],
    "presets": [{ "name": "Product details" }]
  }
  {% endschema %}
  ```
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/shopify/1-scaffold.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules SHOP-1 through SHOP-10 for generating correct theme structure"
    },
    {
      file: "commands/sn/shopify/2-section.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules SHOP-3 through SHOP-5, SHOP-9, SHOP-10 for section generation"
    },
    {
      file: "commands/sn/shopify/4-config.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules SHOP-7, SHOP-8 for config and locale generation"
    },
    {
      file: "commands/sn/shopify/5-validate.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules SHOP-1 through SHOP-10 for validation checks"
    },
    {
      file: "specnode/workflows/scaffold-shopify-theme.md",
      via: "<context_load> REFERENCES",
      uses: "Rules SHOP-1, SHOP-2, SHOP-6 for scaffold orchestration"
    }
  ]
</consumers>
