/**
 * ValidationPipeline — Zero-Tolerance Serial Code Quality Pipeline
 *
 * Runs three quality gates in strict sequence:
 *   1. ESLint  — `npx eslint . --max-warnings 0`  (warnings treated as errors)
 *   2. tsc     — `npx tsc --noEmit`                (binary pass/fail by exit code)
 *   3. vitest  — `npx vitest run`                  (binary pass/fail by exit code)
 *
 * Behaviour:
 * - Pipeline halts on the first tool failure and returns the error details.
 * - Output logs are ONLY surfaced when a tool fails.
 * - Failed tool output is truncated to the first 50 lines to expose root causes.
 * - ESLint failures containing "warnings" in output are labelled "WARNING-AS-ERROR".
 *
 * Spinner/status lines are written to stderr to keep stdout clean for
 * machine-readable callers. On success the terminal is left clean.
 */

import { exec as nodeExec } from 'child_process';
import { promisify } from 'util';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PipelineStage = 'eslint' | 'tsc' | 'vitest';

export interface StageResult {
  /** Name of the stage that was executed. */
  stage: PipelineStage;
  /** True when the tool exited with code 0. */
  passed: boolean;
  /**
   * Human-readable failure label.
   * - "FAILED: WARNING-AS-ERROR" — ESLint exited because warnings exceeded limit.
   * - "FAILED: ERROR"            — Hard lint/compile/test error.
   * Undefined when the stage passed.
   */
  label?: 'FAILED: WARNING-AS-ERROR' | 'FAILED: ERROR';
  /**
   * Truncated combined output (stdout + stderr) shown only on failure.
   * Limited to the first 50 lines; truncation marker appended when cut.
   */
  output?: string;
}

export interface PipelineResult {
  /** True when all three stages passed. */
  passed: boolean;
  /** Results for every stage that was executed (stops at first failure). */
  stages: StageResult[];
  /** The stage result that caused the failure, if any. */
  failure?: StageResult;
}

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

/** Async exec signature — accepts command and options, returns {stdout, stderr}. */
type AsyncExecFn = (
  command: string,
  options: { cwd: string },
) => Promise<{ stdout: string; stderr: string }>;

// ---------------------------------------------------------------------------
// Stage definitions
// ---------------------------------------------------------------------------

interface StageDef {
  name: PipelineStage;
  command: string;
  label: string;
}

const STAGES: StageDef[] = [
  {
    name: 'eslint',
    command: 'npx eslint . --max-warnings 0',
    label: 'Lint  (ESLint)',
  },
  {
    name: 'tsc',
    command: 'npx tsc --noEmit',
    label: 'Types (tsc)',
  },
  {
    name: 'vitest',
    command: 'npx vitest run',
    label: 'Tests (vitest)',
  },
];

// Maximum output lines surfaced to the caller on failure.
const MAX_OUTPUT_LINES = 50;

// ---------------------------------------------------------------------------
// ValidationPipeline
// ---------------------------------------------------------------------------

export class ValidationPipeline {
  private readonly _exec: AsyncExecFn;

  /**
   * @param execFn - Optional async exec function. Defaults to `promisify(exec)`.
   *   Injected in tests to avoid spawning real child processes.
   */
  constructor(execFn?: AsyncExecFn) {
    this._exec = execFn ?? (promisify(nodeExec) as AsyncExecFn);
  }

  /**
   * Runs the full lint → type-check → test pipeline in the given directory.
   *
   * Each stage is executed with `child_process.exec`. The pipeline halts
   * at the first non-zero exit and returns the truncated error output.
   *
   * @param cwd - Working directory for all tool invocations.
   * @returns A `PipelineResult` describing which stages ran and what failed.
   */
  async run(cwd: string): Promise<PipelineResult> {
    const stageResults: StageResult[] = [];

    for (const stageDef of STAGES) {
      this._writeStatus(`  Running: ${stageDef.label} ...`);

      const result = await this._runStage(stageDef, cwd);
      stageResults.push(result);

      if (!result.passed) {
        this._clearStatus();
        return {
          passed: false,
          stages: stageResults,
          failure: result,
        };
      }
    }

    this._clearStatus();
    return {
      passed: true,
      stages: stageResults,
    };
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Executes a single pipeline stage and returns its result.
   */
  private async _runStage(stageDef: StageDef, cwd: string): Promise<StageResult> {
    let stdout = '';
    let stderr = '';
    let exitCode = 0;

    try {
      const output = await this._exec(stageDef.command, { cwd });
      stdout = output.stdout;
      stderr = output.stderr;
    } catch (err: unknown) {
      // exec rejects on non-zero exit — capture output from the error object
      exitCode = 1;
      const execError = err as { stdout?: string; stderr?: string; code?: number };
      stdout = execError.stdout ?? '';
      stderr = execError.stderr ?? '';
      if (execError.code !== undefined && execError.code !== null) {
        exitCode = execError.code;
      }
    }

    if (exitCode === 0) {
      return { stage: stageDef.name, passed: true };
    }

    // Stage failed — build the result with truncated output and failure label
    const combined = [stdout, stderr].filter(Boolean).join('\n');
    const truncatedOutput = this._truncateOutput(combined);
    const label = this._resolveLabel(stageDef.name, stdout, stderr);

    return {
      stage: stageDef.name,
      passed: false,
      label,
      output: truncatedOutput,
    };
  }

  /**
   * Truncates combined tool output to `MAX_OUTPUT_LINES` lines.
   * Appends a truncation marker when lines were cut.
   */
  _truncateOutput(combined: string): string {
    const lines = combined.split('\n');
    if (lines.length <= MAX_OUTPUT_LINES) {
      return combined;
    }
    const truncated = lines.slice(0, MAX_OUTPUT_LINES);
    truncated.push('...[truncated]');
    return truncated.join('\n');
  }

  /**
   * Resolves the failure label for a given stage and its output.
   *
   * ESLint: "WARNING-AS-ERROR" when output contains the ESLint warnings summary.
   * tsc:    Exit-code-only — never scan for "warning" in tsc output.
   * vitest: Exit-code-only.
   */
  _resolveLabel(
    stage: PipelineStage,
    stdout: string,
    stderr: string,
  ): 'FAILED: WARNING-AS-ERROR' | 'FAILED: ERROR' {
    if (stage === 'eslint') {
      // ESLint structured output includes a line like "1 warning" or "2 warnings"
      // Match the canonical pattern: one or more digits followed by " warning"
      const combined = stdout + stderr;
      if (/\d+ warnings?/.test(combined)) {
        return 'FAILED: WARNING-AS-ERROR';
      }
    }
    // tsc and vitest: rely solely on exit code — never classify as warning
    return 'FAILED: ERROR';
  }

  /**
   * Writes a transient status line to stderr.
   * Uses carriage return so the next write overwrites it on TTY terminals.
   */
  private _writeStatus(message: string): void {
    if (process.stderr.isTTY) {
      process.stderr.write(`\r${message}`);
    } else {
      process.stderr.write(`${message}\n`);
    }
  }

  /**
   * Clears the current status line on TTY terminals by overwriting with spaces.
   */
  private _clearStatus(): void {
    if (process.stderr.isTTY) {
      process.stderr.write('\r' + ' '.repeat(60) + '\r');
    }
  }
}
