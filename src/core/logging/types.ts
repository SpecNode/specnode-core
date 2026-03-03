export interface LogRotatorOptions {
  logDir: string;
  filename?: string;
  maxFileSize?: number;
  maxFiles?: number;
}

export interface RedactionPattern {
  name: string;
  pattern: RegExp;
  replacement: string;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}
