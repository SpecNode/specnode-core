/**
 * Process Mapping type definitions.
 *
 * ProcessMap is a documentation/analysis artifact (not execution).
 * ProcessManifest (from src/core/process/types.ts) remains the execution artifact.
 */

// ---------------------------------------------------------------------------
// Enums & Literals
// ---------------------------------------------------------------------------

export type ProcessMapSource = 'interactive' | 'extracted' | 'yolo';

export type ActorType = 'user' | 'system' | 'service' | 'cron' | 'event';

export type TriggerType = 'http' | 'event' | 'cron' | 'manual' | 'webhook' | 'queue';

export type SuggestionCategory =
  | 'error-handling'
  | 'performance'
  | 'security'
  | 'observability'
  | 'maintainability';

export type SuggestionPriority = 'critical' | 'high' | 'medium' | 'low';

export type SuggestionStatus = 'pending' | 'accepted' | 'dismissed';

export type FrameworkId =
  | 'express'
  | 'fastify'
  | 'nestjs'
  | 'nextjs'
  | 'koa'
  | 'hapi'
  | 'django'
  | 'flask'
  | 'fastapi'
  | 'spring'
  | 'gin'
  | 'fiber'
  | 'rails'
  | 'unknown';

// ---------------------------------------------------------------------------
// Core Interfaces
// ---------------------------------------------------------------------------

export interface Actor {
  id: string;
  name: string;
  type: ActorType;
  description: string;
}

export interface Trigger {
  id: string;
  name: string;
  type: TriggerType;
  source: string;
  description: string;
}

export interface CodeReference {
  file: string;
  line: number;
  symbol?: string;
}

export interface FailureMode {
  description: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  mitigation?: string;
}

export interface ProcessNode {
  id: string;
  name: string;
  description: string;
  actor_id: string;
  trigger_id?: string;
  code_references: CodeReference[];
  failure_modes: FailureMode[];
  observability: string[];
  metadata?: Record<string, unknown>;
}

export interface DataFlow {
  id: string;
  from_node_id: string;
  to_node_id: string;
  data_type: string;
  description: string;
}

export interface ProcessDecisionPoint {
  id: string;
  node_id: string;
  description: string;
  conditions: Array<{
    label: string;
    target_node_id: string;
  }>;
}

export interface ProcessSuggestion {
  id: string;
  rule_id?: string;
  category: SuggestionCategory;
  priority: SuggestionPriority;
  title: string;
  description: string;
  affected_nodes: string[];
  status: SuggestionStatus;
}

export interface ProcessMapMetadata {
  framework_detected: FrameworkId;
  confidence_summary: Record<string, number>;
  total_code_references: number;
  created_at: string;
  updated_at: string;
}

export interface ProcessMap {
  schema_version: number;
  name: string;
  description: string;
  source: ProcessMapSource;
  actors: Actor[];
  triggers: Trigger[];
  nodes: ProcessNode[];
  data_flows: DataFlow[];
  decision_points: ProcessDecisionPoint[];
  suggestions: ProcessSuggestion[];
  metadata: ProcessMapMetadata;
}

// ---------------------------------------------------------------------------
// Extraction Types
// ---------------------------------------------------------------------------

export interface RouteInfo {
  method: string;
  path: string;
  handler: string;
  file: string;
  line: number;
  middleware: string[];
}

export interface EventHandlerInfo {
  event: string;
  handler: string;
  file: string;
  line: number;
}

export interface CronJobInfo {
  schedule: string;
  handler: string;
  file: string;
  line: number;
}

export interface MiddlewareInfo {
  name: string;
  file: string;
  line: number;
  scope: 'global' | 'route' | 'group';
}

export interface MigrationInfo {
  file: string;
  name: string;
  operations: string[];
}

export interface CiPipelineInfo {
  file: string;
  name: string;
  triggers: string[];
  stages: string[];
}

export interface ExtractionResult {
  framework: FrameworkId;
  routes: RouteInfo[];
  event_handlers: EventHandlerInfo[];
  cron_jobs: CronJobInfo[];
  middleware: MiddlewareInfo[];
  migrations: MigrationInfo[];
  ci_pipelines: CiPipelineInfo[];
  errors: string[];
}

// ---------------------------------------------------------------------------
// Call Expression Extraction (extends SymbolExtractor)
// ---------------------------------------------------------------------------

export interface CallExpressionInfo {
  object: string;
  method: string;
  args: string[];
  file: string;
  line: number;
}

// ---------------------------------------------------------------------------
// Framework Detection
// ---------------------------------------------------------------------------

export interface FrameworkDetectionResult {
  framework: FrameworkId;
  confidence: number;
  evidence: string[];
}

// ---------------------------------------------------------------------------
// Best Practice Catalog
// ---------------------------------------------------------------------------

export interface CatalogRule {
  id: string;
  title: string;
  category: SuggestionCategory;
  priority: SuggestionPriority;
  description: string;
  predicate: (map: ProcessMap) => ProcessSuggestion[];
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const PROCESS_MAP_SCHEMA_VERSION = 1;

export const PROCESS_MAP_DIR = '.specnode/process-maps';

export const PROCESS_MAP_NAME_REGEX = /^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$/;

export function slugifyMapName(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}
