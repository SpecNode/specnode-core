import { spawn } from 'child_process';
import { writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import treeKill from 'tree-kill';
import { BufferedStream } from './BufferedStream.js';

export type CodeLanguage = 'javascript' | 'typescript' | 'python' | 'shell';

export interface CodeExecutionConfig {
  /** Language of the code snippet. */
  language: CodeLanguage;
  /** The code to execute. */
  code: string;
  /** Maximum execution time in milliseconds. Default: 10000. */
  timeoutMs?: number;
  /** Maximum output size in bytes. Default: 512KB. */
  maxOutputBytes?: number;
  /** Environment variables available to the code. */
  env?: Record<string, string>;
  /** Working directory (for file-relative operations). Default: temp dir. */
  cwd?: string;
  /** Arguments passed to the code (e.g., process.argv in Node). */
  args?: string[];
}

export interface CodeExecutionResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
  truncated: boolean;
  language: CodeLanguage;
  /** Path to the temp file that was executed (cleaned up after execution). */
  tempFile?: string;
}

/** Maps language to file extension and runtime command. */
const LANGUAGE_CONFIG: Record<CodeLanguage, { ext: string; cmd: (file: string, args: string[]) => string[] }> = {
  javascript: {
    ext: '.js',
    cmd: (file, args) => ['node', file, ...args],
  },
  typescript: {
    ext: '.ts',
    cmd: (file, args) => ['npx', 'tsx', file, ...args],
  },
  python: {
    ext: '.py',
    cmd: (file, args) => ['python3', file, ...args],
  },
  shell: {
    ext: '.sh',
    cmd: (file, args) => ['bash', file, ...args],
  },
};

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_OUTPUT = 524_288; // 512 KB

/**
 * CodeExecutor runs code snippets in sandboxed child processes.
 *
 * - Writes code to a temporary file, executes with the appropriate runtime
 * - Enforces timeout with full process-tree cleanup
 * - Captures and optionally truncates stdout/stderr
 * - Cleans up temp files after execution
 * - Environment isolation (minimal env by default)
 */
export class CodeExecutor {
  private tempDir: string;

  constructor() {
    this.tempDir = join(tmpdir(), 'specnode-exec');
    mkdirSync(this.tempDir, { recursive: true });
  }

  /**
   * Validates that the requested language is supported.
   */
  isSupported(language: string): language is CodeLanguage {
    return language in LANGUAGE_CONFIG;
  }

  /**
   * Executes a code snippet and returns the result.
   */
  async execute(config: CodeExecutionConfig): Promise<CodeExecutionResult> {
    const {
      language,
      code,
      timeoutMs = DEFAULT_TIMEOUT_MS,
      maxOutputBytes = DEFAULT_MAX_OUTPUT,
      env = {},
      cwd,
      args = [],
    } = config;

    if (!this.isSupported(language)) {
      return {
        exitCode: 1,
        stdout: '',
        stderr: `Unsupported language: ${language}`,
        timedOut: false,
        durationMs: 0,
        truncated: false,
        language,
      };
    }

    // Write code to temp file
    const langConfig = LANGUAGE_CONFIG[language];
    const fileId = randomUUID();
    const tempFile = join(this.tempDir, `exec-${fileId}${langConfig.ext}`);

    try {
      writeFileSync(tempFile, code, 'utf-8');
    } catch (err: any) {
      return {
        exitCode: 1,
        stdout: '',
        stderr: `Failed to write temp file: ${err.message}`,
        timedOut: false,
        durationMs: 0,
        truncated: false,
        language,
      };
    }

    const cmdParts = langConfig.cmd(tempFile, args);
    const [cmd, ...cmdArgs] = cmdParts;

    const stdoutStream = new BufferedStream('stdout');
    const stderrStream = new BufferedStream('stderr');
    const startTime = Date.now();
    let totalBytes = 0;
    let truncated = false;

    try {
      return await new Promise<CodeExecutionResult>((resolve) => {
        const child = spawn(cmd, cmdArgs, {
          cwd: cwd ?? this.tempDir,
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: {
            PATH: process.env.PATH ?? '',
            HOME: process.env.HOME ?? process.env.USERPROFILE ?? '',
            TMPDIR: this.tempDir,
            ...env,
          },
        });

        child.stdout?.on('data', (chunk: Buffer) => {
          if (truncated) return;
          totalBytes += chunk.length;
          if (totalBytes > maxOutputBytes) {
            truncated = true;
            const remaining = maxOutputBytes - (totalBytes - chunk.length);
            if (remaining > 0) stdoutStream.write(chunk.subarray(0, remaining));
          } else {
            stdoutStream.write(chunk);
          }
        });

        child.stderr?.on('data', (chunk: Buffer) => {
          if (truncated) return;
          totalBytes += chunk.length;
          if (totalBytes > maxOutputBytes) {
            truncated = true;
            const remaining = maxOutputBytes - (totalBytes - chunk.length);
            if (remaining > 0) stderrStream.write(chunk.subarray(0, remaining));
          } else {
            stderrStream.write(chunk);
          }
        });

        let settled = false;

        const settle = (result: CodeExecutionResult) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(result);
        };

        child.on('close', (code: number | null) => {
          settle({
            exitCode: code ?? 1,
            stdout: stdoutStream.getOutput(),
            stderr: stderrStream.getOutput(),
            timedOut: false,
            durationMs: Date.now() - startTime,
            truncated,
            language,
          });
        });

        child.on('error', (err: Error) => {
          settle({
            exitCode: 1,
            stdout: stdoutStream.getOutput(),
            stderr: err.message,
            timedOut: false,
            durationMs: Date.now() - startTime,
            truncated,
            language,
          });
        });

        const timer = setTimeout(() => {
          if (settled) return;
          const pid = child.pid;
          if (pid !== undefined) {
            treeKill(pid, 'SIGKILL', (err) => {
              if (err) {
                console.warn(`[CodeExecutor] tree-kill failed for PID ${pid}: ${err.message}`);
              }
            });
          }
          settle({
            exitCode: 1,
            stdout: stdoutStream.getOutput(),
            stderr: stderrStream.getOutput(),
            timedOut: true,
            durationMs: Date.now() - startTime,
            truncated,
            language,
          });
        }, timeoutMs);

        if (timer.unref) timer.unref();
      });
    } finally {
      // Cleanup temp file
      try {
        rmSync(tempFile, { force: true });
      } catch {
        // Best-effort cleanup
      }
    }
  }

  /** Returns the temp directory used for code files. */
  getTempDir(): string {
    return this.tempDir;
  }

  /** Cleans up the entire temp directory. */
  cleanup(): void {
    try {
      rmSync(this.tempDir, { recursive: true, force: true });
    } catch {
      // Best-effort
    }
  }
}
