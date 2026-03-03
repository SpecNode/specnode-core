import { existsSync, statSync, renameSync, unlinkSync, mkdirSync, appendFileSync, openSync, closeSync } from 'fs';
import { join } from 'path';
import type { LogRotatorOptions, LogLevel } from './types.js';
import { SecretRedactor } from './SecretRedactor.js';

const DEFAULT_MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const DEFAULT_MAX_FILES = 5;
const DEFAULT_FILENAME = 'app.log';

export class LogRotator {
  private readonly logDir: string;
  private readonly filename: string;
  private readonly maxFileSize: number;
  private readonly maxFiles: number;
  private readonly redactor: SecretRedactor;
  private currentSize = 0;
  private closed = false;

  constructor(opts: LogRotatorOptions, redactor?: SecretRedactor) {
    this.logDir = opts.logDir;
    this.filename = opts.filename ?? DEFAULT_FILENAME;
    this.maxFileSize = opts.maxFileSize ?? DEFAULT_MAX_FILE_SIZE;
    this.maxFiles = opts.maxFiles ?? DEFAULT_MAX_FILES;
    this.redactor = redactor ?? new SecretRedactor();

    if (!existsSync(this.logDir)) {
      mkdirSync(this.logDir, { recursive: true });
    }

    this._initSize();
  }

  write(level: LogLevel, message: string, metadata?: Record<string, unknown>): void {
    if (this.closed) return;

    const redacted = this.redactor.redact(message);
    const timestamp = new Date().toISOString();
    const entry = metadata
      ? `[${timestamp}] [${level.toUpperCase()}] ${redacted} ${JSON.stringify(metadata)}\n`
      : `[${timestamp}] [${level.toUpperCase()}] ${redacted}\n`;

    const bytes = Buffer.byteLength(entry, 'utf8');

    if (this.currentSize + bytes > this.maxFileSize) {
      this._rotate();
    }

    appendFileSync(this.getLogPath(), entry, 'utf8');
    this.currentSize += bytes;
  }

  debug(message: string, metadata?: Record<string, unknown>): void {
    this.write('debug', message, metadata);
  }

  info(message: string, metadata?: Record<string, unknown>): void {
    this.write('info', message, metadata);
  }

  warn(message: string, metadata?: Record<string, unknown>): void {
    this.write('warn', message, metadata);
  }

  error(message: string, metadata?: Record<string, unknown>): void {
    this.write('error', message, metadata);
  }

  close(): void {
    this.closed = true;
  }

  getLogPath(): string {
    return join(this.logDir, this.filename);
  }

  getCurrentSize(): number {
    return this.currentSize;
  }

  private _rotate(): void {
    // Shift existing rotated files: app.4.log → deleted, app.3.log → app.4.log, etc.
    for (let i = this.maxFiles - 1; i >= 1; i--) {
      const from = this._rotatedPath(i);
      const to = this._rotatedPath(i + 1);
      if (existsSync(from)) {
        if (i === this.maxFiles - 1) {
          unlinkSync(from);
        } else {
          renameSync(from, to);
        }
      }
    }

    // Current file → app.1.log
    const currentPath = this.getLogPath();
    if (existsSync(currentPath)) {
      renameSync(currentPath, this._rotatedPath(1));
    }

    // Touch new empty file
    const fd = openSync(currentPath, 'w');
    closeSync(fd);
    this.currentSize = 0;
  }

  private _rotatedPath(index: number): string {
    const ext = this.filename.includes('.') ? this.filename.slice(this.filename.lastIndexOf('.')) : '';
    const base = this.filename.includes('.') ? this.filename.slice(0, this.filename.lastIndexOf('.')) : this.filename;
    return join(this.logDir, `${base}.${index}${ext}`);
  }

  private _initSize(): void {
    const logPath = this.getLogPath();
    this.currentSize = existsSync(logPath) ? statSync(logPath).size : 0;
  }
}
