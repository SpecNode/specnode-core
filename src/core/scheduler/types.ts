export type JobStatus = 'running' | 'completed' | 'failed';

export interface ScheduledJob {
  id: string;
  name: string;
  expression: string;
  toolName: string;
  toolInput?: Record<string, unknown>;
  enabled: boolean;
  lockHolder: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobRun {
  id: string;
  jobId: string;
  status: JobStatus;
  startedAt: string;
  completedAt: string | null;
  output: string | null;
  error: string | null;
}

export interface CronSchedulerOptions {
  tickIntervalMs?: number;
  instanceId?: string;
}
