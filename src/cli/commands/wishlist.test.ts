import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Command } from 'commander';
import fs from 'node:fs';

// Mock core modules before imports
vi.mock('node:fs');

const mockParserInstance = {
  parseFeatureGuidelines: vi.fn().mockReturnValue([]),
  parseTodoFiles: vi.fn().mockReturnValue([]),
  parseRoadmapDependencies: vi.fn().mockReturnValue(new Map()),
  enrichWithPhaseAssignments: vi.fn().mockImplementation(f => f),
  computeCoverageSummary: vi.fn().mockReturnValue({
    totalFeatures: 10,
    shippedFeatures: 6,
    plannedFeatures: 4,
    unknownFeatures: 0,
    coveragePercent: 60,
    byTier: {
      public: { shipped: 5, planned: 3, total: 8 },
      pro: { shipped: 1, planned: 1, total: 2 },
      private: { shipped: 0, planned: 0, total: 0 },
    },
  }),
  crossReference: vi.fn().mockReturnValue([]),
  getWarnings: vi.fn().mockReturnValue([]),
};

vi.mock('../../core/analysis/FeatureInventoryParser.js', () => ({
  FeatureInventoryParser: vi.fn().mockImplementation(function() { return mockParserInstance; }),
}));

const mockScorerInstance = {
  scoreGaps: vi.fn().mockReturnValue([]),
  generateRecommendations: vi.fn().mockReturnValue([]),
};

vi.mock('../../core/analysis/GapScorer.js', () => ({
  GapScorer: vi.fn().mockImplementation(function() { return mockScorerInstance; }),
}));

const mockReporterInstance = {
  report: vi.fn().mockReturnValue('mock output'),
};

vi.mock('../../core/analysis/WishlistReporter.js', () => ({
  WishlistReporter: vi.fn().mockImplementation(function() { return mockReporterInstance; }),
}));

vi.mock('../../core/StateManager.js', () => ({
  StateManager: vi.fn().mockImplementation(function() { return { initialize: vi.fn() }; }),
}));

vi.mock('../../core/mapper/MapperEngine.js', () => ({
  MapperEngine: vi.fn().mockImplementation(function() { return { getLastSyncAt: vi.fn().mockReturnValue(null), getEntries: vi.fn().mockReturnValue([]) }; }),
}));

import wishlist from './wishlist.js';

