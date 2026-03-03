export type SubagentStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
export type DelegationStrategy = 'parallel' | 'sequential' | 'race' | 'fallback';

export interface SubagentConfig {
  /** Unique identifier for the subagent. Auto-generated if omitted. */
  id?: string;
  /** Human-readable name for the subagent task. */
  name: string;
  /** The model to use for this subagent. */
  model: string;
  /** The provider for this subagent. */
  provider: string;
  /** The system prompt / instructions for the subagent. */
  systemPrompt: string;
  /** The task prompt to execute. */
  taskPrompt: string;
  /** Maximum execution time in milliseconds. Default: 60000. */
  timeoutMs?: number;
  /** Maximum tokens for the subagent response. */
  maxTokens?: number;
  /** Temperature for the subagent. Default: 0. */
  temperature?: number;
  /** Tools available to the subagent. */
  tools?: SubagentTool[];
  /** Context passed from the parent agent. */
  context?: Record<string, unknown>;
  /** Priority (lower = higher priority). Default: 0. */
  priority?: number;
  /** Tags for categorization and filtering. */
  tags?: string[];
}

export interface SubagentTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface SubagentResult {
  id: string;
  name: string;
  status: SubagentStatus;
  output: string;
  /** Token usage for this subagent run. */
  tokenUsage?: { input: number; output: number };
  /** Duration in milliseconds. */
  durationMs: number;
  /** Error message if status is 'failed'. */
  error?: string;
  /** Whether the subagent was cancelled (e.g., by race strategy). */
  cancelled?: boolean;
  /** Model used. */
  model: string;
  /** Provider used. */
  provider: string;
}

export interface DelegationPlan {
  /** Strategy for running subagents. */
  strategy: DelegationStrategy;
  /** Subagent configurations to execute. */
  agents: SubagentConfig[];
  /** Maximum total execution time for the entire delegation. Default: 120000. */
  timeoutMs?: number;
  /** For 'fallback' strategy: stop after first success. Default: true. */
  stopOnFirstSuccess?: boolean;
}

export interface DelegationResult {
  strategy: DelegationStrategy;
  results: SubagentResult[];
  /** The winning result (for 'race') or first success (for 'fallback'). */
  winner?: SubagentResult;
  /** Total duration for the entire delegation. */
  totalDurationMs: number;
  /** Count of successful subagents. */
  successCount: number;
  /** Count of failed subagents. */
  failureCount: number;
}
