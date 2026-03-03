export interface ToolDefinition {
  name: string;
  description: string;
  category: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
}

export interface ToolExecutionContext {
  sessionId?: string;
  userId?: string;
  signal?: AbortSignal;
}

export interface ToolExecutionResult {
  success: boolean;
  output: unknown;
  error?: string;
  durationMs: number;
}

export interface ToolHandler {
  definition: ToolDefinition;
  execute(input: Record<string, unknown>, ctx?: ToolExecutionContext): Promise<ToolExecutionResult>;
  availabilityCheck?(): boolean;
}

export type ToolSource = 'native' | 'mcp' | 'plugin';

export interface RegisteredTool {
  handler: ToolHandler;
  source: ToolSource;
  registeredAt: string;
}