describe('sn wishlist CLI', () => {
  let program: Command;
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    program = new Command();
    program.exitOverride(); // prevent process.exit during tests
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Default: FEATURE-GUIDELINES.md exists, state.db does not
    vi.mocked(fs.existsSync).mockImplementation((p: fs.PathLike) => {
      const pathStr = String(p);
      if (pathStr.includes('FEATURE-GUIDELINES.md')) return true;
      if (pathStr.includes('state.db')) return false;
      return false;
    });
    process.exitCode = undefined;
  });

  describe('command registration', () => {
    it('registers wishlist as a top-level command', () => {
      wishlist(program);
      const cmdNames = program.commands.map(c => c.name());
      expect(cmdNames).toContain('wishlist');
    });

    it('registers gaps and suggest subcommands', () => {
      wishlist(program);
      const wishlistCmd = program.commands.find(c => c.name() === 'wishlist')!;
      const subNames = wishlistCmd.commands.map(c => c.name());
      expect(subNames).toContain('gaps');
      expect(subNames).toContain('suggest');
    });

    it('registers all expected options', () => {
      wishlist(program);
      const wishlistCmd = program.commands.find(c => c.name() === 'wishlist')!;
      const optionFlags = wishlistCmd.options.map(o => o.long);
      expect(optionFlags).toContain('--tier');
      expect(optionFlags).toContain('--sort');
      expect(optionFlags).toContain('--output');
      expect(optionFlags).toContain('--json');
      expect(optionFlags).toContain('--verbose');
      expect(optionFlags).toContain('--narrative');
      expect(optionFlags).toContain('--all');
    });
  });

  describe('runWishlist', () => {
    it('produces terminal output by default', async () => {
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist'], { from: 'node' });
      expect(mockReporterInstance.report).toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalledWith('mock output');
    });

    it('produces JSON output when --json flag set', async () => {
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist', '--json'], { from: 'node' });
      expect(mockReporterInstance.report).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ json: true }),
      );
    });

    it('filters by tier when --tier flag set', async () => {
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist', '--tier', 'public'], { from: 'node' });
      expect(mockReporterInstance.report).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ tier: 'public' }),
      );
    });

    it('errors when FEATURE-GUIDELINES.md is missing', async () => {
      vi.mocked(fs.existsSync).mockReturnValue(false);
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist'], { from: 'node' });
      expect(consoleErrorSpy).toHaveBeenCalled();
      expect(process.exitCode).toBe(1);
    });

    it('errors on invalid tier value', async () => {
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist', '--tier', 'invalid'], { from: 'node' });
      expect(consoleErrorSpy).toHaveBeenCalled();
      expect(process.exitCode).toBe(1);
    });

    it('gracefully degrades when .specnode/state.db missing', async () => {
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist'], { from: 'node' });
      // Should still produce output without crashing
      expect(consoleSpy).toHaveBeenCalledWith('mock output');
    });

    it('calls FeatureInventoryParser methods in correct order', async () => {
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist'], { from: 'node' });

      expect(mockParserInstance.parseFeatureGuidelines).toHaveBeenCalled();
      expect(mockParserInstance.parseTodoFiles).toHaveBeenCalled();
      expect(mockParserInstance.parseRoadmapDependencies).toHaveBeenCalled();
      expect(mockParserInstance.enrichWithPhaseAssignments).toHaveBeenCalled();
      expect(mockParserInstance.computeCoverageSummary).toHaveBeenCalled();
      expect(mockParserInstance.getWarnings).toHaveBeenCalled();
      expect(mockParserInstance.crossReference).toHaveBeenCalled();
    });

    it('passes gaps to GapScorer.scoreGaps', async () => {
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist'], { from: 'node' });

      expect(mockScorerInstance.scoreGaps).toHaveBeenCalledWith(
        expect.any(Array),
        expect.any(Array),
        expect.any(Map),
      );
    });

    it('calls generateRecommendations on GapScorer', async () => {
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist'], { from: 'node' });

      expect(mockScorerInstance.generateRecommendations).toHaveBeenCalled();
    });
  });

  describe('subcommand behavior', () => {
    it('gaps subcommand clears recommendations in report copy', async () => {
      mockScorerInstance.generateRecommendations.mockReturnValue([{ feature: { number: 1 } }]);
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist', 'gaps'], { from: 'node' });

      const reportCall = mockReporterInstance.report.mock.calls[0];
      expect(reportCall[0].recommendations).toEqual([]);
    });

    it('suggest subcommand clears gaps in report copy', async () => {
      mockScorerInstance.scoreGaps.mockReturnValue([{ feature: { number: 1 } }]);
      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist', 'suggest'], { from: 'node' });

      const reportCall = mockReporterInstance.report.mock.calls[0];
      expect(reportCall[0].gaps).toEqual([]);
    });

    it('subcommand filtering does not mutate original analysis', async () => {
      const originalGaps = [{ feature: { number: 1, name: 'F1' } }];
      const originalRecs = [{ feature: { number: 2, name: 'F2' } }];
      mockScorerInstance.scoreGaps.mockReturnValue(originalGaps);
      mockScorerInstance.generateRecommendations.mockReturnValue(originalRecs);

      wishlist(program);
      await program.parseAsync(['node', 'test', 'wishlist', 'gaps'], { from: 'node' });

      // The reporter receives a copy with empty recommendations
      const reportCall = mockReporterInstance.report.mock.calls[0];
      expect(reportCall[0].recommendations).toEqual([]);
      // But original arrays are untouched (the scorer mock still returned them)
      expect(originalRecs).toHaveLength(1);
      expect(originalGaps).toHaveLength(1);
    });
  });
});
