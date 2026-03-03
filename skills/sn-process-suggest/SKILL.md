---
name: sn:process-suggest
description: View and manage best practice suggestions for a process map
---

# sn:process-suggest

View, filter, accept, or dismiss best practice suggestions attached to a process map.

## Usage

```
/sn:process-suggest <name> [--category <cat>] [--min-priority <level>] [--accept <id>] [--dismiss <id>] [--json]
```

## Categories

- `error-handling` — Missing error handlers, global error middleware
- `performance` — Route grouping, caching, middleware chains
- `security` — Authentication, rate limiting, CORS, input validation
- `observability` — Logging, health checks, metrics/tracing
- `maintainability` — Actor distribution, migrations, CI/CD, route splitting

## Priority Levels

`critical` > `high` > `medium` > `low`

## Actions

- **View**: `sn process suggest my-api`
- **Filter**: `sn process suggest my-api --category security --min-priority high`
- **Accept**: `sn process suggest my-api --accept sug-3`
- **Dismiss**: `sn process suggest my-api --dismiss sug-5`

## Instructions

Run `sn process suggest <name>` to view suggestions. The command delegates to `src/cli/commands/process.ts` registerSuggest().
