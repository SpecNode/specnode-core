---
name: sn:process-extract
description: Auto-extract processes from a codebase using AST analysis
---

# sn:process-extract

Automatically extract all processes from a codebase using framework-specific AST analysis.

## Usage

```
/sn:process-extract [--path <dir>] [--framework <name>] [--output yaml|md|json|all] [--name <name>]
```

## What It Extracts

- **Routes**: HTTP endpoints (Express, Fastify, NestJS decorators, Next.js file-based)
- **Event Handlers**: EventEmitter.on(), addEventListener()
- **Cron Jobs**: cron.schedule(), scheduled tasks
- **Middleware**: app.use(), router.use() chains
- **Migrations**: SQL/TS/JS migration files from common directories
- **CI/CD Pipelines**: GitHub Actions, GitLab CI, Jenkins, CircleCI, Azure

## Supported Frameworks

Express, Fastify, NestJS, Next.js, Koa, Hapi, Django, Flask, FastAPI, Spring, Gin, Fiber, Rails

## Output Formats

| Format | Description |
|--------|-------------|
| `yaml` | ProcessMap YAML (default) |
| `md` | Markdown with Mermaid diagrams |
| `json` | Raw JSON |
| `all` | All three formats |

## Instructions

Run `sn process extract` to start. The command delegates to `src/cli/commands/process.ts` registerExtract().
