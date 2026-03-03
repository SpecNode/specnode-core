import { spawn } from 'child_process';
import treeKill from 'tree-kill';
import { BufferedStream } from './BufferedStream.js';

/** Result returned by CommandRunner.run() */
export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

interface CommandRunnerOptions {
  /** Maximum time in milliseconds to wait for the process to complete. Default: 120000 (2 minutes). */
  timeoutMs?: number;
}

/**
 * CommandRunner spawns child processes with:
 * - Configurable timeout (default 120s)
 * - tree-kill for reliable process tree cleanup on timeout/cancel
 * - BufferedStream integration for stdout/stderr capture
 *
 * Uses child_process.spawn (not exec) to avoid shell buffer limits and to enable
 * tree-kill termination of the full process tree.
 */
export class CommandRunner {
  private readonly timeoutMs: number;

  constructor(options: CommandRunnerOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 120_000;
  }

  /**
   * Runs a shell command in the specified working directory.
   * Returns a CommandResult with captured stdout/stderr, exit code, and timing.
   *
   * On timeout, the entire process tree is killed via SIGKILL (not process.kill,
   * which would leave zombie children).
   */
  async run(command: string, cwd: string): Promise<CommandResult> {
    const stdoutStream = new BufferedStream('stdout');
    const stderrStream = new BufferedStream('stderr');
    const startTime = Date.now();

    return new Promise<CommandResult>((resolve) => {
      const child = spawn(command, {
        cwd,
        shell: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      // Capture stdout and stderr via BufferedStream
      child.stdout?.on('data', (chunk: Buffer) => {
        stdoutStream.write(chunk);
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        stderrStream.write(chunk);
      });

      let settled = false;

      const settle = (result: CommandResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };

      // Process completion handler
      child.on('close', (code: number | null) => {
        settle({
          exitCode: code ?? 1,
          stdout: stdoutStream.getOutput(),
          stderr: stderrStream.getOutput(),
          timedOut: false,
          durationMs: Date.now() - startTime,
        });
      });

      child.on('error', (err: Error) => {
        settle({
          exitCode: 1,
          stdout: stdoutStream.getOutput(),
          stderr: err.message,
          timedOut: false,
          durationMs: Date.now() - startTime,
        });
      });

      // Timeout: kill the entire process tree with SIGKILL
      // tree-kill is used (not process.kill) because process.kill only kills the
      // shell parent, leaving zombie grandchild processes.
      const timer = setTimeout(() => {
        if (settled) return;
        const pid = child.pid;
        if (pid !== undefined) {
          treeKill(pid, 'SIGKILL', (err) => {
            if (err) {
              console.warn(`[CommandRunner] tree-kill failed for PID ${pid}: ${err.message}`);
            }
          });
        }
        settle({
          exitCode: 1,
          stdout: stdoutStream.getOutput(),
          stderr: stderrStream.getOutput(),
          timedOut: true,
          durationMs: Date.now() - startTime,
        });
      }, this.timeoutMs);

      // Ensure the timer doesn't prevent Node from exiting
      if (timer.unref) timer.unref();
    });
  }
}
