import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ValidationPipeline } from './ValidationPipeline.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Async exec signature accepted by the ValidationPipeline constructor. */
type AsyncExecFn = (
  command: string,
  options: { cwd: string },
) => Promise<{ stdout: string; stderr: string }>;

/** Create a mock exec that always resolves (tool succeeds). */
function makePassingExec(stdout = '', stderr = ''): AsyncExecFn {
  return vi.fn().mockResolvedValue({ stdout, stderr });
}

/** Create a mock exec that always rejects (tool fails). */
function makeFailingExec(stdout = '', stderr = '', code = 1): AsyncExecFn {
  return vi.fn().mockRejectedValue({ stdout, stderr, code });
}

/** Create a mock exec that resolves for the first N calls then rejects. */
function makeExecWithSequence(
  passes: number,
  failStdout = '',
  failStderr = '',
  failCode = 1,
): { exec: AsyncExecFn; mock: ReturnType<typeof vi.fn> } {
  const mock = vi.fn();
  for (let i = 0; i < passes; i++) {
    mock.mockResolvedValueOnce({ stdout: '', stderr: '' });
  }
  mock.mockRejectedValue({ stdout: failStdout, stderr: failStderr, code: failCode });
  return { exec: mock as unknown as AsyncExecFn, mock };
}

// ---------------------------------------------------------------------------
// ValidationPipeline
// ---------------------------------------------------------------------------

