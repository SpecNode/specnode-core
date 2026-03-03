---
name: shopify-liquid-patterns
version: 1.0.0
description: "Liquid coding conventions for Shopify themes — render vs include, responsive images, i18n, accessibility, performance"
domain: shopify
authority: "Liquid template syntax best practices, tag usage, and coding standards for Shopify themes"
token-estimate: 1200
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "Liquid tag best practices (render vs include, capture, assign)",
    "Responsive image patterns (image_url, srcset, lazy loading)",
    "Internationalization with translation keys and locale filters",
    "Accessibility patterns in Liquid templates",
    "Performance optimization (preloading, critical CSS, script deferral)"
  ]
  DOES_NOT_COVER: [
    "Theme directory structure or section schemas (see shopify-theme-architecture reference)",
    "Shopify API or Ajax API usage",
    "JavaScript framework integration"
  ]
  CONSULT_WHEN: "Writing or reviewing Liquid template code within a Shopify theme."
</scope>

## <rules>
  ### LIQ-1: Use {% render %} instead of {% include %} for all snippet references
  **Rationale:** render creates an isolated scope preventing variable leakage between snippets. include shares scope and is deprecated in OS 2.0.

  ### LIQ-2: Always use image_url filter with width parameter for responsive images instead of img_url
  **Rationale:** image_url returns a CDN URL supporting on-the-fly resizing. img_url is legacy and generates fixed-size URLs that waste bandwidth on smaller screens.

  ### LIQ-3: Generate srcset attributes with at least 3 widths (200, 400, 800) for all product and content images
  **Rationale:** A single image size forces mobile users to download desktop-sized images. srcset lets the browser pick the optimal size.

  ### LIQ-4: All user-facing strings MUST use the t (translate) filter with keys from locale files
  **Rationale:** Hardcoded strings cannot be translated. Even English-only stores need locale keys for future multi-language support.

  ### LIQ-5: Add loading="lazy" to all images below the fold; use loading="eager" only for the first visible image
  **Rationale:** Lazy loading defers offscreen image requests, reducing initial page weight. Eager loading the hero image prevents layout shift.

  ### LIQ-6: Include aria-label or aria-labelledby on interactive elements (buttons, links, form inputs)
  **Rationale:** Screen readers cannot infer purpose from icons or visual context alone. Missing labels make the store unusable for visually impaired customers.

  ### LIQ-7: Use {% capture %} for complex string assembly instead of chaining append filters
  **Rationale:** Chained append creates intermediate string copies on each call. capture builds the string once and is more readable.

  ### LIQ-8: Defer non-critical JavaScript with {% javascript %} blocks or async/defer attributes on script tags
  **Rationale:** Render-blocking scripts delay Largest Contentful Paint. Shopify's Lighthouse scores drop below 50 with synchronous script loading.
</rules>

## <patterns>
  ### LIQ-PATTERN-1: Responsive Image Output
  **Trigger:** Rendering any product image, collection image, or content image.
  **Steps:**
  1. Use `{{ image | image_url: width: 800 }}` as the src fallback.
  2. Build srcset with widths 200, 400, 800, 1200 using `image_url` filter.
  3. Add `sizes` attribute matching the layout breakpoints.
  4. Set `loading="lazy"` (or `loading="eager"` for hero images per LIQ-5).
  5. Include `alt="{{ image.alt | escape }}"` for accessibility.
  **Outcome:** An image tag that loads the optimal size per viewport and is accessible.

  ### LIQ-PATTERN-2: Translation Key Usage
  **Trigger:** Outputting any user-facing text in a template.
  **Steps:**
  1. Define the key in `locales/en.default.json` under the appropriate namespace.
  2. Reference with `{{ 'namespace.key' | t }}` in the template.
  3. For parameterized strings, use `{{ 'cart.item_count' | t: count: cart.item_count }}`.
  **Outcome:** All text is translatable and centralized in locale files.
</patterns>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/shopify/1-scaffold.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules LIQ-1, LIQ-4 through LIQ-8 for generating correct Liquid code"
    },
    {
      file: "commands/sn/shopify/2-section.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules LIQ-1 through LIQ-8 for section Liquid code patterns"
    },
    {
      file: "commands/sn/shopify/3-component.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules LIQ-1, LIQ-4, LIQ-7 for snippet and template Liquid patterns"
    },
    {
      file: "commands/sn/shopify/5-validate.md",
      via: "<execution_context> REFERENCES",
      uses: "Rules LIQ-1 through LIQ-8 for validation checks"
    },
    {
      file: "specnode/workflows/scaffold-shopify-theme.md",
      via: "<context_load> REFERENCES",
      uses: "Patterns LIQ-PATTERN-1, LIQ-PATTERN-2 for code generation guidance"
    }
  ]
</consumers>
