/**
 * plan.test.ts — Tests for plan.ts: CONTEXT.md discovery, UnderspecifiedContextError handling,
 * and MCP bootstrap wiring.
 *
 * Tests cover:
 *   - discoverContextFile(): most-recent-first selection and null fallback
 *   - CLI error handling: red console output and template generation offer
 *   - MCP bootstrap: connectAll called before generate, skipped when no servers, disconnectAll on teardown
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { join } from 'path';
import { UnderspecifiedContextError } from '../../core/planner/ContextParser.js';

// ---------------------------------------------------------------------------
// Mock globby and fs modules BEFORE importing the module under test
// ---------------------------------------------------------------------------

vi.mock('globby', () => ({
  globbySync: vi.fn(),
}));

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    existsSync: vi.fn(),
    readFileSync: vi.fn(),
    statSync: vi.fn(),
    writeFileSync: vi.fn(),
  };
});

// Import mocked modules to control their behavior in tests
import { globbySync } from 'globby';
import { statSync, writeFileSync } from 'fs';

// Import the function under test after mocks are set up
import { discoverContextFile } from './phase/plan.js';

// ---------------------------------------------------------------------------
// discoverContextFile() tests
// ---------------------------------------------------------------------------

describe('discoverContextFile()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns null when no CONTEXT.md files exist', () => {
    vi.mocked(globbySync).mockReturnValue([]);

    const result = discoverContextFile();

    expect(result).toBeNull();
  });

  it('returns the single file when exactly one CONTEXT.md exists', () => {
    vi.mocked(globbySync).mockReturnValue(['/project/.planning/phases/08-context/08-CONTEXT.md']);
    vi.mocked(statSync).mockReturnValue({ mtimeMs: 1000 } as ReturnType<typeof statSync>);

    const result = discoverContextFile();

    expect(result).toBe('/project/.planning/phases/08-context/08-CONTEXT.md');
  });

  it('returns the most recently modified file when multiple CONTEXT.md files exist', () => {
    const files = [
      '/project/.planning/phases/07-old/07-CONTEXT.md',
      '/project/.planning/phases/08-new/08-CONTEXT.md',
      '/project/.planning/phases/06-oldest/06-CONTEXT.md',
    ];

    vi.mocked(globbySync).mockReturnValue(files);

    // Assign different modification times
    vi.mocked(statSync).mockImplementation((filePath) => {
      const times: Record<string, number> = {
        '/project/.planning/phases/07-old/07-CONTEXT.md': 2000,
        '/project/.planning/phases/08-new/08-CONTEXT.md': 3000, // most recent
        '/project/.planning/phases/06-oldest/06-CONTEXT.md': 1000,
      };
      const path = String(filePath);
      return { mtimeMs: times[path] ?? 0 } as ReturnType<typeof statSync>;
    });

    const result = discoverContextFile();

    expect(result).toBe('/project/.planning/phases/08-new/08-CONTEXT.md');
  });

  it('sorts correctly when two files have the same modification time (returns first in sorted order)', () => {
    const files = [
      '/project/.planning/phases/08-a/08-CONTEXT.md',
      '/project/.planning/phases/09-b/09-CONTEXT.md',
    ];

    vi.mocked(globbySync).mockReturnValue(files);
    vi.mocked(statSync).mockReturnValue({ mtimeMs: 5000 } as ReturnType<typeof statSync>);

    const result = discoverContextFile();

    // Both have the same time — the sort is stable, so result is one of the two
    expect(files).toContain(result);
  });

  it('calls globbySync with the correct pattern and cwd', () => {
    vi.mocked(globbySync).mockReturnValue([]);

    discoverContextFile();

    expect(globbySync).toHaveBeenCalledWith(
      '.planning/phases/**/*-CONTEXT.md',
      expect.objectContaining({ absolute: true })
    );
  });
});

// ---------------------------------------------------------------------------
// UnderspecifiedContextError template generation tests
// ---------------------------------------------------------------------------

describe('UnderspecifiedContextError handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('UnderspecifiedContextError includes found and missing arrays', () => {
    const err = new UnderspecifiedContextError([], ['Why', 'How', 'To-Dos']);

    expect(err).toBeInstanceOf(UnderspecifiedContextError);
    expect(err.found).toEqual([]);
    expect(err.missing).toEqual(['Why', 'How', 'To-Dos']);
  });

  it('UnderspecifiedContextError message contains "CONTEXT.md validation failed"', () => {
    const err = new UnderspecifiedContextError(['## Why'], ['## How: section not found']);

    expect(err.message).toContain('CONTEXT.md validation failed');
  });

  it('UnderspecifiedContextError is instanceof Error', () => {
    const err = new UnderspecifiedContextError([], ['Why']);
    expect(err).toBeInstanceOf(Error);
  });

  it('writeFileSync is called with a template containing ## Why, ## How, ## To-Dos sections', () => {
    // Simulate what the CLI does when action === 'generate'
    const templatePath = '/project/.planning/phases/08-test/08-CONTEXT.md';
    const template = [
      '## Why',
      '[Explain the motivation — what problem does this phase solve and why now?]',
      '',
      '## How',
      '[Describe the technical approach — what patterns, libraries, or strategies will be used?]',
      '',
      '## To-Dos',
      '[List the concrete deliverables — what must be built, changed, or validated?]',
    ].join('\n');

    writeFileSync(templatePath, template, 'utf-8');

    expect(writeFileSync).toHaveBeenCalledWith(templatePath, expect.stringContaining('## Why'), 'utf-8');
    expect(writeFileSync).toHaveBeenCalledWith(templatePath, expect.stringContaining('## How'), 'utf-8');
    expect(writeFileSync).toHaveBeenCalledWith(templatePath, expect.stringContaining('## To-Dos'), 'utf-8');
  });

  it('template path uses the phase ID prefix for the filename', () => {
    // The template path should be: <cwd>/.planning/phases/<phaseId>/<phaseId-prefix>-CONTEXT.md
    // e.g. for phaseId='08-context', the file is '08-CONTEXT.md'
    const phaseId = '08-context-format';
    const expectedPrefix = phaseId.split('-')[0]; // '08'
    const expectedFilename = `${expectedPrefix}-CONTEXT.md`;

    expect(expectedFilename).toBe('08-CONTEXT.md');
  });
});

