import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Command } from 'commander';

// Mock StateManager
const mockStateManager = {
  initialize: vi.fn(),
  close: vi.fn(),
  upsertLifecycleTransition: vi.fn().mockReturnValue(1),
};

vi.mock('../../core/StateManager.js', () => ({
  StateManager: function () { return mockStateManager; },
}));

// Mock LifecycleManager
const mockLifecycleManager = {
  getCurrentMode: vi.fn().mockReturnValue(null),
  getAllCurrentModes: vi.fn().mockReturnValue([]),
  getSkippedModes: vi.fn().mockReturnValue([]),
};

vi.mock('../../core/lifecycle/LifecycleManager.js', () => ({
  LifecycleManager: function () { return mockLifecycleManager; },
}));

// Mock RoadmapParser
vi.mock('../../core/explorer/RoadmapParser.js', () => ({
  RoadmapParser: {
    parseFile: vi.fn().mockReturnValue({ phases: [], warnings: [] }),
  },
}));

// Mock fs
vi.mock('fs', async () => {
  const actual = await vi.importActual<typeof import('fs')>('fs');
  return {
    ...actual,
    existsSync: vi.fn((p: string) => {
      if (String(p).endsWith('state.db')) return true;
      if (String(p).endsWith('ROADMAP.md')) return false;
      if (String(p).endsWith('STATE.md')) return true;
      return false;
    }),
    readFileSync: vi.fn((p: string) => {
      if (String(p).endsWith('STATE.md')) {
        return '---\nmilestone: v2.4\nstatus: "active"\nlast_updated: "2026-03-03"\n---\n# State\n';
      }
      return '';
    }),
  };
});

import statusCommand from './status.js';

describe('sn status command', () => {
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockStateManager.initialize.mockClear();
    mockStateManager.close.mockClear();
    mockLifecycleManager.getAllCurrentModes.mockClear().mockReturnValue([]);
    mockLifecycleManager.getSkippedModes.mockClear().mockReturnValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers status command with correct description', () => {
    const program = new Command();
    statusCommand(program);

    const statusCmd = program.commands.find(c => c.name() === 'status');
    expect(statusCmd).toBeDefined();
    expect(statusCmd!.description()).toBe('Show phase lifecycle state for all phases');
  });

  it('command has expected options', () => {
    const program = new Command();
    statusCommand(program);

    const statusCmd = program.commands.find(c => c.name() === 'status');
    const optionNames = statusCmd!.options.map(o => o.long);
    expect(optionNames).toContain('--json');
    expect(optionNames).toContain('--skipped');
    expect(optionNames).toContain('--backfill');
    expect(optionNames).toContain('--set-mode');
  });

  it('--skipped option is defined', () => {
    const program = new Command();
    statusCommand(program);

    const statusCmd = program.commands.find(c => c.name() === 'status');
    const skippedOpt = statusCmd!.options.find(o => o.long === '--skipped');
    expect(skippedOpt).toBeDefined();
  });

  it('--json option is defined', () => {
    const program = new Command();
    statusCommand(program);

    const statusCmd = program.commands.find(c => c.name() === 'status');
    const jsonOpt = statusCmd!.options.find(o => o.long === '--json');
    expect(jsonOpt).toBeDefined();
  });

  it('--backfill option is defined', () => {
    const program = new Command();
    statusCommand(program);

    const statusCmd = program.commands.find(c => c.name() === 'status');
    const backfillOpt = statusCmd!.options.find(o => o.long === '--backfill');
    expect(backfillOpt).toBeDefined();
  });

  it('--set-mode option accepts string argument', () => {
    const program = new Command();
    statusCommand(program);

    const statusCmd = program.commands.find(c => c.name() === 'status');
    const setModeOpt = statusCmd!.options.find(o => o.long === '--set-mode');
    expect(setModeOpt).toBeDefined();
    expect(setModeOpt!.flags).toContain('<spec>');
  });

  it('exports default function', () => {
    expect(typeof statusCommand).toBe('function');
  });

  it('command description matches spec', () => {
    const program = new Command();
    statusCommand(program);

    const statusCmd = program.commands.find(c => c.name() === 'status');
    expect(statusCmd!.description()).toBe('Show phase lifecycle state for all phases');
  });

  it('has exactly 4 options', () => {
    const program = new Command();
    statusCommand(program);

    const statusCmd = program.commands.find(c => c.name() === 'status');
    expect(statusCmd!.options).toHaveLength(4);
  });

  it('registers as a top-level command', () => {
    const program = new Command();
    statusCommand(program);

    const commandNames = program.commands.map(c => c.name());
    expect(commandNames).toContain('status');
  });
});

describe('sn status --json execution', () => {
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockStateManager.initialize.mockClear();
    mockStateManager.close.mockClear();
    (mockStateManager as any).getDb = vi.fn().mockReturnValue({
      prepare: vi.fn().mockReturnValue({
        get: vi.fn().mockReturnValue({ c: 5 }),
      }),
    });
    mockLifecycleManager.getAllCurrentModes.mockClear().mockReturnValue([
      { phase_number: 35, mode: 'RETROSPECTED', transitioned_at: '2026-03-03' },
    ]);
    mockLifecycleManager.getSkippedModes.mockClear().mockReturnValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('outputs valid JSON with correct schema fields', async () => {
    const program = new Command();
    program.exitOverride();
    statusCommand(program);

    await program.parseAsync(['node', 'sn', 'status', '--json']);

    expect(consoleLogSpy).toHaveBeenCalled();
    const output = consoleLogSpy.mock.calls[0][0];
    const parsed = JSON.parse(output);

    expect(parsed).toHaveProperty('version', 2);
    expect(parsed).toHaveProperty('milestone', 'v2.4');
    expect(parsed).toHaveProperty('milestone_status');
    expect(parsed).toHaveProperty('last_activity');
    expect(parsed).toHaveProperty('phases_total');
    expect(parsed).toHaveProperty('phases_completed');
    expect(parsed).toHaveProperty('lessons_total');
    expect(parsed).toHaveProperty('open_bugs');
    expect(parsed).toHaveProperty('skipped_count');
    expect(parsed).toHaveProperty('phases');
  });

  it('JSON phases array contains correct structure', async () => {
    const program = new Command();
    program.exitOverride();
    statusCommand(program);

    await program.parseAsync(['node', 'sn', 'status', '--json']);

    const output = consoleLogSpy.mock.calls[0][0];
    const parsed = JSON.parse(output);

    expect(Array.isArray(parsed.phases)).toBe(true);
    for (const phase of parsed.phases) {
      expect(phase).toHaveProperty('phase');
      expect(phase).toHaveProperty('name');
      expect(phase).toHaveProperty('mode');
      expect(phase).toHaveProperty('completed');
      expect(phase).toHaveProperty('nextStep');
    }
  });

  it('JSON output has no chalk escape codes', async () => {
    const program = new Command();
    program.exitOverride();
    statusCommand(program);

    await program.parseAsync(['node', 'sn', 'status', '--json']);

    const output = consoleLogSpy.mock.calls[0][0];
    expect(output).not.toMatch(/\x1b\[/);
  });
});
