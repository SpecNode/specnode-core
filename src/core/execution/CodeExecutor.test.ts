import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import { CodeExecutor, type CodeLanguage } from './CodeExecutor.js';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

let spawnHandler: (cmd: string, args: string[], opts: any) => any;

vi.mock('child_process', () => ({
  spawn: (...args: any[]) => spawnHandler(args[0], args[1], args[2]),
}));

vi.mock('tree-kill', () => ({
  default: vi.fn((_pid: number, _signal: string, cb: (err?: Error) => void) => cb()),
}));

vi.mock('fs', () => ({
  writeFileSync: vi.fn(),
  mkdirSync: vi.fn(),
  rmSync: vi.fn(),
}));

vi.mock('crypto', () => ({
  randomUUID: () => 'exec-test-uuid',
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeChild(exitCode: number, stdout = '', stderr = '') {
  const child = new EventEmitter() as any;
  child.pid = 42;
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
  child.pid = 77;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  return child;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CodeExecutor', () => {
  describe('isSupported', () => {
    const executor = new CodeExecutor();

    it('recognizes javascript', () => {
      expect(executor.isSupported('javascript')).toBe(true);
    });

    it('recognizes typescript', () => {
      expect(executor.isSupported('typescript')).toBe(true);
    });

    it('recognizes python', () => {
      expect(executor.isSupported('python')).toBe(true);
    });

    it('recognizes shell', () => {
      expect(executor.isSupported('shell')).toBe(true);
    });

    it('rejects unknown language', () => {
      expect(executor.isSupported('ruby')).toBe(false);
    });
  });

  describe('execute — success', () => {
    it('executes javascript and captures output', async () => {
      spawnHandler = (cmd: string) => {
        expect(cmd).toBe('node');
        return makeChild(0, 'Hello from JS');
      };
      const executor = new CodeExecutor();
      const result = await executor.execute({
        language: 'javascript',
        code: 'console.log("Hello from JS")',
      });
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toBe('Hello from JS');
      expect(result.language).toBe('javascript');
      expect(result.timedOut).toBe(false);
    });

    it('executes typescript using npx tsx', async () => {
      spawnHandler = (cmd: string) => {
        expect(cmd).toBe('npx');
        return makeChild(0, 'TS output');
      };
      const executor = new CodeExecutor();
      const result = await executor.execute({
        language: 'typescript',
        code: 'console.log("TS output")',
      });
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toBe('TS output');
    });

    it('executes python using python3', async () => {
      spawnHandler = (cmd: string) => {
        expect(cmd).toBe('python3');
        return makeChild(0, 'Python output');
      };
      const executor = new CodeExecutor();
      const result = await executor.execute({
        language: 'python',
        code: 'print("Python output")',
      });
      expect(result.exitCode).toBe(0);
    });

    it('executes shell using bash', async () => {
      spawnHandler = (cmd: string) => {
        expect(cmd).toBe('bash');
        return makeChild(0, 'Shell output');
      };
      const executor = new CodeExecutor();
      const result = await executor.execute({
        language: 'shell',
        code: 'echo "Shell output"',
      });
      expect(result.exitCode).toBe(0);
    });
  });

  describe('execute — errors', () => {
    it('returns error for unsupported language', async () => {
      const executor = new CodeExecutor();
      const result = await executor.execute({
        language: 'ruby' as CodeLanguage,
        code: 'puts "hello"',
      });
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('Unsupported language');
    });

    it('captures stderr on non-zero exit', async () => {
      spawnHandler = () => makeChild(1, '', 'SyntaxError: Unexpected token');
      const executor = new CodeExecutor();
      const result = await executor.execute({
        language: 'javascript',
        code: 'invalid{{{',
      });
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('SyntaxError');
    });

    it('handles spawn error', async () => {
      const child = new EventEmitter() as any;
      child.pid = 1;
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      spawnHandler = () => {
        process.nextTick(() => child.emit('error', new Error('ENOENT: node not found')));
        return child;
      };
      const executor = new CodeExecutor();
      const result = await executor.execute({
        language: 'javascript',
        code: 'console.log(1)',
      });
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('ENOENT');
    });
  });

  describe('execute — timeout', () => {
    it('kills process tree on timeout', async () => {
      vi.useFakeTimers();
      spawnHandler = () => hangingChild();
      const executor = new CodeExecutor();
      const promise = executor.execute({
        language: 'javascript',
        code: 'while(true){}',
        timeoutMs: 100,
      });
      vi.advanceTimersByTime(200);
      const result = await promise;
      expect(result.timedOut).toBe(true);
      expect(result.exitCode).toBe(1);
      const treeKill = (await import('tree-kill')).default;
      expect(treeKill).toHaveBeenCalledWith(77, 'SIGKILL', expect.any(Function));
      vi.useRealTimers();
    });
  });

  describe('execute — output truncation', () => {
    it('truncates output beyond maxOutputBytes', async () => {
      const bigOutput = 'x'.repeat(5000);
      spawnHandler = () => makeChild(0, bigOutput);
      const executor = new CodeExecutor();
      const result = await executor.execute({
        language: 'javascript',
        code: 'console.log("x".repeat(5000))',
        maxOutputBytes: 500,
      });
      expect(result.truncated).toBe(true);
      expect(result.stdout.length).toBeLessThanOrEqual(500);
    });
  });

  describe('execute — environment isolation', () => {
    it('passes minimal env by default', async () => {
      let capturedOpts: any;
      spawnHandler = (_cmd: string, _args: string[], opts: any) => {
        capturedOpts = opts;
        return makeChild(0);
      };
      const executor = new CodeExecutor();
      await executor.execute({ language: 'javascript', code: '' });
      expect(capturedOpts.env.PATH).toBeDefined();
      // Should NOT have the full process.env
      expect(Object.keys(capturedOpts.env).length).toBeLessThanOrEqual(5);
    });

    it('merges custom env variables', async () => {
      let capturedOpts: any;
      spawnHandler = (_cmd: string, _args: string[], opts: any) => {
        capturedOpts = opts;
        return makeChild(0);
      };
      const executor = new CodeExecutor();
      await executor.execute({
        language: 'javascript',
        code: '',
        env: { MY_VAR: 'hello' },
      });
      expect(capturedOpts.env.MY_VAR).toBe('hello');
    });
  });

  describe('execute — args', () => {
    it('passes arguments to the runtime', async () => {
      let capturedArgs: string[];
      spawnHandler = (_cmd: string, args: string[]) => {
        capturedArgs = args;
        return makeChild(0);
      };
      const executor = new CodeExecutor();
      await executor.execute({
        language: 'javascript',
        code: 'console.log(process.argv)',
        args: ['--flag', 'value'],
      });
      expect(capturedArgs!).toContain('--flag');
      expect(capturedArgs!).toContain('value');
    });
  });

  describe('utility methods', () => {
    it('getTempDir returns a string', () => {
      const executor = new CodeExecutor();
      expect(typeof executor.getTempDir()).toBe('string');
    });

    it('cleanup does not throw', () => {
      const executor = new CodeExecutor();
      expect(() => executor.cleanup()).not.toThrow();
    });
  });

  describe('execute — durationMs tracking', () => {
    it('tracks duration', async () => {
      spawnHandler = () => makeChild(0, 'ok');
      const executor = new CodeExecutor();
      const result = await executor.execute({
        language: 'javascript',
        code: 'console.log("ok")',
      });
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });
  });
});