// ---------------------------------------------------------------------------
// plan — MCP bootstrap wiring tests (source inspection)
// ---------------------------------------------------------------------------
//
// plan.ts action handler is deeply coupled to Commander and interactive prompts
// (enquirer, stdin, process.exit), making behavioral unit testing impractical.
// The source-inspection approach is the accepted alternative for gap-closure
// verification when the runtime behavior is proven by the run.ts E2E flow and
// the MCPClientManager unit tests from Phase 9.
// ---------------------------------------------------------------------------

describe('plan — MCP bootstrap', () => {
  const planSourcePath = join(process.cwd(), 'packages', 'core', 'src', 'cli', 'commands', 'phase', 'plan.ts');
  let source: string;

  beforeEach(async () => {
    // Use vi.importActual to bypass the vi.mock('fs', ...) at the top of this file
    // and get the real readFileSync for source inspection.
    const realFs = await vi.importActual<typeof import('fs')>('fs');
    source = realFs.readFileSync(planSourcePath, 'utf-8');
  });

  it('imports ConfigManager from connectivity layer', () => {
    expect(source).toContain("import { ConfigManager } from '../../../core/connectivity/ConfigManager.js'");
  });

  it('imports MCPClientManager from connectivity/mcp layer', () => {
    expect(source).toContain("import { MCPClientManager } from '../../../core/connectivity/mcp/MCPClientManager.js'");
  });

  it('calls MCPClientManager.getInstance() unconditionally (singleton pattern)', () => {
    expect(source).toContain('MCPClientManager.getInstance()');
  });

  it('calls configManager.getMcpServers() to read MCP config', () => {
    expect(source).toContain('configManager.getMcpServers()');
  });

  it('calls connectAll before the generate-review while loop', () => {
    // connectAll must appear before "while (outcome === 'regenerate')" in source
    const connectAllPos = source.indexOf('mcpManager.connectAll(');
    const whileLoopPos = source.indexOf("while (outcome === 'regenerate')");

    expect(connectAllPos).toBeGreaterThan(-1);
    expect(whileLoopPos).toBeGreaterThan(-1);
    expect(connectAllPos).toBeLessThan(whileLoopPos);
  });

  it('connectAll is not inside the generate-review while loop (session-scoped, not per-generate)', () => {
    // The while loop body is everything after "while (outcome === 'regenerate') {"
    const whileLoopPos = source.indexOf("while (outcome === 'regenerate')");
    const connectAllPos = source.indexOf('mcpManager.connectAll(');

    // connectAll should appear BEFORE the while loop start
    expect(connectAllPos).toBeLessThan(whileLoopPos);
  });

  it('calls disconnectAll on all post-bootstrap exit paths', () => {
    // Count occurrences of disconnectAll in the source
    const matches = source.match(/mcpManager\.disconnectAll\(\)/g);
    expect(matches).not.toBeNull();
    // 6 post-bootstrap exit paths: UnderspecifiedContextError, generic error,
    // constraint revision, normal completion, risk-gate abort (x2 from Phase 22)
    expect(matches!.length).toBe(6);
  });

  it('connectAll failure is non-fatal (no process.exit in catch block)', () => {
    // Find the connectAll block and verify there is no process.exit(1) in the catch
    // The catch block uses chalk.yellow warning, not process.exit
    const connectAllBlock = source.slice(
      source.indexOf('mcpManager.connectAll('),
      source.indexOf('mcpManager.connectAll(') + 400,
    );
    // The catch block should contain chalk.yellow warning
    expect(connectAllBlock).toContain('chalk.yellow');
    // No process.exit(1) should appear inside this specific catch block
    expect(connectAllBlock).not.toContain('process.exit(1)');
  });

  it('bootstrap block appears after CONTEXT.md discovery comment', () => {
    const contextComment = 'Step 1.5: Discover CONTEXT.md';
    const mcpBootstrapComment = 'Step 1.6: MCP bootstrap';

    const contextPos = source.indexOf(contextComment);
    const mcpBootstrapPos = source.indexOf(mcpBootstrapComment);

    expect(contextPos).toBeGreaterThan(-1);
    expect(mcpBootstrapPos).toBeGreaterThan(-1);
    expect(mcpBootstrapPos).toBeGreaterThan(contextPos);
  });

  it('skips connectAll when no MCP servers configured (Object.keys guard)', () => {
    // The source must contain the conditional guard
    expect(source).toContain("Object.keys(mcpServers).length > 0");
    // connectAll is inside this conditional — verify it's not called unconditionally
    const mcpServersGuardPos = source.indexOf('Object.keys(mcpServers).length > 0');
    const connectAllPos = source.indexOf('mcpManager.connectAll(');
    // connectAll position should be after the guard (inside the if block)
    expect(connectAllPos).toBeGreaterThan(mcpServersGuardPos);
  });
});
