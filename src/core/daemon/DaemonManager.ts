import { existsSync, readFileSync, writeFileSync, unlinkSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { EventEmitter } from 'events';
import type { DaemonConfig, DaemonStatus, DaemonInfo } from './types.js';
import { DaemonIPCServer } from './DaemonIPC.js';

const DEFAULT_SOCKET_PATH_UNIX = '.specnode/daemon.sock';
const DEFAULT_SOCKET_PATH_WIN = '\\\\.\\pipe\\specnode-daemon';
const DEFAULT_PID_FILE = '.specnode/daemon.pid';

export class DaemonManager extends EventEmitter {
  private readonly socketPath: string;
  private readonly pidFile: string;
  private readonly foreground: boolean;
  private readonly ipcServer: DaemonIPCServer;
  private status: DaemonStatus = 'stopped';
  private startedAt: string | null = null;
  private shutdownHandlersInstalled = false;

  constructor(config: DaemonConfig = {}) {
    super();
    this.socketPath = config.socketPath ?? (
      process.platform === 'win32' ? DEFAULT_SOCKET_PATH_WIN : DEFAULT_SOCKET_PATH_UNIX
    );
    this.pidFile = config.pidFile ?? DEFAULT_PID_FILE;
    this.foreground = config.foreground ?? true;
    this.ipcServer = new DaemonIPCServer(this.socketPath);

    // Register built-in IPC handlers
    this.ipcServer.registerHandler('ping', async () => ({ pong: true, uptime: this.getUptime() }));
    this.ipcServer.registerHandler('status', async () => this.getInfo());
    this.ipcServer.registerHandler('shutdown', async () => {
      // Defer to allow response to be sent
      setImmediate(() => this.stop());
      return { shutting_down: true };
    });
  }

  async start(): Promise<void> {
    if (this.status === 'running') {
      throw new Error('Daemon is already running');
    }

    const existing = this.getRunningPid();
    if (existing !== null) {
      throw new Error(`Another daemon is already running (PID: ${existing})`);
    }

    this.status = 'starting';
    this.emit('starting');

    // Ensure directories exist
    const pidDir = dirname(this.pidFile);
    if (pidDir !== '.' && !existsSync(pidDir)) {
      mkdirSync(pidDir, { recursive: true });
    }

    // Clean up stale socket on Unix
    if (process.platform !== 'win32' && existsSync(this.socketPath)) {
      unlinkSync(this.socketPath);
    }

    // Ensure socket directory exists for Unix sockets
    if (process.platform !== 'win32') {
      const sockDir = dirname(this.socketPath);
      if (sockDir !== '.' && !existsSync(sockDir)) {
        mkdirSync(sockDir, { recursive: true });
      }
    }

    await this.ipcServer.start();
    this._writePidFile();
    this._installShutdownHandlers();

    this.status = 'running';
    this.startedAt = new Date().toISOString();
    this.emit('started', this.getInfo());
  }

  async stop(): Promise<void> {
    if (this.status === 'stopped' || this.status === 'stopping') return;

    this.status = 'stopping';
    this.emit('stopping');

    await this.ipcServer.stop();
    this._removePidFile();

    this.status = 'stopped';
    this.startedAt = null;
    this.emit('stopped');
  }

  getStatus(): DaemonStatus {
    return this.status;
  }

  getInfo(): DaemonInfo {
    return {
      pid: process.pid,
      status: this.status,
      socketPath: this.socketPath,
      uptime: this.getUptime(),
      startedAt: this.startedAt ?? '',
    };
  }

  getUptime(): number {
    if (!this.startedAt) return 0;
    return Date.now() - new Date(this.startedAt).getTime();
  }

  getRunningPid(): number | null {
    if (!existsSync(this.pidFile)) return null;

    try {
      const pid = parseInt(readFileSync(this.pidFile, 'utf8').trim(), 10);
      if (isNaN(pid)) return null;

      // Check if process is alive
      process.kill(pid, 0);
      return pid;
    } catch {
      // Process not running or PID file invalid — clean up
      this._removePidFile();
      return null;
    }
  }

  getIPCServer(): DaemonIPCServer {
    return this.ipcServer;
  }

  getSocketPath(): string {
    return this.socketPath;
  }

  registerHandler(method: string, handler: (params?: Record<string, unknown>) => Promise<unknown>): void {
    this.ipcServer.registerHandler(method, handler);
  }

  private _writePidFile(): void {
    writeFileSync(this.pidFile, String(process.pid), 'utf8');
  }

  private _removePidFile(): void {
    try {
      if (existsSync(this.pidFile)) unlinkSync(this.pidFile);
    } catch {
      // Best effort
    }
  }

  private _installShutdownHandlers(): void {
    if (this.shutdownHandlersInstalled) return;
    this.shutdownHandlersInstalled = true;

    const graceful = () => {
      this.stop().catch(() => {});
    };

    process.on('SIGINT', graceful);
    process.on('SIGTERM', graceful);
  }
}
