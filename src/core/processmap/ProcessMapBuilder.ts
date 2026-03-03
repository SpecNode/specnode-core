/**
 * ProcessMapBuilder — Build, persist, and manage ProcessMap artifacts.
 *
 * Two construction paths:
 *   - buildFromExtraction() — LLM Tier 2 synthesizes raw extraction into semantic ProcessMap
 *   - buildFromDiscussion() — Constructs ProcessMap from interactive discussion answers
 *
 * YAML persistence with atomic writes (ManifestBuilder pattern).
 * Storage: .specnode/process-maps/{name}.yaml
 */

import { existsSync, mkdirSync, writeFileSync, readFileSync, renameSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { randomUUID } from 'node:crypto';
import type {
  ProcessMap,
  ProcessMapMetadata,
  ExtractionResult,
  FrameworkId,
  ProcessMapSource,
  Actor,
  Trigger,
  ProcessNode,
  DataFlow,
  ProcessDecisionPoint,
} from './types.js';
import { PROCESS_MAP_SCHEMA_VERSION, PROCESS_MAP_DIR } from './types.js';

// ---------------------------------------------------------------------------
// Discussion answer types
// ---------------------------------------------------------------------------

export interface DiscussionAnswers {
  name: string;
  description: string;
  actors: Array<{ name: string; type: string; description: string }>;
  triggers: Array<{ name: string; type: string; source: string; description: string }>;
  steps: Array<{
    name: string;
    description: string;
    actor: string;
    trigger?: string;
    failure_modes?: string[];
    observability?: string[];
  }>;
  data_flows: Array<{
    from_step: string;
    to_step: string;
    data_type: string;
    description: string;
  }>;
  decision_points: Array<{
    step: string;
    description: string;
    conditions: Array<{ label: string; target_step: string }>;
  }>;
}

// ---------------------------------------------------------------------------
// ProcessMapBuilder
// ---------------------------------------------------------------------------

export class ProcessMapBuilder {
  private readonly mapDir: string;

  constructor(mapDir?: string) {
    this.mapDir = mapDir ?? PROCESS_MAP_DIR;
  }

  /**
   * Build a ProcessMap from code extraction results.
   * Creates actors, triggers, nodes, and data flows from extracted routes/handlers.
   */
  buildFromExtraction(
    name: string,
    description: string,
    extraction: ExtractionResult,
    projectRoot: string
  ): ProcessMap {
    const actors: Actor[] = [];
    const triggers: Trigger[] = [];
    const nodes: ProcessNode[] = [];
    const dataFlows: DataFlow[] = [];
    const decisionPoints: ProcessDecisionPoint[] = [];

    // Create system actor
    const systemActor: Actor = {
      id: 'actor-system',
      name: 'System',
      type: 'system',
      description: 'The application server',
    };
    actors.push(systemActor);

    // Create user actor if routes exist
    if (extraction.routes.length > 0) {
      actors.push({
        id: 'actor-user',
        name: 'User/Client',
        type: 'user',
        description: 'External HTTP client',
      });
    }

    // Create cron actor if cron jobs exist
    if (extraction.cron_jobs.length > 0) {
      actors.push({
        id: 'actor-cron',
        name: 'Scheduler',
        type: 'cron',
        description: 'Cron/scheduled task runner',
      });
    }

    // Create event actor if event handlers exist
    if (extraction.event_handlers.length > 0) {
      actors.push({
        id: 'actor-event',
        name: 'Event Bus',
        type: 'event',
        description: 'Internal event system',
      });
    }

    // HTTP triggers from routes
    const routeMethods = new Set(extraction.routes.map(r => r.method));
    for (const method of routeMethods) {
      triggers.push({
        id: `trigger-http-${method.toLowerCase()}`,
        name: `HTTP ${method}`,
        type: 'http',
        source: 'external',
        description: `HTTP ${method} request`,
      });
    }

    // Cron triggers
    for (const job of extraction.cron_jobs) {
      triggers.push({
        id: `trigger-cron-${triggers.length}`,
        name: `Cron: ${job.schedule}`,
        type: 'cron',
        source: job.file,
        description: `Scheduled at ${job.schedule}`,
      });
    }

    // Event triggers
    const eventNames = new Set(extraction.event_handlers.map(e => e.event));
    for (const event of eventNames) {
      triggers.push({
        id: `trigger-event-${triggers.length}`,
        name: `Event: ${event}`,
        type: 'event',
        source: 'internal',
        description: `Event "${event}" emitted`,
      });
    }

    // Create nodes from routes
    for (let i = 0; i < extraction.routes.length; i++) {
      const route = extraction.routes[i];
      nodes.push({
        id: `node-route-${i}`,
        name: `${route.method} ${route.path}`,
        description: `Route handler for ${route.method} ${route.path}`,
        actor_id: 'actor-system',
        trigger_id: `trigger-http-${route.method.toLowerCase()}`,
        code_references: [{ file: route.file, line: route.line, symbol: route.handler }],
        failure_modes: [],
        observability: [],
      });
    }

    // Create nodes from cron jobs
    for (let i = 0; i < extraction.cron_jobs.length; i++) {
      const job = extraction.cron_jobs[i];
      nodes.push({
        id: `node-cron-${i}`,
        name: `Cron: ${job.schedule}`,
        description: `Scheduled job at ${job.schedule}`,
        actor_id: 'actor-cron',
        trigger_id: `trigger-cron-${triggers.findIndex(t => t.name.includes(job.schedule))}`,
        code_references: [{ file: job.file, line: job.line, symbol: job.handler }],
        failure_modes: [],
        observability: [],
      });
    }

    // Create nodes from event handlers
    for (let i = 0; i < extraction.event_handlers.length; i++) {
      const handler = extraction.event_handlers[i];
      nodes.push({
        id: `node-event-${i}`,
        name: `Event: ${handler.event}`,
        description: `Handler for event "${handler.event}"`,
        actor_id: 'actor-event',
        code_references: [{ file: handler.file, line: handler.line, symbol: handler.handler }],
        failure_modes: [],
        observability: [],
      });
    }

    const now = new Date().toISOString();
    const totalCodeRefs = nodes.reduce((sum, n) => sum + n.code_references.length, 0);

    return {
      schema_version: PROCESS_MAP_SCHEMA_VERSION,
      name,
      description,
      source: 'extracted',
      actors,
      triggers,
      nodes,
      data_flows: dataFlows,
      decision_points: decisionPoints,
      suggestions: [],
      metadata: {
        framework_detected: extraction.framework,
        confidence_summary: {
          routes: extraction.routes.length,
          events: extraction.event_handlers.length,
          cron: extraction.cron_jobs.length,
          middleware: extraction.middleware.length,
          migrations: extraction.migrations.length,
          ci_pipelines: extraction.ci_pipelines.length,
        },
        total_code_references: totalCodeRefs,
        created_at: now,
        updated_at: now,
      },
    };
  }

  /**
   * Build a ProcessMap from interactive discussion answers.
   */
  buildFromDiscussion(answers: DiscussionAnswers, source: ProcessMapSource = 'interactive'): ProcessMap {
    const actors: Actor[] = answers.actors.map((a, i) => ({
      id: `actor-${i}`,
      name: a.name,
      type: a.type as Actor['type'],
      description: a.description,
    }));

    const triggers: Trigger[] = answers.triggers.map((t, i) => ({
      id: `trigger-${i}`,
      name: t.name,
      type: t.type as Trigger['type'],
      source: t.source,
      description: t.description,
    }));

    // Build actor/trigger lookup
    const actorMap = new Map(actors.map(a => [a.name.toLowerCase(), a.id]));
    const triggerMap = new Map(triggers.map(t => [t.name.toLowerCase(), t.id]));

    const nodes: ProcessNode[] = answers.steps.map((s, i) => ({
      id: `node-${i}`,
      name: s.name,
      description: s.description,
      actor_id: actorMap.get(s.actor.toLowerCase()) ?? actors[0]?.id ?? 'actor-0',
      trigger_id: s.trigger ? triggerMap.get(s.trigger.toLowerCase()) : undefined,
      code_references: [],
      failure_modes: (s.failure_modes ?? []).map(fm => ({
        description: fm,
        severity: 'medium' as const,
      })),
      observability: s.observability ?? [],
    }));

    const nodeMap = new Map(nodes.map((n, i) => [answers.steps[i].name.toLowerCase(), n.id]));

    const dataFlows: DataFlow[] = answers.data_flows.map((df, i) => ({
      id: `flow-${i}`,
      from_node_id: nodeMap.get(df.from_step.toLowerCase()) ?? nodes[0]?.id ?? 'node-0',
      to_node_id: nodeMap.get(df.to_step.toLowerCase()) ?? nodes[1]?.id ?? 'node-1',
      data_type: df.data_type,
      description: df.description,
    }));

    const decisionPoints: ProcessDecisionPoint[] = answers.decision_points.map((dp, i) => ({
      id: `decision-${i}`,
      node_id: nodeMap.get(dp.step.toLowerCase()) ?? nodes[0]?.id ?? 'node-0',
      description: dp.description,
      conditions: dp.conditions.map(c => ({
        label: c.label,
        target_node_id: nodeMap.get(c.target_step.toLowerCase()) ?? 'node-0',
      })),
    }));

    const now = new Date().toISOString();

    return {
      schema_version: PROCESS_MAP_SCHEMA_VERSION,
      name: answers.name,
      description: answers.description,
      source,
      actors,
      triggers,
      nodes,
      data_flows: dataFlows,
      decision_points: decisionPoints,
      suggestions: [],
      metadata: {
        framework_detected: 'unknown',
        confidence_summary: {},
        total_code_references: 0,
        created_at: now,
        updated_at: now,
      },
    };
  }

  // -----------------------------------------------------------------------
  // YAML persistence
  // -----------------------------------------------------------------------

  writeMap(map: ProcessMap): string {
    if (!existsSync(this.mapDir)) {
      mkdirSync(this.mapDir, { recursive: true });
    }

    const filePath = join(this.mapDir, `${map.name}.yaml`);
    const content = yaml.dump(map, { schema: yaml.JSON_SCHEMA, lineWidth: 120 });
    const tmpPath = `${filePath}.tmp`;
    writeFileSync(tmpPath, content, 'utf-8');
    renameSync(tmpPath, filePath);
    return filePath;
  }

  readMap(name: string): ProcessMap | null {
    const filePath = join(this.mapDir, `${name}.yaml`);
    if (!existsSync(filePath)) return null;

    const content = readFileSync(filePath, 'utf-8');
    return yaml.load(content, { schema: yaml.JSON_SCHEMA }) as ProcessMap;
  }

  updateMap(map: ProcessMap): string {
    map.metadata.updated_at = new Date().toISOString();
    return this.writeMap(map);
  }

  listMaps(): string[] {
    if (!existsSync(this.mapDir)) return [];
    return readdirSync(this.mapDir)
      .filter(f => f.endsWith('.yaml') && !f.endsWith('.tmp'))
      .map(f => f.replace(/\.yaml$/, ''));
  }

  mapExists(name: string): boolean {
    return existsSync(join(this.mapDir, `${name}.yaml`));
  }

  getMapPath(name: string): string {
    return join(this.mapDir, `${name}.yaml`);
  }
}
