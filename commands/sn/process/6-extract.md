---
name: sn:process-extract
cli: sn process extract
version: 1.0.0
description: Auto-extract processes from a codebase
scope: PROJECT
argument-hint: "[--path <dir>] [--framework <name>] [--output yaml|md|json|all] [--name <name>]"
argument-instructions: |
  --path specifies the codebase directory (default: cwd).
  --framework forces a specific framework (skip auto-detection).
  --output selects output format (yaml, md, json, all). Default: yaml.
  --name sets the process map name (default: derived from directory).
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
---

## <intent>
  Automatically extract processes from code using AST analysis:
  1. Resolve source (local path)
  2. Framework auto-detection (Express, NestJS, Next.js, etc.)
  3. AST extraction (routes, handlers, events, cron, middleware, migrations, CI/CD)
  4. Build ProcessMap from extraction results
  5. Run best practice analysis (catalog + pattern rules)
  6. Output artifacts (YAML, Markdown with Mermaid, JSON)
</intent>

## <capability>
  ROLE: CODE_ANALYZER
  SUITABILITY: BEST_BALANCED
</capability>

## <rules>
  - MUST validate path exists before extraction
  - Auto-detect framework unless --framework is specified
  - Extract using TypeScript AST (ts.createSourceFile)
  - Build ProcessMap with actors, triggers, nodes from extraction
  - Run BestPracticeEngine with deterministic catalog + pattern passes
  - Output in requested format(s)
  - Advisory SQLite recording (do not fail if DB unavailable)
</rules>
