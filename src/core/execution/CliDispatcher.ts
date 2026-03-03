/**
 * CliDispatcher — Multi-model orchestration via local CLI tools.
 *
 * Dispatches prompts to locally-installed AI CLIs (Gemini, Codex) and
 * captures their output programmatically. Enables Opus-as-orchestrator
 * to delegate work to other models without API keys or SDK integration.
 *
 * This is Layer 1 of #104 Orchestrator Engine — works within existing
 * CLIs via shell dispatch. Layer 2 (v3.0) adds DB, Model Scout, and
 * standalone CLI.
 *
 * Model Registry:
 *   Gemini: gemini-3-flash (CHEAPEST), gemini-3.1-pro (EXPENSIVE)
 *   Codex:  gpt-5.1-codex-mini (CHEAPEST), gpt-5.1-codex-max (MODERATE),
 *           gpt-5.2-codex (MODERATE), gpt-5.2 (MODERATE),
 *           gpt-5.3-codex (EXPENSIVE)
 *
 * Usage:
 *   const dispatcher = new CliDispatcher();
 *   const result = await dispatcher.dispatch({
 *     provider: 'gemini',
 *     prompt: 'Analyze this code for bugs',
 *     context: fileContents,
 *     model: 'gemini-3-flash',
 *   });
 */