describe('ValidationPipeline', () => {
  let pipeline: ValidationPipeline;

  beforeEach(() => {
    // Default: no-arg pipeline (uses real exec — not used in unit tests below)
    pipeline = new ValidationPipeline();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // _truncateOutput — unit tests
  // -------------------------------------------------------------------------

  describe('_truncateOutput', () => {
    it('returns output unchanged when it has 50 lines or fewer', () => {
      const lines = Array.from({ length: 50 }, (_, i) => `line ${i + 1}`);
      const input = lines.join('\n');
      const result = pipeline._truncateOutput(input);
      expect(result).toBe(input);
    });

    it('truncates output exceeding 50 lines and appends marker', () => {
      const lines = Array.from({ length: 60 }, (_, i) => `line ${i + 1}`);
      const input = lines.join('\n');
      const result = pipeline._truncateOutput(input);

      const resultLines = result.split('\n');
      // 50 content lines + 1 truncation marker = 51 lines
      expect(resultLines).toHaveLength(51);
      expect(resultLines[50]).toBe('...[truncated]');
      // First and last content lines should be present
      expect(resultLines[0]).toBe('line 1');
      expect(resultLines[49]).toBe('line 50');
      // Line 51 of original should NOT be present
      expect(result).not.toContain('line 51');
    });

    it('returns empty string unchanged', () => {
      expect(pipeline._truncateOutput('')).toBe('');
    });

    it('returns single-line output unchanged', () => {
      expect(pipeline._truncateOutput('single line error')).toBe('single line error');
    });
  });

  // -------------------------------------------------------------------------
  // _resolveLabel — unit tests
  // -------------------------------------------------------------------------

  describe('_resolveLabel', () => {
    it('returns WARNING-AS-ERROR for eslint with "1 warning" in stdout', () => {
      expect(pipeline._resolveLabel('eslint', '✖ 1 warning found\n0 errors', '')).toBe(
        'FAILED: WARNING-AS-ERROR',
      );
    });

    it('returns WARNING-AS-ERROR for eslint with "3 warnings" in stderr', () => {
      expect(pipeline._resolveLabel('eslint', '', '3 warnings found')).toBe(
        'FAILED: WARNING-AS-ERROR',
      );
    });

    it('returns FAILED: ERROR for eslint hard lint errors (no "warning" keyword)', () => {
      expect(pipeline._resolveLabel('eslint', "Parsing error: unexpected token '='", '')).toBe(
        'FAILED: ERROR',
      );
    });

    it('returns FAILED: ERROR for tsc regardless of output content', () => {
      // tsc error messages sometimes contain "warning" in context — must NOT trigger WARNING-AS-ERROR
      expect(pipeline._resolveLabel('tsc', '', 'error TS2304: Cannot find name')).toBe(
        'FAILED: ERROR',
      );
      expect(pipeline._resolveLabel('tsc', 'warning: something', '')).toBe('FAILED: ERROR');
    });

    it('returns FAILED: ERROR for vitest regardless of output content', () => {
      expect(pipeline._resolveLabel('vitest', '2 warnings in test runner', '')).toBe(
        'FAILED: ERROR',
      );
    });

    it('does NOT label as WARNING-AS-ERROR when tsc output contains "warning" word', () => {
      // Regression guard: tsc errors that say something like "this may cause unexpected behavior warning"
      // must never be classified as WARNING-AS-ERROR
      expect(
        pipeline._resolveLabel('tsc', 'Some message containing 1 warning in a sentence', ''),
      ).toBe('FAILED: ERROR');
    });
  });

  // -------------------------------------------------------------------------
  // run() — tests with injected exec mock
  // -------------------------------------------------------------------------

  describe('run()', () => {
    const CWD = '/fake/project';

    it('returns passed=true when all three stages succeed', async () => {
      const exec = makePassingExec();
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      expect(result.passed).toBe(true);
      expect(result.stages).toHaveLength(3);
      expect(result.stages.every((s) => s.passed)).toBe(true);
      expect(result.failure).toBeUndefined();
      // exec should have been called 3 times (once per stage)
      expect(exec).toHaveBeenCalledTimes(3);
    });

    it('passes the correct cwd to each exec call', async () => {
      const exec = makePassingExec();
      const p = new ValidationPipeline(exec);

      await p.run(CWD);

      // All three calls should use the provided cwd
      const calls = vi.mocked(exec).mock.calls;
      expect(calls.every((call) => call[1].cwd === CWD)).toBe(true);
    });

    it('runs eslint with --max-warnings 0 flag', async () => {
      const exec = makePassingExec();
      const p = new ValidationPipeline(exec);

      await p.run(CWD);

      const firstCall = vi.mocked(exec).mock.calls[0];
      expect(firstCall[0]).toContain('--max-warnings 0');
    });

    it('halts pipeline and returns failure when ESLint fails with hard errors', async () => {
      const exec = makeFailingExec("Parsing error: unexpected token '='");
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      expect(result.passed).toBe(false);
      expect(result.stages).toHaveLength(1);
      expect(result.failure?.stage).toBe('eslint');
      expect(result.failure?.label).toBe('FAILED: ERROR');
      // tsc and vitest should NOT have been called
      expect(exec).toHaveBeenCalledTimes(1);
    });

    it('labels ESLint failure as WARNING-AS-ERROR when output contains warning count', async () => {
      const exec = makeFailingExec('1 warning found\n  no-console: console statement on line 5');
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      expect(result.passed).toBe(false);
      expect(result.failure?.stage).toBe('eslint');
      expect(result.failure?.label).toBe('FAILED: WARNING-AS-ERROR');
    });

    it('halts at tsc when ESLint passes but tsc fails', async () => {
      const { exec } = makeExecWithSequence(
        1,
        '',
        'error TS2304: Cannot find name',
        1,
      );
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      expect(result.passed).toBe(false);
      expect(result.stages).toHaveLength(2);
      expect(result.stages[0].passed).toBe(true); // eslint
      expect(result.failure?.stage).toBe('tsc');
      expect(result.failure?.label).toBe('FAILED: ERROR');
      // vitest should NOT have been called
      expect(exec).toHaveBeenCalledTimes(2);
    });

    it('halts at vitest when lint and tsc pass but tests fail', async () => {
      const { exec } = makeExecWithSequence(2, '3 tests failed', '', 1);
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      expect(result.passed).toBe(false);
      expect(result.stages).toHaveLength(3);
      expect(result.stages[0].passed).toBe(true); // eslint
      expect(result.stages[1].passed).toBe(true); // tsc
      expect(result.failure?.stage).toBe('vitest');
      expect(result.failure?.label).toBe('FAILED: ERROR');
      expect(exec).toHaveBeenCalledTimes(3);
    });

    it('truncates failure output exceeding 50 lines', async () => {
      const longOutput = Array.from({ length: 80 }, (_, i) => `error line ${i + 1}`).join('\n');
      const exec = makeFailingExec(longOutput, '', 1);
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      expect(result.failure?.output).toContain('...[truncated]');
      const outputLines = result.failure!.output!.split('\n');
      // 50 content lines + 1 truncation marker
      expect(outputLines).toHaveLength(51);
    });

    it('includes full output when failure output is under 50 lines', async () => {
      const shortOutput = Array.from({ length: 5 }, (_, i) => `error line ${i + 1}`).join('\n');
      const exec = makeFailingExec(shortOutput, '', 1);
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      expect(result.failure?.output).not.toContain('...[truncated]');
      expect(result.failure?.output).toBe(shortOutput);
    });

    it('does not expose output for passing stages', async () => {
      const { exec } = makeExecWithSequence(1, 'error TS0001: fail', '', 1);
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      // ESLint passed — its output should not be surfaced
      expect(result.stages[0].output).toBeUndefined();
      // tsc failed — its output should be present
      expect(result.failure?.output).toBeDefined();
    });

    it('tsc failure with output containing "warning" is still labeled FAILED: ERROR', async () => {
      // Regression guard: tsc messages that mention "warning" must not trigger WARNING-AS-ERROR
      const { exec } = makeExecWithSequence(
        1,
        '',
        '2 warnings issued (hypothetical tsc message)',
        1,
      );
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      expect(result.failure?.stage).toBe('tsc');
      expect(result.failure?.label).toBe('FAILED: ERROR');
    });

    it('combines stdout and stderr in failure output', async () => {
      const exec = makeFailingExec('stdout error line', 'stderr error line', 1);
      const p = new ValidationPipeline(exec);

      const result = await p.run(CWD);

      expect(result.failure?.output).toContain('stdout error line');
      expect(result.failure?.output).toContain('stderr error line');
    });
  });
});
