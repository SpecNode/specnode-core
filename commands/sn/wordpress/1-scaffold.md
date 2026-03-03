---
name: sn:wordpress-scaffold
cli: sn wordpress scaffold
version: 1.0.0
description: Generate a complete WordPress plugin or theme scaffold
scope: PROJECT
argument-hint: "<project-name> --type plugin|theme [--block-theme] [--features rest-api,cpt]"
argument-instructions: |
  First argument is the project name (kebab-case, used as directory and slug).
  --type is required: plugin or theme.
  --block-theme generates an FSE block theme (only valid with --type theme).
  --features accepts comma-separated feature names.
allowed-tools:
  - Read
  - Write
  - Bash
  - AskUserQuestion
---

## <intent>
  Generate a complete, standards-compliant WordPress plugin or theme directory with
  all required files — main entry point, class structure, security patterns, i18n,
  and feature-specific components — so the user has a working WordPress project that
  follows WPCS and can be immediately activated.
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
  WORKFLOWS: [
    "@specnode/workflows/scaffold-wordpress.md"
  ]
  TEMPLATES: []
  REFERENCES: [
    "@specnode/references/wordpress-plugin-architecture.md",
    "@specnode/references/wordpress-theme-architecture.md"
  ]
</execution_context>

## <context>
  ARGUMENTS: $ARGUMENTS
  STATE: null
  FLAGS: [
    { flag: "--type", description: "Project type: plugin or theme (required)" },
    { flag: "--block-theme", description: "Generate FSE block theme instead of classic PHP theme" },
    { flag: "--features", description: "Comma-separated feature list to include" }
  ]
</context>

## <state>
  CCT: $CURRENT_COMPRESSED_CONTEXT_TOKEN
  RUN_ID: $RUN_ID
</state>

## <logic>
  ### Frozen Steps — Validation

  1. Parse $ARGUMENTS to extract project name, --type, --block-theme, and --features.
     If no project name: "Usage: `/sn:wordpress-scaffold <name> --type plugin|theme`" — exit.
     If no --type flag: "The --type flag is required. Choose: plugin or theme." — exit.
     If --block-theme used without --type theme: "The --block-theme flag requires --type theme." — exit.

  2. Validate project name is kebab-case. Derive slug (underscores for PHP: my_plugin).
     Check directory does not already exist:
     ```bash
     test -d "$PROJECT_NAME" && echo "exists" || echo "available"
     ```
     If exists: ask user to overwrite or choose a different name.

  3. Parse --features flag. Valid features by type:
     - Plugin: admin-page, rest-api, cpt, cron, shortcodes, widgets
     - Theme: custom-header, custom-background, customizer, widget-areas

  ### Workflow Delegation

  4. DELEGATE: @specnode/workflows/scaffold-wordpress.md
     <!-- Workflow handles:
          Phase A — Requirements: confirm type, gather features
          Phase B — Generation (branched by type):
            Plugin: main file, class structure, admin, public, assets, uninstall
            Classic Theme: style.css, functions.php, template hierarchy, parts
            Block Theme: style.css, theme.json, HTML templates, parts
          Phase C — Validation: check against WPP-*/WPT-* rules
          Returns: COMPLETED | FAILED -->

  ### Frozen Steps — Post-Workflow

  5. If `FAILED`: display error details — exit.

  6. Display completion summary:
     ```
     ## WordPress {Type} Generated: {project-name}

     Files: {file_count}
     Type: {plugin | classic-theme | block-theme}
     Features: {feature_list}

     Directory: ./{project-name}/

     → Add plugin component: `/sn:wordpress-plugin --type hooks`
     → Add theme component: `/sn:wordpress-theme --type template single`
     → Add Gutenberg block: `/sn:wordpress-block hero`
     → Validate: `/sn:wordpress-validate`
     ```
</logic>

## <contract_out>
  PRODUCED_STATE: "Complete WordPress plugin or theme directory"
  ARTIFACTS: [
    "{project-name}/ (complete plugin or theme directory with all generated files)"
  ]
  NEXT_PHASE_EXPECTATION: "User can activate the plugin/theme in WordPress immediately"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.9
  VALIDATION: [
    "Project directory exists with correct structure for its type",
    "Plugin header or style.css theme header is valid and complete",
    "All user input is sanitized (WPP-6) and output escaped (WPP-7)",
    "All forms have nonce protection (WPP-8)",
    "All privileged operations check capabilities (WPP-9)",
    "All strings use i18n functions with correct text domain",
    "Block theme templates use HTML block markup only (WPT-8, if applicable)"
  ]
  ON_FAIL: "RETRY(max=1) | ESCALATE_TO_USER"
</gate>

## <budget>
  ESTIMATED_COST: "$0.60"
  COST_MODEL: "BEST_EXECUTION"
</budget>
