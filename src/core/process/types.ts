/**
 * Process Builder type definitions.
 * Covers YAML manifest schema (PROC-02), step tracking, and CLI config.
 */

/** Status of an entire process workflow. */
export type ProcessStatus = 'pending' | 'running' | 'complete' | 'failed' | 'interrupted';

/** Status of a single step within a process. */
export type StepStatus = 'pending' | 'running' | 'complete' | 'failed' | 'skipped' | 'interrupted';

/** A single step in a process manifest. */
export interface ProcessStep {
  /** Unique step identifier (e.g., "step-1"). */
  id: string;
  /** Human-readable step name. */
  name: string;
  /** MCP tool name (e.g., "create_issue"). */
  tool: string;
  /** MCP server name (e.g., "github"). */
  server: string;
  /** Parameters to pass to the MCP tool call. */
  parameters: Record<string, unknown>;
  /** Current execution status. */
  status: StepStatus;
  /** ISO 8601 timestamp when step execution began. */
  started_at: string | null;
  /** ISO 8601 timestamp when step execution completed. */
  completed_at: string | null;
  /** Step output (inline for < 4KB, null otherwise). */
  output: string | null;
  /** Path to output file for large outputs (> 4KB). */
  output_file: string | null;
  /** Error message if step failed. */
  error: string | null;
  /** IDs of steps that must complete before this step runs. */
  blocked_by: string[];
}

/** Full process manifest stored as YAML in .specnode/process/{name}.yaml */
export interface ProcessManifest {
  /** Schema version for forward compatibility. */
  schema_version: number;
  /** Unique process name (slug format: lowercase, hyphens, alphanumeric). */
  name: string;
  /** Human-readable description of the process. */
  description: string;
  /** Overall process status. */
  status: ProcessStatus;
  /** ISO 8601 timestamp when process was created. */
  created_at: string;
  /** ISO 8601 timestamp of last modification. */
  updated_at: string;
  /** Ordered list of execution steps. */
  steps: ProcessStep[];
}

/** Structured intent output from IntentParser's LLM call. */
export interface WorkflowIntent {
  /** Human-readable process description (may be refined from user input). */
  description: string;
  /** Ordered list of intended workflow steps. */
  steps: IntentStep[];
}

/** A single step in the LLM-generated workflow intent. */
export interface IntentStep {
  /** Human-readable step name. */
  name: string;
  /** The MCP tool name the LLM suggests for this step. */
  suggested_tool: string;
  /** The MCP server name the LLM suggests. */
  suggested_server: string;
  /** Suggested parameters for the tool call. */
  suggested_parameters: Record<string, unknown>;
  /** Whether this step was confidently matched or is ambiguous. */
  confidence: 'high' | 'medium' | 'low' | 'unresolved';
  /** Alternative tool suggestions if confidence is not high. */
  alternatives: string[];
}

/** Tool match result from ToolMatcher. */
export interface ToolMatch {
  /** The intent step this match corresponds to. */
  intent_step: IntentStep;
  /** Whether a matching tool was found. */
  matched: boolean;
  /** The validated MCP tool name (null if unmatched). */
  tool_name: string | null;
  /** The validated MCP server name (null if unmatched). */
  server_name: string | null;
  /** Validation errors if match failed. */
  errors: string[];
}

/** Configuration for the Process Builder modules. */
export interface ProcessConfig {
  /** Directory where YAML manifests are stored. Default: ".specnode/process" */
  manifest_dir: string;
  /** Maximum inline output size in bytes before writing to file. Default: 4096 */
  max_inline_output_bytes: number;
  /** Whether to auto-approve process sheets without prompting. */
  auto_approve: boolean;
}

/** Default process configuration. */
export const DEFAULT_PROCESS_CONFIG: ProcessConfig = {
  manifest_dir: '.specnode/process',
  max_inline_output_bytes: 4096,
  auto_approve: false,
};

/** SQLite row schema for the process_workflows metadata table. */
export interface ProcessWorkflowRow {
  id: string;
  name: string;
  status: ProcessStatus;
  step_count: number;
  completed_count: number;
  manifest_path: string;
  created_at: string;
  updated_at: string;
}

/** Output size threshold (4KB) for inline vs file storage. */
export const OUTPUT_SIZE_THRESHOLD = 4096;

/** Process name validation: lowercase alphanumeric with hyphens, 1-60 chars. */
export const PROCESS_NAME_REGEX = /^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$/;

/** Validate and slugify a process name from user input. */
export function slugifyProcessName(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}
