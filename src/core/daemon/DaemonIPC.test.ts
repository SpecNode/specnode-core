import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { mkdirSync, rmSync } from 'fs';
import { DaemonIPCServer, DaemonIPCClient } from './DaemonIPC.js';

describe('DaemonIPC', () => {
  let workDir: string;
  let socketPath: string;
  let server: DaemonIPCServer;
  let client: DaemonIPCClient;

  beforeEach(() => {
    workDir = join(tmpdir(), `specnode-ipc-${randomUUID()}`);
    mkdirSync(workDir, { recursive: true });
    socketPath = process.platform === 'win32'
      ? `\\\\.\\pipe\\specnode-ipc-test-${randomUUID()}`
      : join(workDir, 'test.sock');
    server = new DaemonIPCServer(socketPath);
    client = new DaemonIPCClient(socketPath);
  });

  afterEach(async () => {
    client.disconnect();
    await server.stop();
    rmSync(workDir, { recursive: true, force: true });
  });

  it('server starts and stops', async () => {
    await server.start();
    expect(server.isListening()).toBe(true);
    await server.stop();
    expect(server.isListening()).toBe(false);
  });

  it('client connects to server', async () => {
    await server.start();
    await client.connect();
    expect(client.isConnected()).toBe(true);
  });

  it('handles request-response cycle', async () => {
    server.registerHandler('add', async (params) => {
      const { a, b } = params as { a: number; b: number };
      return { sum: a + b };
    });
    await server.start();
    await client.connect();

    const result = await client.call('add', { a: 3, b: 4 }) as any;
    expect(result.sum).toBe(7);
  });

  it('returns error for unknown method', async () => {
    await server.start();
    await client.connect();

    await expect(client.call('nonexistent')).rejects.toThrow('Unknown method');
  });

  it('returns error when handler throws', async () => {
    server.registerHandler('fail', async () => { throw new Error('intentional'); });
    await server.start();
    await client.connect();

    await expect(client.call('fail')).rejects.toThrow('intentional');
  });

  it('handles multiple sequential calls', async () => {
    server.registerHandler('echo', async (params) => params);
    await server.start();
    await client.connect();

    const r1 = await client.call('echo', { n: 1 }) as any;
    const r2 = await client.call('echo', { n: 2 }) as any;
    const r3 = await client.call('echo', { n: 3 }) as any;

    expect(r1.n).toBe(1);
    expect(r2.n).toBe(2);
    expect(r3.n).toBe(3);
  });

  it('handles concurrent calls', async () => {
    server.registerHandler('slow', async (params) => {
      await new Promise(r => setTimeout(r, 10));
      return params;
    });
    await server.start();
    await client.connect();

    const [r1, r2, r3] = await Promise.all([
      client.call('slow', { id: 'a' }),
      client.call('slow', { id: 'b' }),
      client.call('slow', { id: 'c' }),
    ]) as any[];

    expect(r1.id).toBe('a');
    expect(r2.id).toBe('b');
    expect(r3.id).toBe('c');
  });

  it('client throws when not connected', async () => {
    await expect(client.call('ping')).rejects.toThrow('Not connected');
  });

  it('multiple clients can connect', async () => {
    server.registerHandler('who', async (params) => params);
    await server.start();

    const client2 = new DaemonIPCClient(socketPath);
    await client.connect();
    await client2.connect();

    const r1 = await client.call('who', { id: 1 }) as any;
    const r2 = await client2.call('who', { id: 2 }) as any;

    expect(r1.id).toBe(1);
    expect(r2.id).toBe(2);

    client2.disconnect();
  });
});
