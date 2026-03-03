import { createServer, createConnection } from 'net';
import type { Server, Socket } from 'net';
import type { IPCRequest, IPCResponse, IPCHandler } from './types.js';
import { randomUUID } from 'crypto';

export class DaemonIPCServer {
  private server: Server | null = null;
  private readonly handlers = new Map<string, IPCHandler>();
  private readonly clients = new Set<Socket>();
  private readonly socketPath: string;

  constructor(socketPath: string) {
    this.socketPath = socketPath;
  }

  registerHandler(method: string, handler: IPCHandler): void {
    this.handlers.set(method, handler);
  }

  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = createServer((socket) => {
        this.clients.add(socket);
        let buffer = '';

        socket.on('data', (data) => {
          buffer += data.toString();
          const lines = buffer.split('\n');
          buffer = lines.pop()!;

          for (const line of lines) {
            if (!line.trim()) continue;
            this._handleMessage(socket, line.trim());
          }
        });

        socket.on('close', () => {
          this.clients.delete(socket);
        });

        socket.on('error', () => {
          this.clients.delete(socket);
        });
      });

      this.server.on('error', reject);
      this.server.listen(this.socketPath, () => resolve());
    });
  }

  async stop(): Promise<void> {
    for (const client of this.clients) {
      client.destroy();
    }
    this.clients.clear();

    return new Promise((resolve) => {
      if (!this.server) { resolve(); return; }
      this.server.close(() => resolve());
      this.server = null;
    });
  }

  isListening(): boolean {
    return this.server?.listening ?? false;
  }

  private async _handleMessage(socket: Socket, raw: string): Promise<void> {
    let request: IPCRequest;
    try {
      request = JSON.parse(raw);
    } catch {
      const resp: IPCResponse = { id: 'unknown', error: 'Invalid JSON' };
      socket.write(JSON.stringify(resp) + '\n');
      return;
    }

    const handler = this.handlers.get(request.method);
    if (!handler) {
      const resp: IPCResponse = { id: request.id, error: `Unknown method: ${request.method}` };
      socket.write(JSON.stringify(resp) + '\n');
      return;
    }

    try {
      const result = await handler(request.params);
      const resp: IPCResponse = { id: request.id, result };
      socket.write(JSON.stringify(resp) + '\n');
    } catch (err) {
      const resp: IPCResponse = { id: request.id, error: err instanceof Error ? err.message : String(err) };
      socket.write(JSON.stringify(resp) + '\n');
    }
  }
}

export class DaemonIPCClient {
  private socket: Socket | null = null;
  private readonly socketPath: string;
  private readonly pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private buffer = '';

  constructor(socketPath: string) {
    this.socketPath = socketPath;
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = createConnection(this.socketPath, () => resolve());
      this.socket.on('error', reject);

      this.socket.on('data', (data) => {
        this.buffer += data.toString();
        const lines = this.buffer.split('\n');
        this.buffer = lines.pop()!;

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const resp: IPCResponse = JSON.parse(line.trim());
            const p = this.pending.get(resp.id);
            if (p) {
              this.pending.delete(resp.id);
              if (resp.error) {
                p.reject(new Error(resp.error));
              } else {
                p.resolve(resp.result);
              }
            }
          } catch {
            // Malformed response — skip
          }
        }
      });

      this.socket.on('close', () => {
        for (const [, p] of this.pending) {
          p.reject(new Error('Connection closed'));
        }
        this.pending.clear();
      });
    });
  }

  async call(method: string, params?: Record<string, unknown>): Promise<unknown> {
    if (!this.socket || this.socket.destroyed) {
      throw new Error('Not connected');
    }

    const id = randomUUID();
    const request: IPCRequest = { id, method, params };

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket!.write(JSON.stringify(request) + '\n');
    });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    for (const [, p] of this.pending) {
      p.reject(new Error('Disconnected'));
    }
    this.pending.clear();
  }

  isConnected(): boolean {
    return this.socket !== null && !this.socket.destroyed;
  }
}
