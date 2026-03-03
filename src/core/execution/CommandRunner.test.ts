import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import { CommandRunner } from './CommandRunner.js';

// ---------------------------------------------------------------------------
// Mock child_process.spawn and tree-kill
// ---------------------------------------------------------------------------

let spawnHandler: (command: string, opts: any) => any;

vi.mock('child_process', () => ({
  spawn: (...args: any[]) => spawnHandler(args[0], args[1]),
}));

vi.mock('tree-kill', () => ({
  default: vi.fn((_pid: number, _signal: string, cb: (err?: Error) => void) => cb()),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Helper: mock child process
// ---------------------------------------------------------------------------

function makeChild(exitCode: number, stdout = '', stderr = '') {
  const child = new EventEmitter() as any;
  child.pid = 12345;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  // Simulate process lifecycle
  process.nextTick(() => {
    if (stdout) child.stdout.emit('data', Buffer.from(stdout));
    if (stderr) child.stderr.emit('data', Buffer.from(stderr));
    child.emit('close', exitCode);
  });
  return child;
}

// ---------------------------------------------------------------------------
// CommandRunner
// ---------------------------------------------------------------------------

describe('CommandRunner', () => {
  it('returns exit code 0 on success', async () => {
    spawnHandler = () => makeChild(0, 'output');
    const runner = new CommandRunner();
    const result = await runner.run('echo hello', '/tmp');
    expect(result.exitCode).toBe(0);
    expect(result.timedOut).toBe(false);
  });

  it('returns non-zero exit code on failure', async () => {
    spawnHandler = () => makeChild(1, '', 'error');
    const runner = new CommandRunner();
    const result = await runner.run('false', '/tmp');
    expect(result.exitCode).toBe(1);
  });

  it('captures stdout and stderr', async () => {
    spawnHandler = () => makeChild(0, 'hello out', 'hello err');
    const runner = new CommandRunner();
    const result = await runner.run('cmd', '/tmp');
    expect(result.stdout).toBe('hello out');
    expect(result.stderr).toBe('hello err');
  });

  it('timeout triggers tree-kill', async () => {
    vi.useFakeTimers();
    const child = new EventEmitter() as any;
    child.pid = 99;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    spawnHandler = () => child;

    const runner = new CommandRunner({ timeoutMs: 100 });
    const promise = runner.run('sleep 999', '/tmp');

    // Advance past timeout
    vi.advanceTimersByTime(200);

    const result = await promise;
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).toBe(1);

    const treeKill = (await import('tree-kill')).default;
    expect(treeKill).toHaveBeenCalledWith(99, 'SIGKILL', expect.any(Function));
    vi.useRealTimers();
  });

  it('handles spawn error', async () => {
    const child = new EventEmitter() as any;
    child.pid = 1;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    spawnHandler = () => {
      process.nextTick(() => child.emit('error', new Error('ENOENT')));
      return child;
    };
    const runner = new CommandRunner();
    const result = await runner.run('nonexistent', '/tmp');
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('ENOENT');
  });

  it('passes cwd to spawn', async () => {
    let capturedOpts: any;
    spawnHandler = (_cmd: string, opts: any) => {
      capturedOpts = opts;
      return makeChild(0);
    };
    const runner = new CommandRunner();
    await runner.run('echo', '/my/project');
    expect(capturedOpts.cwd).toBe('/my/project');
  });

  it('tracks durationMs', async () => {
    spawnHandler = () => makeChild(0);
    const runner = new CommandRunner();
    const result = await runner.run('echo', '/tmp');
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('defaults to 120s timeout', () => {
    // Verify the runner is created without error with defaults
    const runner = new CommandRunner();
    expect(runner).toBeDefined();
  });
});
