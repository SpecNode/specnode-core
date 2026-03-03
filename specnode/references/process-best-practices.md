# Process Best Practices Reference

Reference document for the BestPracticeEngine catalog rules used in process mapping analysis.

## Rule Categories

### Error Handling
| Rule | Priority | Description |
|------|----------|-------------|
| ERR-01 | High | Routes without documented failure modes |
| ERR-02 | Critical | No global error handling middleware |
| ERR-03 | High | Cron jobs without failure handling |

### Security
| Rule | Priority | Description |
|------|----------|-------------|
| SEC-01 | Critical | No authentication detected |
| SEC-02 | High | No rate limiting detected |
| SEC-03 | Medium | No CORS configuration detected |
| SEC-04 | High | No input validation detected |

### Performance
| Rule | Priority | Description |
|------|----------|-------------|
| PERF-01 | Medium | High route count without grouping (>20 routes) |
| PERF-02 | Medium | No caching layer detected |
| PERF-03 | Low | Middleware chain too long |

### Observability
| Rule | Priority | Description |
|------|----------|-------------|
| OBS-01 | High | No structured logging detected |
| OBS-02 | Medium | No health check endpoint (/health, /healthz) |
| OBS-03 | Medium | No metrics/tracing (Prometheus, OpenTelemetry, etc.) |
| OBS-04 | Medium | Cron jobs without observability |

### Maintainability
| Rule | Priority | Description |
|------|----------|-------------|
| MAINT-01 | Medium | Single actor handles all nodes (>80%) |
| MAINT-02 | Low | No database migration files |
| MAINT-03 | Medium | No CI/CD pipeline configuration |
| MAINT-04 | Medium | Too many routes in one file (>10) |

### Structural Patterns
| Rule | Priority | Description |
|------|----------|-------------|
| PAT-01 | High | Bottleneck actor (>70% of nodes) |
| PAT-02 | High | Circular data flow detected |
| PAT-03 | Low | Decision point with single branch |
| PAT-04 | Medium | Orphan nodes (not connected to flows) |

## How Rules Work

Each rule is a deterministic predicate that takes a `ProcessMap` and returns zero or more `ProcessSuggestion` objects. Rules check node names, metadata counts, graph structure, and naming patterns.

The BestPracticeEngine runs in two passes:
1. **Catalog pass**: All non-PAT rules
2. **Pattern pass**: All PAT-prefixed structural rules

An optional third LLM inference pass can be enabled for domain-specific suggestions.

## Suggestion Lifecycle

```
pending → accepted   (user confirms and will implement)
pending → dismissed  (user decides not to apply)
```

Accepted/dismissed status is persisted in both the ProcessMap YAML and advisory SQLite.
