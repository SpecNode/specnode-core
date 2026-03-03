export type DaemonStatus = 'stopped' | 'starting' | 'running' | 'stopping';

export interface DaemonConfig {
  socketPath?: string;
  pidFile?: string;
  foreground?: boolean;
}

export interface DaemonInfo {
  pid: number;
  status: DaemonStatus;
  socketPath: string;
  uptime: number;
  startedAt: string;
}

export interface IPCRequest {
  id: string;
  method: string;
  params?: Record<string, unknown>;
}

export interface IPCResponse {
  id: string;
  result?: unknown;
  error?: string;
}

export type IPCHandler = (params?: Record<string, unknown>) => Promise<unknown>;
