import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ProcessExecutor } from './ProcessExecutor.js';
import type { ToolCaller, ProgressReporter } from './ProcessExecutor.js';
import type { ManifestBuilder } from './ManifestBuilder.js';
import type { ProcessManifest, ProcessStep } from './types.js';

function makeStep(id: string, overrides: Partial<ProcessStep> = {}): ProcessStep {
  return {
    id,
    name: `Step ${id}`,
    tool: 'test_tool',
    server: 'test_server',
    parameters: { key: 'value' },
    status: 'pending',
    started_at: null,
    completed_at: null,
    output: null,
    output_file: null,
    error: null,
    blocked_by: [],
    ...overrides,
  };
}

function makeManifest(overrides: Partial<ProcessManifest> = {}): ProcessManifest {
  return {
    schema_version: 1,
    name: 'test-process',
    description: 'Test process',
    status: 'pending',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    steps: [
      makeStep('step-1'),
      makeStep('step-2', { blocked_by: ['step-1'] }),
    ],
    ...overrides,
  };
}

describe('ProcessExecutor', () => {
  let tempDir: string;
  let mockManifestBuilder: ManifestBuilder;
  let mockToolCaller: ToolCaller;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'executor-test-'));
    mockManifestBuilder = {
      updateManifest: vi.fn(),
      storeStepOutput: vi.fn(),
    } as unknown as ManifestBuilder;
    mockToolCaller = {
      callTool: vi.fn().mockResolvedValue('tool output'),
    };
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  function createExecutor(reporter?: ProgressReporter) {
    return new ProcessExecutor(mockManifestBuilder, mockToolCaller, { manifest_dir: tempDir }, reporter);
  }

  it('executes all steps sequentially', async () => {
    const executor = createExecutor();
    const manifest = makeManifest();
    const result = await executor.execute(manifest);
    expect(result.status).toBe('complete');
    expect(result.steps[0].status).toBe('complete');
    expect(result.steps[1].status).toBe('complete');
  });

  it('passes correct arguments to callTool', async () => {
    const executor = createExecutor();
    const manifest = makeManifest({
      steps: [makeStep('step-1', { server: 'github', tool: 'create_issue', parameters: { title: 'Bug' } })],
    });
    await executor.execute(manifest);
    expect(mockToolCaller.callTool).toHaveBeenCalledWith('github', 'create_issue', { title: 'Bug' });
  });

  it('halts on step failure and marks process as failed', async () => {
    (mockToolCaller.callTool as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce('ok')
      .mockRejectedValueOnce(new Error('Tool crashed'));
    const executor = createExecutor();
    const manifest = makeManifest();
    const result = await executor.execute(manifest);
    expect(result.status).toBe('failed');
    expect(result.steps[0].status).toBe('complete');
    expect(result.steps[1].status).toBe('failed');
    expect(result.steps[1].error).toBe('Tool crashed');
  });

  it('skips user-specified steps', async () => {
    const executor = createExecutor();
    const manifest = makeManifest({
      steps: [
        makeStep('step-1'),
        makeStep('step-2'),
      ],
    });
    const result = await executor.execute(manifest, new Set(['step-1']));
    expect(result.steps[0].status).toBe('skipped');
    expect(result.steps[1].status).toBe('complete');
  });

  it('stores step output in manifest', async () => {
    (mockToolCaller.callTool as ReturnType<typeof vi.fn>).mockResolvedValue('result data');
    const executor = createExecutor();
    const manifest = makeManifest({ steps: [makeStep('step-1')] });
    await executor.execute(manifest);
    expect(mockManifestBuilder.storeStepOutput).toHaveBeenCalledWith(manifest, 'step-1', 'result data');
  });

  it('sets timestamps on steps', async () => {
    const executor = createExecutor();
    const manifest = makeManifest({ steps: [makeStep('step-1')] });
    await executor.execute(manifest);
    expect(manifest.steps[0].started_at).toBeTruthy();
    expect(manifest.steps[0].completed_at).toBeTruthy();
    expect(manifest.steps[0].started_at!).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('persists manifest after each step', async () => {
    const executor = createExecutor();
    const manifest = makeManifest({ steps: [makeStep('step-1')] });
    await executor.execute(manifest);
    // updateManifest called: once for running status, once for step running, once for step complete, once for process complete
    expect((mockManifestBuilder.updateManifest as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('releases lock file after execution', async () => {
    const executor = createExecutor();
    const manifest = makeManifest({ steps: [makeStep('step-1')] });
    await executor.execute(manifest);
    const lockPath = join(tempDir, 'test-process.lock');
    expect(existsSync(lockPath)).toBe(false);
  });

  it('releases lock file even on failure', async () => {
    (mockToolCaller.callTool as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('fail'));
    const executor = createExecutor();
    const manifest = makeManifest({ steps: [makeStep('step-1')] });
    await executor.execute(manifest);
    const lockPath = join(tempDir, 'test-process.lock');
    expect(existsSync(lockPath)).toBe(false);
  });

  describe('findResumePoint', () => {
    it('returns first pending step', () => {
      const executor = createExecutor();
      const manifest = makeManifest({
        steps: [
          makeStep('step-1', { status: 'complete' }),
          makeStep('step-2', { status: 'pending' }),
          makeStep('step-3', { status: 'pending' }),
        ],
      });
      const result = executor.findResumePoint(manifest);
      expect(result).not.toBeNull();
      expect(result!.step.id).toBe('step-2');
      expect(result!.stepIndex).toBe(1);
    });

    it('returns first failed step', () => {
      const executor = createExecutor();
      const manifest = makeManifest({
        steps: [
          makeStep('step-1', { status: 'complete' }),
          makeStep('step-2', { status: 'failed' }),
        ],
      });
      const result = executor.findResumePoint(manifest);
      expect(result).not.toBeNull();
      expect(result!.step.id).toBe('step-2');
    });

    it('returns null when all steps complete', () => {
      const executor = createExecutor();
      const manifest = makeManifest({
        steps: [
          makeStep('step-1', { status: 'complete' }),
          makeStep('step-2', { status: 'complete' }),
        ],
      });
      const result = executor.findResumePoint(manifest);
      expect(result).toBeNull();
    });
  });

  describe('progress reporting', () => {
    it('calls reporter callbacks during execution', async () => {
      const reporter: ProgressReporter = {
        onStepStart: vi.fn(),
        onStepComplete: vi.fn(),
        onProcessComplete: vi.fn(),
      };
      const executor = createExecutor(reporter);
      const manifest = makeManifest({ steps: [makeStep('step-1')] });
      await executor.execute(manifest);
      expect(reporter.onStepStart).toHaveBeenCalledTimes(1);
      expect(reporter.onStepComplete).toHaveBeenCalledTimes(1);
      expect(reporter.onProcessComplete).toHaveBeenCalledTimes(1);
    });

    it('calls onProcessFailed on step failure', async () => {
      (mockToolCaller.callTool as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('boom'));
      const reporter: ProgressReporter = {
        onStepFailed: vi.fn(),
        onProcessFailed: vi.fn(),
      };
      const executor = createExecutor(reporter);
      const manifest = makeManifest({ steps: [makeStep('step-1')] });
      await executor.execute(manifest);
      expect(reporter.onStepFailed).toHaveBeenCalledTimes(1);
      expect(reporter.onProcessFailed).toHaveBeenCalledTimes(1);
    });
  });
});
