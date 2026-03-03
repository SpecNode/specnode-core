export type ExportFormat = 'sharegpt' | 'jsonl' | 'openai';

export interface TrajectoryTurn {
  role: string;
  content: string;
  model?: string;
  provider?: string;
  tokenCount?: number;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface TrajectoryConfig {
  enabled: boolean;
  format: ExportFormat;
  outputDir: string;
}
