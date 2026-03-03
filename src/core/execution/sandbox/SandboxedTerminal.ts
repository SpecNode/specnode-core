import { spawn, type ChildProcess } from 'child_process';
import treeKill from 'tree-kill';
import { randomUUID } from 'crypto';
import { BufferedStream } from '../BufferedStream.js';
import {
  type SandboxConfig,
  type SandboxResult,
  type SandboxSession,
  type SandboxPolicy,
  DEFAULT_DENIED_PATTERNS,
} from './types.js';

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_OUTPUT = 1_048_576; // 1 MB

/**
 * SandboxedTerminal provides isolated command execution with:
 * - Policy-based command filtering (strict/permissive/custom)
 * - Environment isolation (no parent env leakage by default)
 * - Output truncation to prevent memory exhaustion
 * - Timeout with full process-tree cleanup
 * - Session tracking for audit/replay
 */
export class SandboxedTerminal {
  private sessions: Map<string, SandboxSession> = new Map();
  private activeProcesses: Map<string, ChildProcess> = new Map();

  /**
   * Validates a command against the policy and denied patterns.
   * Returns null if allowed, or a rejection reason string.
   */
  validateCommand(command: string, config: SandboxConfig): string | null {
    const policy = config.policy ?? 'strict';

    // Always check denied patterns
    const deniedPatterns = [
      ...DEFAULT_DENIED_PATTERNS,
      ...(config.deniedPatterns ?? []),
    ];
    for (const pattern of deniedPatterns) {
      if (pattern.test(command)) {
        return `Command blocked by denied pattern: ${pattern.source}`;
      }
    }

    if (policy === 'strict') {
      // Strict: only allow simple, safe commands
      const safePatterns = [
        /^(echo|cat|ls|dir|pwd|head|tail|wc|grep|find|which|where|type)\b/,
        /^(node|npm|npx|tsc|vitest|jest|python|python3|pip)\b/,
        /^(git\s+(status|log|diff|show|branch|tag))\b/,
      ];
      const isSafe = safePatterns.some((p) => p.test(command.trim()));
      if (!isSafe) {
        return `Command not in strict allow-list: ${command.split(/\s/)[0]}`;
      }
    } else if (policy === 'custom') {
      const allowed = config.allowedCommands ?? [];
      if (allowed.length === 0) {
        return 'Custom policy requires allowedCommands list';
      }
      const isAllowed = allowed.some((prefix) =>
        command.trim().startsWith(prefix)
      );
      if (!isAllowed) {
        return `Command not in custom allow-list`;
      }
    }
    // 'permissive' allows everything not explicitly denied

    return null;
  }

  /**
   * Executes a command inside the sandbox.
   * Returns a SandboxResult with captured output, timing, and policy info.
   */
  async execute(command: string, config: SandboxConfig): Promise<SandboxResult> {
    const policy = config.policy ?? 'strict';
    const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxOutputBytes = config.maxOutputBytes ?? DEFAULT_MAX_OUTPUT;

    // Validate command against policy
    const rejection = this.validateCommand(command, config);
    if (rejection) {
      return {
        exitCode: 126,
        stdout: '',
        stderr: rejection,
        timedOut: false,
        durationMs: 0,
        truncated: false,
        policy,
      };
    }

    // Create session
    const session: SandboxSession = {
      id: randomUUID(),
      config,
      status: 'running',
      createdAt: new Date().toISOString(),
    };
    this.sessions.set(session.id, session);

    // Build environment
    const env = config.inheritEnv
      ? { ...process.env, ...(config.env ?? {}) }
      : { PATH: process.env.PATH ?? '', ...(config.env ?? {}) };

    const stdoutStream = new BufferedStream('stdout');
    const stderrStream = new BufferedStream('stderr');
    const startTime = Date.now();
    let totalBytes = 0;
    let truncated = false;

    return new Promise<SandboxResult>((resolve) => {
      const child = spawn(command, {
        cwd: config.cwd,
        shell: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: env as NodeJS.ProcessEnv,
      });

      this.activeProcesses.set(session.id, child);

      child.stdout?.on('data', (chunk: Buffer) => {
        if (truncated) return;
        totalBytes += chunk.length;
        if (totalBytes > maxOutputBytes) {
          truncated = true;
          const remaining = maxOutputBytes - (totalBytes - chunk.length);
          if (remaining > 0) {
            stdoutStream.write(chunk.subarray(0, remaining));
          }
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
          if (remaining > 0) {
            stderrStream.write(chunk.subarray(0, remaining));
          }
        } else {
          stderrStream.write(chunk);
        }
      });

      let settled = false;

      const settle = (result: SandboxResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.activeProcesses.delete(session.id);
        session.status = result.timedOut ? 'killed' : 'completed';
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
          policy,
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
          policy,
        });
      });

      const timer = setTimeout(() => {
        if (settled) return;
        const pid = child.pid;
        if (pid !== undefined) {
          treeKill(pid, 'SIGKILL', (err) => {
            if (err) {
              console.warn(`[SandboxedTerminal] tree-kill failed for PID ${pid}: ${err.message}`);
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
          policy,
        });
      }, timeoutMs);

      if (timer.unref) timer.unref();
    });
  }

  /**
   * Kills an active sandbox session by ID.
   * Returns true if the session was found and killed, false otherwise.
   */
  kill(sessionId: string): boolean {
    const child = this.activeProcesses.get(sessionId);
    if (!child || child.pid === undefined) return false;

    treeKill(child.pid, 'SIGKILL', () => {});
    this.activeProcesses.delete(sessionId);

    const session = this.sessions.get(sessionId);
    if (session) session.status = 'killed';

    return true;
  }

  /** Returns all tracked sessions. */
  getSessions(): SandboxSession[] {
    return Array.from(this.sessions.values());
  }

  /** Returns a specific session by ID, or undefined. */
  getSession(id: string): SandboxSession | undefined {
    return this.sessions.get(id);
  }

  /** Returns count of currently active (running) processes. */
  activeCount(): number {
    return this.activeProcesses.size;
  }
}