import { spawn } from 'child_process';
import { readFile, unlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Supported CLI providers. */
export type CliProvider = 'gemini' | 'codex';

/** Suitability tiers from command specs, mapped to providers. */
export type Suitability = 'CHEAPEST' | 'MODERATE' | 'EXPENSIVE';

/** Model descriptor in the registry. */
export interface ModelEntry {
  /** Model ID passed to the CLI. */
  id: string;
  /** Which CLI provider runs this model. */
  provider: CliProvider;
  /** Default suitability tier this model serves. */
  tier: Suitability;
  /** Human-readable label. */
  label: string;
}

/** Options for dispatching a prompt to a CLI provider. */
export interface DispatchOptions {
  /** Which CLI to use. */
  provider: CliProvider;
  /** The prompt/instruction to send. */
  prompt: string;
  /** Optional context to prepend (file contents, code, etc.). */
  context?: string;
  /** Working directory for the CLI process. */
  cwd?: string;
  /** Timeout in milliseconds. Default: 120_000 (2 min). */
  timeoutMs?: number;
  /** Model ID from the registry. Uses tier default if omitted. */
  model?: string;
}

/** Result from a CLI dispatch. */
export interface DispatchResult {
  /** Whether the dispatch succeeded. */
  ok: boolean;
  /** The CLI's text output (last message / stdout). */
  output: string;
  /** Error message if dispatch failed. */
  error?: string;
  /** Which provider was used. */
  provider: CliProvider;
  /** Model that was used. */
  model?: string;
  /** Wall-clock duration in milliseconds. */
  durationMs: number;
  /** Exit code from the CLI process. */
  exitCode: number | null;
}

/** Provider routing configuration. */
export interface ProviderRoute {
  provider: CliProvider;
  model: string;
}

// ---------------------------------------------------------------------------
// Model Registry
// ---------------------------------------------------------------------------

/** All models available for CLI dispatch. */
export const MODEL_REGISTRY: ModelEntry[] = [
  // Gemini models (via Gemini CLI)
  { id: 'gemini-3-flash-preview',   provider: 'gemini', tier: 'CHEAPEST',  label: 'Gemini 3 Flash' },
  { id: 'gemini-3.1-pro-preview',   provider: 'gemini', tier: 'EXPENSIVE', label: 'Gemini 3.1 Pro' },
  { id: 'gemini-2.5-flash',         provider: 'gemini', tier: 'CHEAPEST',  label: 'Gemini 2.5 Flash' },
  { id: 'gemini-2.5-pro',           provider: 'gemini', tier: 'MODERATE',  label: 'Gemini 2.5 Pro' },

  // Codex models (via Codex CLI)
  { id: 'gpt-5.1-codex-mini', provider: 'codex', tier: 'CHEAPEST',  label: 'GPT-5.1 Codex Mini' },
  { id: 'gpt-5.1-codex-max',  provider: 'codex', tier: 'MODERATE',  label: 'GPT-5.1 Codex Max' },
  { id: 'gpt-5.2',            provider: 'codex', tier: 'MODERATE',  label: 'GPT-5.2' },
  { id: 'gpt-5.2-codex',      provider: 'codex', tier: 'MODERATE',  label: 'GPT-5.2 Codex' },
  { id: 'gpt-5.3-codex',      provider: 'codex', tier: 'EXPENSIVE', label: 'GPT-5.3 Codex' },
];

/** Lookup a model by ID. */
export function findModel(id: string): ModelEntry | undefined {
  return MODEL_REGISTRY.find(m => m.id === id);
}

/** List all models for a given provider. */
export function modelsForProvider(provider: CliProvider): ModelEntry[] {
  return MODEL_REGISTRY.filter(m => m.provider === provider);
}

/** List all models at a given suitability tier. */
export function modelsForTier(tier: Suitability): ModelEntry[] {
  return MODEL_REGISTRY.filter(m => m.tier === tier);
}

// ---------------------------------------------------------------------------
// Default suitability routing
// ---------------------------------------------------------------------------

/** Default model per tier — first match from registry. */
const DEFAULT_ROUTES: Record<Suitability, ProviderRoute> = {
  CHEAPEST:  { provider: 'gemini', model: 'gemini-3-flash-preview' },
  MODERATE:  { provider: 'codex',  model: 'gpt-5.2-codex' },
  EXPENSIVE: { provider: 'codex',  model: 'gpt-5.3-codex' },
};

// ---------------------------------------------------------------------------
// CliDispatcher
// ---------------------------------------------------------------------------

export class CliDispatcher {
  private routes: Record<Suitability, ProviderRoute>;

  constructor(routes?: Partial<Record<Suitability, ProviderRoute>>) {
    this.routes = { ...DEFAULT_ROUTES, ...routes };
  }

  /**
   * Resolve a suitability tier to a provider route.
   */
  routeFromSuitability(suitability: Suitability): ProviderRoute {
    return this.routes[suitability];
  }

  /**
   * Dispatch using suitability tier — resolves provider + model automatically.
   */
  async dispatchBySuitability(
    suitability: Suitability,
    prompt: string,
    options?: Omit<DispatchOptions, 'provider' | 'prompt' | 'model'>,
  ): Promise<DispatchResult> {
    const route = this.routeFromSuitability(suitability);
    return this.dispatch({
      ...options,
      provider: route.provider,
      model: route.model,
      prompt,
    });
  }

  /**
   * Dispatch a prompt to a CLI provider and return the result.
   */
  async dispatch(options: DispatchOptions): Promise<DispatchResult> {
    const start = Date.now();
    const timeout = options.timeoutMs ?? 120_000;

    try {
      switch (options.provider) {
        case 'gemini':
          return await this.dispatchGemini(options, start, timeout);
        case 'codex':
          return await this.dispatchCodex(options, start, timeout);
        default:
          return {
            ok: false,
            output: '',
            error: `Unknown provider: ${options.provider}`,
            provider: options.provider,
            durationMs: Date.now() - start,
            exitCode: null,
          };
      }
    } catch (err) {
      return {
        ok: false,
        output: '',
        error: err instanceof Error ? err.message : String(err),
        provider: options.provider,
        durationMs: Date.now() - start,
        exitCode: null,
      };
    }
  }

  /**
   * Dispatch via Gemini CLI.
   * Context is piped via stdin, prompt via -p flag.
   */
  private dispatchGemini(
    options: DispatchOptions,
    start: number,
    timeout: number,
  ): Promise<DispatchResult> {
    const model = options.model ?? 'gemini-3-flash-preview';
    const args = ['-p', options.prompt, '-o', 'text', '-m', model];

    return this.exec('gemini', args, {
      provider: 'gemini',
      model,
      start,
      timeout,
      cwd: options.cwd,
      stdin: options.context,
    });
  }

  /**
   * Dispatch via Codex CLI.
   * Full prompt (context + instruction) is piped via stdin with `-`.
   */
  private async dispatchCodex(
    options: DispatchOptions,
    start: number,
    timeout: number,
  ): Promise<DispatchResult> {
    const model = options.model ?? 'gpt-5.2-codex';
    const outFile = join(tmpdir(), `sn-codex-${randomUUID()}.txt`);
    const fullPrompt = options.context
      ? `${options.context}\n\n---\nINSTRUCTION: ${options.prompt}`
      : options.prompt;

    const args = [
      'exec',
      '-',
      '--ephemeral',
      '--color', 'never',
      '-o', outFile,
      '-c', `model="${model}"`,
    ];

    const result = await this.exec('codex', args, {
      provider: 'codex',
      model,
      start,
      timeout,
      cwd: options.cwd,
      stdin: fullPrompt,
    });

    // Codex writes the clean last message to -o file
    try {
      const fileOutput = await readFile(outFile, 'utf-8');
      if (fileOutput.trim()) {
        result.output = fileOutput.trim();
      }
    } catch {
      // File may not exist if codex failed; use stdout capture
    }

    // Cleanup
    try { await unlink(outFile); } catch { /* ignore */ }

    return result;
  }

  /**
   * Escape an argument for shell usage on Windows.
   */
  private shellEscape(arg: string): string {
    if (/[\s"&|<>^]/.test(arg)) {
      return `"${arg.replace(/"/g, '\\"')}"`;
    }
    return arg;
  }

  /**
   * Low-level exec wrapper with timeout and stream capture.
   * Uses spawn with shell: true so CLIs on the user's PATH are found.
   */
  private exec(
    command: string,
    args: string[],
    meta: {
      provider: CliProvider;
      model?: string;
      start: number;
      timeout: number;
      cwd?: string;
      stdin?: string;
    },
  ): Promise<DispatchResult> {
    return new Promise((resolve) => {
      const escapedArgs = args.map(a => this.shellEscape(a));
      const fullCommand = `${command} ${escapedArgs.join(' ')}`;

      const proc = spawn(fullCommand, [], {
        cwd: meta.cwd,
        shell: true,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];

      proc.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
      proc.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

      const timer = setTimeout(() => {
        proc.kill('SIGTERM');
      }, meta.timeout);

      proc.on('close', (exitCode) => {
        clearTimeout(timer);
        const durationMs = Date.now() - meta.start;
        const stdout = Buffer.concat(stdoutChunks).toString('utf-8');
        const stderr = Buffer.concat(stderrChunks).toString('utf-8');

        if (exitCode !== 0 && !stdout.trim()) {
          resolve({
            ok: false,
            output: stderr.trim(),
            error: `Process exited with code ${exitCode}`,
            provider: meta.provider,
            model: meta.model,
            durationMs,
            exitCode,
          });
          return;
        }

        const cleaned = this.cleanOutput(stdout, meta.provider);

        resolve({
          ok: true,
          output: cleaned,
          provider: meta.provider,
          model: meta.model,
          durationMs,
          exitCode,
        });
      });

      proc.on('error', (err) => {
        clearTimeout(timer);
        resolve({
          ok: false,
          output: '',
          error: err.message,
          provider: meta.provider,
          model: meta.model,
          durationMs: Date.now() - meta.start,
          exitCode: null,
        });
      });

      if (meta.stdin && proc.stdin) {
        proc.stdin.write(meta.stdin);
        proc.stdin.end();
      }
    });
  }

  /**
   * Strip CLI progress indicators and chrome from output.
   */
  private cleanOutput(raw: string, provider: CliProvider): string {
    let output = raw;

    if (provider === 'codex') {
      const lines = output.split('\n');
      const cleaned: string[] = [];
      let skipHeader = true;

      for (const line of lines) {
        const trimmed = line.trim();
        if (skipHeader && (trimmed === 'codex' || trimmed === '')) {
          continue;
        }
        skipHeader = false;
        if (trimmed === 'tokens used' || /^\d[\d,]*$/.test(trimmed)) {
          continue;
        }
        cleaned.push(line);
      }
      output = cleaned.join('\n').trim();
    }

    if (provider === 'gemini') {
      const lines = output.split('\n');
      const cleaned = lines.filter(line => {
        const t = line.trim();
        return (
          t !== 'Loaded cached credentials.' &&
          !t.startsWith('Invalid hook event name:')
        );
      });
      output = cleaned.join('\n').trim();
    }

    return output;
  }
}
