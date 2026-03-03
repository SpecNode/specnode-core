import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ProcessSheetRenderer } from './ProcessSheetRenderer.js';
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
    description: 'A test process workflow',
    status: 'pending',
    created_at: '2026-02-28T12:00:00.000Z',
    updated_at: '2026-02-28T12:00:00.000Z',
    steps: [
      makeStep('step-1', { server: 'github', tool: 'create_issue' }),
      makeStep('step-2', { server: 'slack', tool: 'send_message' }),
    ],
    ...overrides,
  };
}

describe('ProcessSheetRenderer', () => {
  let tempDir: string;
  let renderer: ProcessSheetRenderer;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'renderer-test-'));
    renderer = new ProcessSheetRenderer({ manifest_dir: tempDir });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('includes process name in header', () => {
    const output = renderer.render(makeManifest());
    expect(output).toContain('# Process Sheet: test-process');
  });

  it('includes step table with tool assignments', () => {
    const output = renderer.render(makeManifest());
    expect(output).toContain('| # | Step | Tool | Server | Parameters |');
    expect(output).toContain('create_issue');
    expect(output).toContain('send_message');
    expect(output).toContain('github');
    expect(output).toContain('slack');
  });

  it('includes risk assessment section', () => {
    const output = renderer.render(makeManifest());
    expect(output).toContain('## Risk Assessment');
  });

  it('flags skipped/unmatched steps in risk assessment', () => {
    const manifest = makeManifest({
      steps: [
        makeStep('step-1', { tool: 'UNMATCHED', server: 'UNMATCHED' }),
        makeStep('step-2'),
      ],
    });
    const output = renderer.render(manifest);
    expect(output).toContain('unmatched');
  });

  it('flags placeholder parameters', () => {
    const manifest = makeManifest({
      steps: [
        makeStep('step-1', { parameters: { repo: '<REQUIRED: GitHub repository name>' } }),
      ],
    });
    const output = renderer.render(manifest);
    expect(output).toContain('placeholder');
  });

  it('includes description in output', () => {
    const output = renderer.render(makeManifest());
    expect(output).toContain('A test process workflow');
  });

  it('shows server list in header', () => {
    const output = renderer.render(makeManifest());
    expect(output).toContain('**Servers:** github, slack');
  });

  it('writeSheet writes markdown file to disk', () => {
    const manifest = makeManifest();
    const path = renderer.writeSheet(manifest);
    expect(existsSync(path)).toBe(true);
    const content = readFileSync(path, 'utf-8');
    expect(content).toContain('# Process Sheet: test-process');
  });

  describe('renderStatus', () => {
    it('shows step-level status with icons', () => {
      const manifest = makeManifest({
        steps: [
          makeStep('step-1', { status: 'complete' }),
          makeStep('step-2', { status: 'failed', error: 'Network error' }),
        ],
      });
      const output = renderer.renderStatus(manifest);
      expect(output).toContain('[complete]');
      expect(output).toContain('[failed]');
      expect(output).toContain('Network error');
    });

    it('shows progress summary', () => {
      const manifest = makeManifest({
        steps: [
          makeStep('step-1', { status: 'complete' }),
          makeStep('step-2', { status: 'pending' }),
        ],
      });
      const output = renderer.renderStatus(manifest);
      expect(output).toContain('1/2 steps complete');
    });
  });

  describe('risk assessment', () => {
    it('shows all-clear when no risks', () => {
      const manifest = makeManifest({
        steps: [
          makeStep('step-1', { parameters: { simple: 'value' } }),
        ],
      });
      const output = renderer.render(manifest);
      expect(output).toContain('All tools verified available');
      expect(output).toContain('No unresolved parameters');
    });
  });
});
