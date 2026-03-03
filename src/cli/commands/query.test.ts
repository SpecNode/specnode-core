import { describe, it, expect, vi, afterEach } from 'vitest';
import { Command } from 'commander';

// Mock StateManager
vi.mock('../../core/StateManager.js', () => ({
  StateManager: function () {
    return {
      initialize: vi.fn(),
      close: vi.fn(),
      getAllCurrentModes: vi.fn().mockReturnValue([
        { phase_number: 27, mode: 'RETROSPECTED', transitioned_at: '2026-03-01' },
      ]),
      getPhaseArchive: vi.fn().mockReturnValue([
        { phase_number: 27, slug: 'dep-graph', milestone: 'v2.3', shipped_date: '2026-03-01', test_count: 44, files_changed: 12, verification_status: 'PASSED', bom_compliance: 100 },
      ]),
      getLessonsFiltered: vi.fn().mockReturnValue([
        { phase_number: 27, category: 'technical', severity: 'important', title: 'Test lesson', lesson: 'Details here' },
      ]),
      getPhaseArchiveEntry: vi.fn().mockReturnValue({ phase_number: 27, slug: 'dep-graph', milestone: 'v2.3', files_changed: 12 }),
      getWaveSummaries: vi.fn().mockReturnValue([
        { files_changed: '["src/file1.ts","src/file2.ts"]' },
      ]),
    };
  },
}));

// Mock fs
vi.mock('fs', async () => {
  const actual = await vi.importActual<typeof import('fs')>('fs');
  return {
    ...actual,
    existsSync: vi.fn((p: string) => {
      if (String(p).endsWith('state.db')) return true;
      return actual.existsSync(p);
    }),
  };
});

import query from './query.js';

describe('sn query command', () => {
  it('registers query command with subcommands', () => {
    const program = new Command();
    query(program);

    const queryCmd = program.commands.find(c => c.name() === 'query');
    expect(queryCmd).toBeDefined();
    expect(queryCmd!.description()).toContain('Query');

    const subcommands = queryCmd!.commands.map(c => c.name());
    expect(subcommands).toContain('phases');
    expect(subcommands).toContain('lessons');
    expect(subcommands).toContain('files');
    expect(subcommands).toContain('archive');
  });

  it('phases subcommand has --json and --milestone options', () => {
    const program = new Command();
    query(program);

    const queryCmd = program.commands.find(c => c.name() === 'query')!;
    const phasesCmd = queryCmd.commands.find(c => c.name() === 'phases')!;
    const optionNames = phasesCmd.options.map(o => o.long);
    expect(optionNames).toContain('--json');
    expect(optionNames).toContain('--milestone');
  });

  it('lessons subcommand has filter options', () => {
    const program = new Command();
    query(program);

    const queryCmd = program.commands.find(c => c.name() === 'query')!;
    const lessonsCmd = queryCmd.commands.find(c => c.name() === 'lessons')!;
    const optionNames = lessonsCmd.options.map(o => o.long);
    expect(optionNames).toContain('--json');
    expect(optionNames).toContain('--phase');
    expect(optionNames).toContain('--category');
    expect(optionNames).toContain('--severity');
  });

  it('files subcommand requires --phase', () => {
    const program = new Command();
    query(program);

    const queryCmd = program.commands.find(c => c.name() === 'query')!;
    const filesCmd = queryCmd.commands.find(c => c.name() === 'files')!;
    const phaseOpt = filesCmd.options.find(o => o.long === '--phase');
    expect(phaseOpt).toBeDefined();
    expect(phaseOpt!.required).toBe(true);
  });

  it('archive subcommand has --reindex option', () => {
    const program = new Command();
    query(program);

    const queryCmd = program.commands.find(c => c.name() === 'query')!;
    const archiveCmd = queryCmd.commands.find(c => c.name() === 'archive')!;
    const optionNames = archiveCmd.options.map(o => o.long);
    expect(optionNames).toContain('--json');
    expect(optionNames).toContain('--milestone');
    expect(optionNames).toContain('--reindex');
  });
});

describe('sn query execution', () => {
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('phases --json outputs valid JSON array', async () => {
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const program = new Command();
    program.exitOverride();
    query(program);

    await program.parseAsync(['node', 'sn', 'query', 'phases', '--json']);

    expect(consoleLogSpy).toHaveBeenCalled();
    const output = consoleLogSpy.mock.calls[0][0];
    const parsed = JSON.parse(output);

    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed[0]).toHaveProperty('phase');
    expect(parsed[0]).toHaveProperty('slug');
    expect(parsed[0]).toHaveProperty('milestone');
    expect(parsed[0]).toHaveProperty('mode');
  });

  it('lessons --json outputs valid JSON array', async () => {
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const program = new Command();
    program.exitOverride();
    query(program);

    await program.parseAsync(['node', 'sn', 'query', 'lessons', '--json']);

    expect(consoleLogSpy).toHaveBeenCalled();
    const output = consoleLogSpy.mock.calls[0][0];
    const parsed = JSON.parse(output);

    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed[0]).toHaveProperty('phase_number');
    expect(parsed[0]).toHaveProperty('category');
    expect(parsed[0]).toHaveProperty('severity');
    expect(parsed[0]).toHaveProperty('title');
  });

  it('files --phase 27 --json outputs valid JSON', async () => {
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const program = new Command();
    program.exitOverride();
    query(program);

    await program.parseAsync(['node', 'sn', 'query', 'files', '--phase', '27', '--json']);

    expect(consoleLogSpy).toHaveBeenCalled();
    const output = consoleLogSpy.mock.calls[0][0];
    const parsed = JSON.parse(output);

    expect(parsed).toHaveProperty('phase', 27);
    expect(parsed).toHaveProperty('files');
  });
});
