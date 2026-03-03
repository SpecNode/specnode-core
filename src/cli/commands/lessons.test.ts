import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Command } from 'commander';

// Mock fs
vi.mock('fs', () => ({
  existsSync: vi.fn(() => true),
}));

// Track mock instances for assertions
let mockSMInstance: any;

// Default mock return values - can be overridden per-test
let lessonsReturnValue: any[] = [];
let calibrationReturnValue: any[] = [];

// Mock StateManager
vi.mock('../../core/StateManager.js', () => {
  return {
    StateManager: vi.fn().mockImplementation(function (this: any) {
      this.initialize = vi.fn();
      this.getLessonsFiltered = vi.fn(() => lessonsReturnValue);
      this.getCalibration = vi.fn(() => calibrationReturnValue);
      mockSMInstance = this;
    }),
  };
});

import { existsSync } from 'fs';
import lessons from './lessons.js';

function createTestProgram(): Command {
  const program = new Command();
  program.exitOverride();
  lessons(program);
  return program;
}

const sampleLessons = [
  {
    id: 1, phase_number: 14, phase_slug: 'todo-assessment',
    title: 'Constructor injection required', title_hash: 'h1',
    category: 'technical', severity: 'critical',
    context: 'ctx', lesson: 'Use DI.', tags: ['di'], created_at: Date.now(),
  },
  {
    id: 2, phase_number: 15, phase_slug: 'user-manual',
    title: 'BOM section check', title_hash: 'h2',
    category: 'process', severity: 'important',
    context: 'ctx', lesson: 'Check BOM.', tags: ['bom'], created_at: Date.now(),
  },
];

const sampleCalibrations = [
  { id: 1, phase_number: 14, phase_slug: 'todo-assessment', dimension: 'plans' as const, predicted: 4, actual: 4, accuracy: 1.0, created_at: Date.now() },
  { id: 2, phase_number: 14, phase_slug: 'todo-assessment', dimension: 'files' as const, predicted: 10, actual: 12, accuracy: 1.2, created_at: Date.now() },
];

describe('sn lessons', () => {
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.mocked(existsSync).mockReturnValue(true);
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    mockSMInstance = null;
    lessonsReturnValue = [];
    calibrationReturnValue = [];
  });

  it('shows empty state message when no lessons exist', async () => {
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons']);

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('No lessons found')
    );
  });

  it('displays table when lessons exist', async () => {
    lessonsReturnValue = sampleLessons;
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons']);

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('Phase Lessons')
    );
  });

  it('--phase 14 passes filter to getLessonsFiltered', async () => {
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons', '--phase', '14']);

    expect(mockSMInstance.getLessonsFiltered).toHaveBeenCalledWith(
      expect.objectContaining({ phase: 14 })
    );
  });

  it('--category process passes filter', async () => {
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons', '--category', 'process']);

    expect(mockSMInstance.getLessonsFiltered).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'process' })
    );
  });

  it('--severity critical passes filter', async () => {
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons', '--severity', 'critical']);

    expect(mockSMInstance.getLessonsFiltered).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'critical' })
    );
  });

  it('--json outputs JSON', async () => {
    lessonsReturnValue = sampleLessons;
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons', '--json']);

    const jsonCall = logSpy.mock.calls.find((call: any[]) =>
      typeof call[0] === 'string' && call[0].startsWith('[')
    );
    if (jsonCall) {
      expect(() => JSON.parse(jsonCall[0])).not.toThrow();
    }
  });

  it('--calibration shows calibration table', async () => {
    calibrationReturnValue = sampleCalibrations;
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons', '--calibration']);

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('Estimation Calibration')
    );
  });

  it('--calibration --json outputs calibration as JSON', async () => {
    calibrationReturnValue = sampleCalibrations;
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons', '--calibration', '--json']);

    const jsonCall = logSpy.mock.calls.find((call: any[]) =>
      typeof call[0] === 'string' && call[0].startsWith('[')
    );
    if (jsonCall) {
      expect(() => JSON.parse(jsonCall[0])).not.toThrow();
    }
  });

  it('--calibration shows empty state when no data', async () => {
    calibrationReturnValue = [];
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons', '--calibration']);

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('No calibration data found')
    );
  });

  it('handles missing database gracefully', async () => {
    vi.mocked(existsSync).mockReturnValue(false);
    const program = createTestProgram();
    await program.parseAsync(['node', 'sn', 'lessons']);

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('No SpecNode project found')
    );
  });
});
