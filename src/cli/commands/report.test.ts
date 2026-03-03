import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Command } from 'commander';

vi.mock('node:fs', () => ({
  existsSync: vi.fn().mockReturnValue(true),
  writeFileSync: vi.fn(),
}));

vi.mock('../../core/StateManager.js');
vi.mock('../../core/report/ReportDataCollector.js');
vi.mock('../../core/report/ReportGenerator.js');
vi.mock('../../core/report/ReportRenderer.js');

import { existsSync, writeFileSync } from 'node:fs';
import { StateManager } from '../../core/StateManager.js';
import { ReportDataCollector } from '../../core/report/ReportDataCollector.js';
import { ReportGenerator } from '../../core/report/ReportGenerator.js';
import { ReportRenderer } from '../../core/report/ReportRenderer.js';
import report from './report.js';

const mockExistsSync = vi.mocked(existsSync);
const mockWriteFileSync = vi.mocked(writeFileSync);

const mockReportData = {
  milestoneProgress: { name: 'v2.2', totalPhases: 8, completedPhases: 3, completionPercentage: 37.5, totalPlans: 18, completedPlans: 7 },
  phaseStatuses: [],
  healthSnapshot: { compositeScore: 78, ratingBand: 'Healthy', metrics: [], capturedAt: '2026-02-28T12:00:00Z', phaseNumber: 21, milestone: 'v2.2' },
  healthHistory: [],
  todoSummary: { pending: 5, done: 12, total: 17, throughputRatio: 0.71 },
  attentionItems: [],
  milestoneComparison: null,
  activeMilestone: 'v2.2',
  activePhase: 21,
  collectedAt: '2026-02-28T12:00:00Z',
  warnings: [],
};

const mockReportContent = {
  title: 'Progress Report: v2.2',
  subtitle: 'Developer Report',
  generatedAt: '2026-02-28T12:00:00Z',
  audience: 'developer' as const,
  sections: [],
};

describe('report CLI command', () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let exitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as any);

    mockExistsSync.mockReturnValue(true);

    (StateManager as any).mockImplementation(function(this: any) {
      this.initialize = vi.fn();
      this.close = vi.fn();
    });

    (ReportDataCollector as any).mockImplementation(function(this: any) {
      this.collect = vi.fn().mockReturnValue(mockReportData);
    });

    (ReportGenerator as any).generate = vi.fn().mockReturnValue(mockReportContent);
    (ReportRenderer as any).renderTerminal = vi.fn().mockReturnValue('terminal output');
    (ReportRenderer as any).renderMarkdown = vi.fn().mockReturnValue('# markdown output');
    (ReportRenderer as any).renderJson = vi.fn().mockReturnValue('{"version":1}');
  });

  async function runCommand(args: string[]): Promise<void> {
    const program = new Command();
    program.exitOverride();
    report(program);
    try {
      await program.parseAsync(['node', 'sn', ...args]);
    } catch {
      // Commander exitOverride throws
    }
  }

  it('default invocation uses developer terminal', async () => {
    await runCommand(['report']);
    expect((ReportDataCollector as any).mock.instances.length).toBe(1);
    expect((ReportGenerator as any).generate).toHaveBeenCalled();
    expect((ReportRenderer as any).renderTerminal).toHaveBeenCalled();
  });

  it('--json flag bypasses audience filtering', async () => {
    await runCommand(['report', '--json']);
    expect((ReportRenderer as any).renderJson).toHaveBeenCalledWith(mockReportData);
    expect((ReportGenerator as any).generate).not.toHaveBeenCalled();
  });

  it('--audience stakeholder passes correct option', async () => {
    await runCommand(['report', '--audience', 'stakeholder']);
    const collectCall = (ReportDataCollector as any).mock.instances[0].collect.mock.calls[0][0];
    expect(collectCall.audience).toBe('stakeholder');
  });

  it('--output markdown writes to file', async () => {
    await runCommand(['report', '--output', 'markdown']);
    expect((ReportRenderer as any).renderMarkdown).toHaveBeenCalled();
    expect(mockWriteFileSync).toHaveBeenCalled();
    const writePath = mockWriteFileSync.mock.calls[0][0] as string;
    expect(String(writePath)).toContain('REPORT.md');
  });

  it('--compare v1.0,v2.0 passes compare option', async () => {
    await runCommand(['report', '--compare', 'v1.0,v2.0']);
    const collectCall = (ReportDataCollector as any).mock.instances[0].collect.mock.calls[0][0];
    expect(collectCall.compare).toEqual(['v1.0', 'v2.0']);
  });

  it('--period 7d passes period option', async () => {
    await runCommand(['report', '--period', '7d']);
    const collectCall = (ReportDataCollector as any).mock.instances[0].collect.mock.calls[0][0];
    expect(collectCall.period).toBe('7d');
  });

  it('--period and --since are mutually exclusive', async () => {
    await runCommand(['report', '--period', '7d', '--since', '2026-02-01']);
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('mutually exclusive'));
  });

  it('no database exits with error', async () => {
    mockExistsSync.mockReturnValue(false);
    await runCommand(['report']);
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('No SpecNode project found'));
  });

  it('stateManager.close() always called', async () => {
    (ReportDataCollector as any).mockImplementation(function(this: any) {
      this.collect = vi.fn().mockImplementation(() => { throw new Error('fail'); });
    });
    await runCommand(['report']);
    const smInstance = (StateManager as any).mock.instances[0];
    expect(smInstance.close).toHaveBeenCalled();
  });

  it('warnings are displayed', async () => {
    (ReportDataCollector as any).mockImplementation(function(this: any) {
      this.collect = vi.fn().mockReturnValue({ ...mockReportData, warnings: ['test warning'] });
    });
    await runCommand(['report']);
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('test warning'));
  });
});
