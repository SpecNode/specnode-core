import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { mkdirSync, rmSync, existsSync } from 'fs';
import { DaemonManager } from './DaemonManager.js';
import { DaemonIPCClient } from './DaemonIPC.js';

describe('DaemonManager', () => {
  let workDir: string;
  let daemon: DaemonManager;
  let socketPath: string;
  let pidFile: string;

  beforeEach(() => {
    workDir = join(tmpdir(), `specnode-daemon-${randomUUID()}`);
    mkdirSync(workDir, { recursive: true });
    // Use named pipe on Windows, socket file on Unix
    socketPath = process.platform === 'win32'
      ? `\\\\.\\pipe\\specnode-test-${randomUUID()}`
      : join(workDir, 'daemon.sock');
    pidFile = join(workDir, 'daemon.pid');
    daemon = new DaemonManager({ socketPath, pidFile });
  });

  afterEach(async () => {
    await daemon.stop().catch(() => {});
    rmSync(workDir, { recursive: true, force: true });
  });

  it('starts and stops', async () => {
    expect(daemon.getStatus()).toBe('stopped');
    await daemon.start();
    expect(daemon.getStatus()).toBe('running');
    await daemon.stop();
    expect(daemon.getStatus()).toBe('stopped');
  });

  it('writes and removes PID file', async () => {
    await daemon.start();
    expect(existsSync(pidFile)).toBe(true);
    await daemon.stop();
    expect(existsSync(pidFile)).toBe(false);
  });

  it('throws on double start', async () => {
    await daemon.start();
    await expect(daemon.start()).rejects.toThrow('already running');
  });

  it('stop is idempotent', async () => {
    await daemon.start();
    await daemon.stop();
    await daemon.stop(); // Should not throw
    expect(daemon.getStatus()).toBe('stopped');
  });

  it('getInfo returns daemon info', async () => {
    await daemon.start();
    const info = daemon.getInfo();
    expect(info.pid).toBe(process.pid);
    expect(info.status).toBe('running');
    expect(info.socketPath).toBe(socketPath);
    expect(info.startedAt).toBeTruthy();
  });

  it('getUptime returns positive when running', async () => {
    await daemon.start();
    // Small delay to ensure nonzero uptime
    await new Promise(r => setTimeout(r, 10));
    expect(daemon.getUptime()).toBeGreaterThan(0);
  });

  it('emits lifecycle events', async () => {
    const events: string[] = [];
    daemon.on('starting', () => events.push('starting'));
    daemon.on('started', () => events.push('started'));
    daemon.on('stopping', () => events.push('stopping'));
    daemon.on('stopped', () => events.push('stopped'));

    await daemon.start();
    await daemon.stop();

    expect(events).toEqual(['starting', 'started', 'stopping', 'stopped']);
  });

  it('registers custom IPC handler', async () => {
    daemon.registerHandler('echo', async (params) => ({ echoed: params }));
    await daemon.start();

    const client = new DaemonIPCClient(socketPath);
    await client.connect();
    const result = await client.call('echo', { msg: 'hello' }) as any;
    expect(result.echoed).toEqual({ msg: 'hello' });
    client.disconnect();
  });
});
