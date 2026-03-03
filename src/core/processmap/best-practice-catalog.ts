/**
 * Best Practice Catalog — Deterministic rule set for process map analysis.
 *
 * Each rule is a pure predicate returning 0+ ProcessSuggestions.
 * Categories: error-handling, performance, security, observability, maintainability.
 */

import type { CatalogRule, ProcessMap, ProcessSuggestion } from './types.js';

let suggestionCounter = 0;

function makeSuggestion(
  ruleId: string,
  category: ProcessSuggestion['category'],
  priority: ProcessSuggestion['priority'],
  title: string,
  description: string,
  affectedNodes: string[]
): ProcessSuggestion {
  return {
    id: `sug-${++suggestionCounter}`,
    rule_id: ruleId,
    category,
    priority,
    title,
    description,
    affected_nodes: affectedNodes,
    status: 'pending',
  };
}

export function resetSuggestionCounter(): void {
  suggestionCounter = 0;
}

// ---------------------------------------------------------------------------
// Catalog rules
// ---------------------------------------------------------------------------

export const BEST_PRACTICE_CATALOG: CatalogRule[] = [
  // -----------------------------------------------------------------------
  // Error Handling
  // -----------------------------------------------------------------------
  {
    id: 'ERR-01',
    title: 'Missing error handlers on routes',
    category: 'error-handling',
    priority: 'high',
    description: 'Routes without documented failure modes may crash silently.',
    predicate: (map: ProcessMap) => {
      const affected = map.nodes
        .filter(n => n.id.startsWith('node-route-') && n.failure_modes.length === 0)
        .map(n => n.id);
      if (affected.length === 0) return [];
      return [makeSuggestion('ERR-01', 'error-handling', 'high',
        'Add error handlers to routes',
        `${affected.length} route(s) have no documented failure modes.`,
        affected)];
    },
  },
  {
    id: 'ERR-02',
    title: 'No global error middleware',
    category: 'error-handling',
    priority: 'critical',
    description: 'No error handling middleware detected at global scope.',
    predicate: (map: ProcessMap) => {
      const hasErrorMiddleware = map.nodes.some(n =>
        n.name.toLowerCase().includes('error') &&
        (n.id.includes('middleware') || n.description.toLowerCase().includes('middleware'))
      );
      if (hasErrorMiddleware) return [];
      if (map.nodes.filter(n => n.id.startsWith('node-route-')).length === 0) return [];
      return [makeSuggestion('ERR-02', 'error-handling', 'critical',
        'Add global error handling middleware',
        'No error handling middleware detected. Unhandled errors may crash the process.',
        [])];
    },
  },
  {
    id: 'ERR-03',
    title: 'Cron jobs without failure handling',
    category: 'error-handling',
    priority: 'high',
    description: 'Scheduled tasks without failure modes may fail silently.',
    predicate: (map: ProcessMap) => {
      const affected = map.nodes
        .filter(n => n.id.startsWith('node-cron-') && n.failure_modes.length === 0)
        .map(n => n.id);
      if (affected.length === 0) return [];
      return [makeSuggestion('ERR-03', 'error-handling', 'high',
        'Add failure handling to cron jobs',
        `${affected.length} cron job(s) have no documented failure modes.`,
        affected)];
    },
  },

  // -----------------------------------------------------------------------
  // Security
  // -----------------------------------------------------------------------
  {
    id: 'SEC-01',
    title: 'No authentication detected',
    category: 'security',
    priority: 'critical',
    description: 'No auth-related middleware or nodes detected.',
    predicate: (map: ProcessMap) => {
      const authTerms = ['auth', 'jwt', 'token', 'session', 'passport', 'guard'];
      const hasAuth = map.nodes.some(n =>
        authTerms.some(t => n.name.toLowerCase().includes(t) || n.description.toLowerCase().includes(t))
      );
      if (hasAuth) return [];
      if (map.nodes.filter(n => n.id.startsWith('node-route-')).length === 0) return [];
      return [makeSuggestion('SEC-01', 'security', 'critical',
        'Add authentication',
        'No authentication middleware or guards detected on HTTP routes.',
        map.nodes.filter(n => n.id.startsWith('node-route-')).map(n => n.id))];
    },
  },
  {
    id: 'SEC-02',
    title: 'No rate limiting detected',
    category: 'security',
    priority: 'high',
    description: 'No rate limiting middleware or configuration detected.',
    predicate: (map: ProcessMap) => {
      const rateTerms = ['rate', 'limit', 'throttle', 'ratelimit'];
      const hasRateLimit = map.nodes.some(n =>
        rateTerms.some(t => n.name.toLowerCase().includes(t))
      );
      if (hasRateLimit) return [];
      if (map.nodes.filter(n => n.id.startsWith('node-route-')).length === 0) return [];
      return [makeSuggestion('SEC-02', 'security', 'high',
        'Add rate limiting',
        'No rate limiting detected. API endpoints are vulnerable to abuse.',
        [])];
    },
  },
  {
    id: 'SEC-03',
    title: 'No CORS configuration detected',
    category: 'security',
    priority: 'medium',
    description: 'No CORS middleware or headers configuration found.',
    predicate: (map: ProcessMap) => {
      const corsTerms = ['cors', 'cross-origin'];
      const hasCors = map.nodes.some(n =>
        corsTerms.some(t => n.name.toLowerCase().includes(t))
      );
      if (hasCors) return [];
      if (map.nodes.filter(n => n.id.startsWith('node-route-')).length === 0) return [];
      return [makeSuggestion('SEC-03', 'security', 'medium',
        'Configure CORS',
        'No CORS configuration detected for HTTP endpoints.',
        [])];
    },
  },
  {
    id: 'SEC-04',
    title: 'No input validation detected',
    category: 'security',
    priority: 'high',
    description: 'No input validation middleware (Joi, Zod, class-validator, etc.) detected.',
    predicate: (map: ProcessMap) => {
      const validTerms = ['valid', 'schema', 'joi', 'zod', 'class-validator', 'sanitize'];
      const hasValidation = map.nodes.some(n =>
        validTerms.some(t => n.name.toLowerCase().includes(t))
      );
      if (hasValidation) return [];
      if (map.nodes.filter(n => n.id.startsWith('node-route-')).length < 3) return [];
      return [makeSuggestion('SEC-04', 'security', 'high',
        'Add input validation',
        'No input validation middleware detected across route handlers.',
        [])];
    },
  },

  // -----------------------------------------------------------------------
  // Performance
  // -----------------------------------------------------------------------
  {
    id: 'PERF-01',
    title: 'High route count without grouping',
    category: 'performance',
    priority: 'medium',
    description: 'Large number of routes without router grouping may cause slow startup.',
    predicate: (map: ProcessMap) => {
      const routeNodes = map.nodes.filter(n => n.id.startsWith('node-route-'));
      if (routeNodes.length < 20) return [];
      return [makeSuggestion('PERF-01', 'performance', 'medium',
        'Consider route grouping',
        `${routeNodes.length} routes detected. Consider grouping into sub-routers for maintainability.`,
        routeNodes.slice(0, 5).map(n => n.id))];
    },
  },
  {
    id: 'PERF-02',
    title: 'No caching layer detected',
    category: 'performance',
    priority: 'medium',
    description: 'No caching middleware or nodes detected for frequently accessed routes.',
    predicate: (map: ProcessMap) => {
      const cacheTerms = ['cache', 'redis', 'memcache', 'etag'];
      const hasCache = map.nodes.some(n =>
        cacheTerms.some(t => n.name.toLowerCase().includes(t))
      );
      if (hasCache) return [];
      if (map.nodes.filter(n => n.id.startsWith('node-route-')).length < 5) return [];
      return [makeSuggestion('PERF-02', 'performance', 'medium',
        'Add caching layer',
        'No caching detected. Consider adding cache headers or a caching middleware.',
        [])];
    },
  },
  {
    id: 'PERF-03',
    title: 'Middleware chain too long',
    category: 'performance',
    priority: 'low',
    description: 'Routes with many middleware may have high request latency.',
    predicate: (map: ProcessMap) => {
      // Check the extraction: routes with 4+ middleware
      const affected = map.nodes
        .filter(n => n.id.startsWith('node-route-') && n.code_references.length > 0)
        .filter(n => {
          // This is a heuristic — check node name for long middleware chains
          return n.name.split(',').length > 4;
        })
        .map(n => n.id);
      if (affected.length === 0) return [];
      return [makeSuggestion('PERF-03', 'performance', 'low',
        'Review long middleware chains',
        `${affected.length} route(s) have complex middleware chains that may affect latency.`,
        affected)];
    },
  },

  // -----------------------------------------------------------------------
  // Observability
  // -----------------------------------------------------------------------
  {
    id: 'OBS-01',
    title: 'No logging detected',
    category: 'observability',
    priority: 'high',
    description: 'No logging middleware or structured logging detected.',
    predicate: (map: ProcessMap) => {
      const logTerms = ['log', 'logger', 'winston', 'pino', 'bunyan', 'morgan'];
      const hasLogging = map.nodes.some(n =>
        logTerms.some(t => n.name.toLowerCase().includes(t))
      );
      if (hasLogging) return [];
      if (map.nodes.length === 0) return [];
      return [makeSuggestion('OBS-01', 'observability', 'high',
        'Add structured logging',
        'No logging middleware detected. Consider adding request logging.',
        [])];
    },
  },
  {
    id: 'OBS-02',
    title: 'No health check endpoint',
    category: 'observability',
    priority: 'medium',
    description: 'No /health or /healthz endpoint detected.',
    predicate: (map: ProcessMap) => {
      const hasHealth = map.nodes.some(n =>
        n.name.includes('/health') || n.name.includes('/healthz') || n.name.includes('/ping')
      );
      if (hasHealth) return [];
      if (map.nodes.filter(n => n.id.startsWith('node-route-')).length === 0) return [];
      return [makeSuggestion('OBS-02', 'observability', 'medium',
        'Add health check endpoint',
        'No health check endpoint detected. Add /health for load balancer probes.',
        [])];
    },
  },
  {
    id: 'OBS-03',
    title: 'No metrics/tracing detected',
    category: 'observability',
    priority: 'medium',
    description: 'No APM, metrics, or distributed tracing detected.',
    predicate: (map: ProcessMap) => {
      const metricsTerms = ['metric', 'prometheus', 'datadog', 'trace', 'opentelemetry', 'apm', 'newrelic'];
      const hasMetrics = map.nodes.some(n =>
        metricsTerms.some(t => n.name.toLowerCase().includes(t))
      );
      if (hasMetrics) return [];
      if (map.nodes.filter(n => n.id.startsWith('node-route-')).length < 5) return [];
      return [makeSuggestion('OBS-03', 'observability', 'medium',
        'Add metrics/tracing',
        'No application metrics or distributed tracing detected.',
        [])];
    },
  },
  {
    id: 'OBS-04',
    title: 'No observability on cron jobs',
    category: 'observability',
    priority: 'medium',
    description: 'Cron jobs without observability may fail silently.',
    predicate: (map: ProcessMap) => {
      const cronNodes = map.nodes.filter(n => n.id.startsWith('node-cron-') && n.observability.length === 0);
      if (cronNodes.length === 0) return [];
      return [makeSuggestion('OBS-04', 'observability', 'medium',
        'Add cron job observability',
        `${cronNodes.length} cron job(s) have no observability configured.`,
        cronNodes.map(n => n.id))];
    },
  },

  // -----------------------------------------------------------------------
  // Maintainability
  // -----------------------------------------------------------------------
  {
    id: 'MAINT-01',
    title: 'Single actor handles all nodes',
    category: 'maintainability',
    priority: 'medium',
    description: 'All process nodes belong to one actor — may indicate tight coupling.',
    predicate: (map: ProcessMap) => {
      if (map.actors.length <= 1 || map.nodes.length < 5) return [];
      const actorCounts = new Map<string, number>();
      for (const node of map.nodes) {
        actorCounts.set(node.actor_id, (actorCounts.get(node.actor_id) ?? 0) + 1);
      }
      const max = Math.max(...actorCounts.values());
      if (max / map.nodes.length > 0.8) {
        return [makeSuggestion('MAINT-01', 'maintainability', 'medium',
          'Consider distributing responsibilities',
          `One actor handles ${max}/${map.nodes.length} nodes. Consider separating concerns.`,
          [])];
      }
      return [];
    },
  },
  {
    id: 'MAINT-02',
    title: 'No migrations detected',
    category: 'maintainability',
    priority: 'low',
    description: 'No database migration files found.',
    predicate: (map: ProcessMap) => {
      const hasMigrations = (map.metadata.confidence_summary as Record<string, number>)?.migrations > 0;
      if (hasMigrations) return [];
      // Only suggest if routes exist (likely a backend app)
      if (map.nodes.filter(n => n.id.startsWith('node-route-')).length < 3) return [];
      return [makeSuggestion('MAINT-02', 'maintainability', 'low',
        'Add database migrations',
        'No migration files detected. Consider using a migration tool for schema changes.',
        [])];
    },
  },
  {
    id: 'MAINT-03',
    title: 'No CI/CD pipeline detected',
    category: 'maintainability',
    priority: 'medium',
    description: 'No CI/CD configuration files found.',
    predicate: (map: ProcessMap) => {
      const hasCi = (map.metadata.confidence_summary as Record<string, number>)?.ci_pipelines > 0;
      if (hasCi) return [];
      if (map.nodes.length < 3) return [];
      return [makeSuggestion('MAINT-03', 'maintainability', 'medium',
        'Add CI/CD pipeline',
        'No CI/CD configuration detected. Consider adding automated testing and deployment.',
        [])];
    },
  },
  {
    id: 'MAINT-04',
    title: 'Too many routes in one file',
    category: 'maintainability',
    priority: 'medium',
    description: 'High concentration of routes in a single file.',
    predicate: (map: ProcessMap) => {
      const routesByFile = new Map<string, number>();
      for (const node of map.nodes) {
        if (!node.id.startsWith('node-route-')) continue;
        for (const ref of node.code_references) {
          routesByFile.set(ref.file, (routesByFile.get(ref.file) ?? 0) + 1);
        }
      }
      const hotFiles = [...routesByFile.entries()].filter(([, count]) => count > 10);
      if (hotFiles.length === 0) return [];
      return [makeSuggestion('MAINT-04', 'maintainability', 'medium',
        'Split large route files',
        `${hotFiles.length} file(s) contain 10+ routes. Consider splitting into domain modules.`,
        hotFiles.map(([file]) => file))];
    },
  },
  {
    id: 'MAINT-05',
    title: 'No tests or testing infrastructure detected',
    category: 'maintainability',
    priority: 'high',
    description: 'No test files or testing framework configuration detected.',
    predicate: (map: ProcessMap) => {
      // This is a structural suggestion, not based on actual test file scanning
      // The BestPracticeEngine can do deeper analysis
      if (map.source !== 'extracted') return [];
      return [];
    },
  },

  // -----------------------------------------------------------------------
  // Pattern-based (structural anti-patterns)
  // -----------------------------------------------------------------------
  {
    id: 'PAT-01',
    title: 'Bottleneck actor',
    category: 'performance',
    priority: 'high',
    description: 'A single actor is involved in most process flows.',
    predicate: (map: ProcessMap) => {
      if (map.nodes.length < 10) return [];
      const actorCounts = new Map<string, number>();
      for (const node of map.nodes) {
        actorCounts.set(node.actor_id, (actorCounts.get(node.actor_id) ?? 0) + 1);
      }
      const suggestions: ProcessSuggestion[] = [];
      for (const [actorId, count] of actorCounts) {
        if (count / map.nodes.length > 0.7 && map.actors.length > 1) {
          const actor = map.actors.find(a => a.id === actorId);
          suggestions.push(makeSuggestion('PAT-01', 'performance', 'high',
            `Bottleneck: ${actor?.name ?? actorId}`,
            `Actor handles ${count}/${map.nodes.length} nodes. Consider distributing load.`,
            []));
        }
      }
      return suggestions;
    },
  },
  {
    id: 'PAT-02',
    title: 'Circular data flow',
    category: 'maintainability',
    priority: 'high',
    description: 'Circular dependency detected in data flows.',
    predicate: (map: ProcessMap) => {
      // Simple cycle detection
      const edges = new Map<string, Set<string>>();
      for (const flow of map.data_flows) {
        const set = edges.get(flow.from_node_id) ?? new Set();
        set.add(flow.to_node_id);
        edges.set(flow.from_node_id, set);
      }

      const visited = new Set<string>();
      const stack = new Set<string>();
      let hasCycle = false;

      const dfs = (nodeId: string) => {
        if (stack.has(nodeId)) { hasCycle = true; return; }
        if (visited.has(nodeId)) return;
        visited.add(nodeId);
        stack.add(nodeId);
        for (const next of edges.get(nodeId) ?? []) {
          dfs(next);
        }
        stack.delete(nodeId);
      };

      for (const nodeId of edges.keys()) {
        dfs(nodeId);
      }

      if (!hasCycle) return [];
      return [makeSuggestion('PAT-02', 'maintainability', 'high',
        'Circular data flow detected',
        'Data flows form a cycle. This can cause infinite loops or unclear ownership.',
        [])];
    },
  },
  {
    id: 'PAT-03',
    title: 'Decision point with single branch',
    category: 'maintainability',
    priority: 'low',
    description: 'Decision points should have multiple branches.',
    predicate: (map: ProcessMap) => {
      const affected = map.decision_points
        .filter(dp => dp.conditions.length < 2)
        .map(dp => dp.node_id);
      if (affected.length === 0) return [];
      return [makeSuggestion('PAT-03', 'maintainability', 'low',
        'Single-branch decision points',
        `${affected.length} decision point(s) have only one branch. Consider if these are truly decisions.`,
        affected)];
    },
  },
  {
    id: 'PAT-04',
    title: 'Orphan nodes',
    category: 'maintainability',
    priority: 'medium',
    description: 'Nodes not connected to any data flow or decision.',
    predicate: (map: ProcessMap) => {
      if (map.data_flows.length === 0 && map.decision_points.length === 0) return [];
      const connected = new Set<string>();
      for (const flow of map.data_flows) {
        connected.add(flow.from_node_id);
        connected.add(flow.to_node_id);
      }
      for (const dp of map.decision_points) {
        connected.add(dp.node_id);
        for (const cond of dp.conditions) {
          connected.add(cond.target_node_id);
        }
      }
      const orphans = map.nodes.filter(n => !connected.has(n.id));
      if (orphans.length === 0) return [];
      return [makeSuggestion('PAT-04', 'maintainability', 'medium',
        'Orphan process nodes',
        `${orphans.length} node(s) are not connected to any data flow or decision.`,
        orphans.map(n => n.id))];
    },
  },
];
