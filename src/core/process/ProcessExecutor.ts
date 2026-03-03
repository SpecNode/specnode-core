/**
 * ProcessExecutor — Sequential step execution engine with SIGINT handling and resume.
 *
 * Design notes:
 * - [H:C3-8] This method mutates the input manifest object in-place.
 * - [H:C3-1] SIGINT during atomic write is an accepted residual risk.
 * - [H:C3-2] Lock file TOCTOU race: <1ms window, accepted for single-user CLI.
 * - [H:C1-5] process.kill(pid, 0) works on Windows with Node.js 20+.
 */

import { existsSync, writeFileSync, readFileSync, unlinkSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import type { ManifestBuilder } from './ManifestBuilder.js';
import type { ProcessManifest, ProcessStep, ProcessConfig } from './types.js';
import { DEFAULT_PROCESS_CONFIG } from './types.js';

/** Interface for MCP tool invocation (constructor-injected, not singleton). */
export interface ToolCaller {
  callTool(serverName: string, toolName: string, args: Record<string, unknown>): Promise<unknown>;
}

/** Progress reporting callbacks. */
export interface ProgressReporter {
  onStepStart?(step: ProcessStep, index: number, total: number): void;
  onStepComplete?(step: ProcessStep, index: number, total: number): void;
  onStepFailed?(step: ProcessStep, index: number, total: number, error: string): void;
  onStepSkipped?(step: ProcessStep, index: number, total: number): void;
  onProcessComplete?(manifest: ProcessManifest): void;
  onProcessFailed?(manifest: ProcessManifest, failedStep: ProcessStep): void;
}

/** No-op reporter used as default. */
export const SILENT_REPORTER: ProgressReporter = {};

export class ProcessExecutor {
  private readonly manifestBuilder: ManifestBuilder;
  private readonly toolCaller: ToolCaller;
  private readonly config: ProcessConfig;
  private readonly reporter: ProgressReporter;
  private shutdownRequested = false;
  private sigintHandler: (() => void) | null = null;

  constructor(
    manifestBuilder: ManifestBuilder,
    toolCaller: ToolCaller,
    config?: Partial<ProcessConfig>,
    reporter?: ProgressReporter,
  ) {
    this.manifestBuilder = manifestBuilder;
    this.toolCaller = toolCaller;
    this.config = { ...DEFAULT_PROCESS_CONFIG, ...config };
    this.reporter = reporter ?? SILENT_REPORTER;
  }

  /**
   * Execute a process manifest. [H:C3-8] Mutates input manifest in-place.
   * [H:C4-4] SIGINT: sets flag, marks interrupted, saves, does NOT call process.exit().
   */
  async execute(manifest: ProcessManifest, skipStepIds?: Set<string>): Promise<ProcessManifest> {
    const lockPath = this._getLockPath(manifest.name);
    this._acquireLock(lockPath);

    this.shutdownRequested = false;
    this.sigintHandler = () => { this.shutdownRequested = true; };
    process.on('SIGINT', this.sigintHandler);

    try {
      manifest.status = 'running';
      this.manifestBuilder.updateManifest(manifest);

      const runnableSteps = this._getRunnableSteps(manifest, skipStepIds);

      for (let i = 0; i < runnableSteps.length; i++) {
        if (this.shutdownRequested) {
          manifest.status = 'interrupted';
          const runningStep = manifest.steps.find((s) => s.status === 'running');
          if (runningStep) runningStep.status = 'interrupted';
          this.manifestBuilder.updateManifest(manifest);
          return manifest;
        }

        const step = runnableSteps[i];
        if (!this._areDependenciesMet(step, manifest)) continue;

        const totalSteps = runnableSteps.length;
        step.status = 'running';
        step.started_at = new Date().toISOString();
        this.reporter.onStepStart?.(step, i, totalSteps);
        this.manifestBuilder.updateManifest(manifest);

        try {
          const result = await this.toolCaller.callTool(step.server, step.tool, step.parameters);
          const output = typeof result === 'string' ? result : JSON.stringify(result);
          step.status = 'complete';
          step.completed_at = new Date().toISOString();
          this.manifestBuilder.storeStepOutput(manifest, step.id, output);
          this.manifestBuilder.updateManifest(manifest);
          this.reporter.onStepComplete?.(step, i, totalSteps);
        } catch (err) {
          step.status = 'failed';
          step.completed_at = new Date().toISOString();
          step.error = (err as Error).message;
          manifest.status = 'failed';
          this.manifestBuilder.updateManifest(manifest);
          this.reporter.onStepFailed?.(step, i, totalSteps, step.error);
          this.reporter.onProcessFailed?.(manifest, step);
          return manifest;
        }
      }

      manifest.status = 'complete';
      this.manifestBuilder.updateManifest(manifest);
      this.reporter.onProcessComplete?.(manifest);
      return manifest;
    } finally {
      if (this.sigintHandler) {
        process.removeListener('SIGINT', this.sigintHandler);
        this.sigintHandler = null;
      }
      this._releaseLock(lockPath);
    }
  }

  /**
   * Find first pending or failed step for resume.
   */
  findResumePoint(manifest: ProcessManifest): { stepIndex: number; step: ProcessStep } | null {
    for (let i = 0; i < manifest.steps.length; i++) {
      const step = manifest.steps[i];
      if (step.status === 'pending' || step.status === 'failed') {
        return { stepIndex: i, step };
      }
    }
    return null;
  }

  private _getRunnableSteps(manifest: ProcessManifest, skipStepIds?: Set<string>): ProcessStep[] {
    const runnable: ProcessStep[] = [];
    for (const step of manifest.steps) {
      if (skipStepIds?.has(step.id)) {
        step.status = 'skipped';
        continue;
      }
      if (step.status === 'pending' || step.status === 'failed') {
        runnable.push(step);
      }
    }
    return runnable;
  }

  private _areDependenciesMet(step: ProcessStep, manifest: ProcessManifest): boolean {
    if (step.blocked_by.length === 0) return true;
    return step.blocked_by.every((depId) => {
      const dep = manifest.steps.find((s) => s.id === depId);
      return dep && (dep.status === 'complete' || dep.status === 'skipped');
    });
  }

  private _getLockPath(name: string): string {
    return join(this.config.manifest_dir, `${name}.lock`);
  }

  /**
   * Acquire PID-based lock. [H:C3-2] TOCTOU <1ms. [H:C1-5] Windows compatible.
   */
  private _acquireLock(lockPath: string): void {
    if (existsSync(lockPath)) {
      const content = readFileSync(lockPath, 'utf-8').trim();
      const pid = parseInt(content, 10);
      if (!isNaN(pid)) {
        try {
          process.kill(pid, 0);
          throw new Error(`Process '${lockPath}' is locked by PID ${pid}. Another execution is running.`);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ESRCH') {
            unlinkSync(lockPath);
          } else {
            throw err;
          }
        }
      }
    }
    const dir = dirname(lockPath);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(lockPath, String(process.pid), 'utf-8');
  }

  private _releaseLock(lockPath: string): void {
    try {
      if (existsSync(lockPath)) unlinkSync(lockPath);
    } catch { /* best effort */ }
  }
}
