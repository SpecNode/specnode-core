export type SandboxPolicy = 'strict' | 'permissive' | 'custom';

export interface SandboxConfig {
  /** Working directory for the sandboxed process. */
  cwd: string;
  /** Maximum execution time in milliseconds. Default: 30000. */
  timeoutMs?: number;
  /** Maximum output size in bytes before truncation. Default: 1MB. */
  maxOutputBytes?: number;
  /** Environment variables available inside the sandbox. */
  env?: Record<string, string>;
  /** Whether to inherit the parent process environment. Default: false. */
  inheritEnv?: boolean;
  /** Policy controlling which commands are allowed. */
  policy?: SandboxPolicy;
  /** Explicit allow-list of command prefixes (used with 'custom' policy). */
  allowedCommands?: string[];
  /** Explicit deny-list of command patterns (applied in all policies). */
  deniedPatterns?: RegExp[];
}

export interface SandboxResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
  truncated: boolean;
  /** The policy that was active during execution. */
  policy: SandboxPolicy;
}

export interface SandboxSession {
  id: string;
  config: SandboxConfig;
  status: 'idle' | 'running' | 'completed' | 'killed';
  createdAt: string;
}

/** Default denied patterns that are always blocked regardless of policy. */
export const DEFAULT_DENIED_PATTERNS: RegExp[] = [
  /rm\s+(-rf?|--force)\s+\//,        // rm -rf /
  /mkfs\./,                           // filesystem format
  /dd\s+if=.*of=\/dev\//,             // raw device write
  /:\(\)\s*\{\s*:\|:\s*&\s*\}\s*;:/,  // fork bomb
  /shutdown|reboot|halt|poweroff/,     // system power
  /chmod\s+(-R\s+)?0?777\s+\//,       // recursive chmod 777 on root
];
