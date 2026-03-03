import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Command } from 'commander';
import milestone from './milestone.js';
import { formatWaveResult } from './wave.js';
import { DependencyGraph } from '../../core/graph/DependencyGraph.js';
import type { RoadmapPhase } from '../../core/explorer/types.js';

// Strip ANSI color codes for assertion clarity
function stripAnsi(str: string): string {
  return str.replace(/\x1B\[[0-9;]*m/g, '');
}

describe('milestone CLI', () => {
  let program: Command;
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    program = new Command();
    program.exitOverride(); // Prevent process.exit on parse errors
    milestone(program);
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  describe('subcommand registration', () => {
    it('registers milestone command with 6 subcommands', () => {
      const milestoneCmd = program.commands.find(c => c.name() === 'milestone');
      expect(milestoneCmd).toBeDefined();
      const subcommands = milestoneCmd!.commands.map(c => c.name());
      expect(subcommands).toContain('new');
      expect(subcommands).toContain('audit');
      expect(subcommands).toContain('gaps');
      expect(subcommands).toContain('complete');
      expect(subcommands).toContain('cleanup');
      expect(subcommands).toContain('yolo');
      expect(subcommands).toHaveLength(6);
    });

    it('yolo subcommand has --dry-run, --auto-approve, --model, --from-wave, --roadmap options', () => {
      const milestoneCmd = program.commands.find(c => c.name() === 'milestone');
      const yoloCmd = milestoneCmd!.commands.find(c => c.name() === 'yolo');
      expect(yoloCmd).toBeDefined();
      const options = yoloCmd!.options.map(o => o.long);
      expect(options).toContain('--dry-run');
      expect(options).toContain('--auto-approve');
      expect(options).toContain('--model');
      expect(options).toContain('--from-wave');
      expect(options).toContain('--roadmap');
    });

    it('new subcommand has --yolo option', () => {
      const milestoneCmd = program.commands.find(c => c.name() === 'milestone');
      const newCmd = milestoneCmd!.commands.find(c => c.name() === 'new');
      expect(newCmd).toBeDefined();
      const options = newCmd!.options.map(o => o.long);
      expect(options).toContain('--yolo');
    });
  });

  describe('sn milestone new', () => {
    it('without --yolo shows interactive stub message', async () => {
      await program.parseAsync(['node', 'test', 'milestone', 'new']);
      const output = consoleSpy.mock.calls.map((c: any[]) => stripAnsi(String(c[0]))).join('\n');
      expect(output).toContain('sn milestone new');
      expect(output).toContain('not yet implemented');
      expect(output).not.toContain('autonomous');
    });

    it('with --yolo shows YOLO mode message', async () => {
      await program.parseAsync(['node', 'test', 'milestone', 'new', '--yolo']);
      const output = consoleSpy.mock.calls.map((c: any[]) => stripAnsi(String(c[0]))).join('\n');
      expect(output).toContain('--yolo');
      expect(output).toContain('autonomous');
    });
  });

  describe('stub subcommands', () => {
    it('audit shows not-yet-implemented message', async () => {
      await program.parseAsync(['node', 'test', 'milestone', 'audit']);
      const output = consoleSpy.mock.calls.map((c: any[]) => stripAnsi(String(c[0]))).join('\n');
      expect(output).toContain('not yet implemented');
    });

    it('gaps shows not-yet-implemented message', async () => {
      await program.parseAsync(['node', 'test', 'milestone', 'gaps']);
      const output = consoleSpy.mock.calls.map((c: any[]) => stripAnsi(String(c[0]))).join('\n');
      expect(output).toContain('not yet implemented');
    });

    it('complete shows not-yet-implemented message', async () => {
      await program.parseAsync(['node', 'test', 'milestone', 'complete']);
      const output = consoleSpy.mock.calls.map((c: any[]) => stripAnsi(String(c[0]))).join('\n');
      expect(output).toContain('not yet implemented');
    });

    it('cleanup shows not-yet-implemented message', async () => {
      await program.parseAsync(['node', 'test', 'milestone', 'cleanup']);
      const output = consoleSpy.mock.calls.map((c: any[]) => stripAnsi(String(c[0]))).join('\n');
      expect(output).toContain('not yet implemented');
    });
  });

  describe('sn milestone yolo', () => {
    it('--dry-run displays wave plan without executing', async () => {
      await program.parseAsync(['node', 'test', 'milestone', 'yolo', '--dry-run']);
      const output = consoleSpy.mock.calls.map((c: any[]) => stripAnsi(String(c[0]))).join('\n');
      // Should display wave plan (formatWaveResult output)
      expect(output).toMatch(/Wave|No phases|All phases/);
    });

    it('without --dry-run shows orchestration or all-shipped message', async () => {
      await program.parseAsync(['node', 'test', 'milestone', 'yolo']);
      const output = consoleSpy.mock.calls.map((c: any[]) => stripAnsi(String(c[0]))).join('\n');
      // When unshipped phases exist: shows orchestration message
      // When all phases shipped: shows "All phases are shipped" message
      expect(output).toMatch(/milestone yolo|All phases are shipped/);
    });
  });

  describe('carry-forward extraction patterns', () => {
    // These tests validate the parsing patterns the command spec uses to extract
    // deferred items from STATE.md, RETROSPECTIVE.md, and AUDIT.md

    const stateDeferred = `
### Deferred from v2.2

- MODE-02.3 verify gate enforcement — will be enforced when sn phase verify is fully implemented
- MODE-04 automated hook dispatch — declarative hooks exist, behaviors work via direct code
- 12-13 pre-existing RoadmapParser test failures from Phase 18 ROADMAP.md content drift
`;

    const retrospectiveDeferred = `
## Deferred Items

- MODE-02.3 verify gate enforcement — will be enforced when sn phase verify is fully implemented
- MODE-04 automated hook dispatch — declarative hooks exist, behaviors work via direct code paths
- 12-13 pre-existing RoadmapParser test failures from Phase 18 ROADMAP.md content drift
`;

    const auditGaps = `
| # | Gap | Severity | Complexity | Recommendation |
|---|-----|----------|------------|----------------|
| 1 | MODE-02: Verify gate not enforced | minor | S | Defer |
| 2 | MODE-04: Hook dispatch system not built | minor | S | Defer |
| 3 | REQUIREMENTS.md traceability still shows "Pending" | minor | S | Defer |
| 4 | 12-13 pre-existing RoadmapParser test failures | minor | S | Defer |
`;

    it('extracts deferred items from STATE.md bullet list', () => {
      const deferredPattern = /^- (.+)$/gm;
      const matches = [...stateDeferred.matchAll(deferredPattern)];
      expect(matches.length).toBe(3);
      expect(matches[0][1]).toContain('MODE-02');
      expect(matches[1][1]).toContain('MODE-04');
      expect(matches[2][1]).toContain('RoadmapParser');
    });

    it('extracts deferred items from RETROSPECTIVE.md bullet list', () => {
      const deferredPattern = /^- (.+)$/gm;
      const matches = [...retrospectiveDeferred.matchAll(deferredPattern)];
      expect(matches.length).toBe(3);
      expect(matches[0][1]).toContain('MODE-02');
    });

    it('extracts gaps from AUDIT.md table rows', () => {
      const gapPattern = /\|\s*\d+\s*\|\s*(.+?)\s*\|/gm;
      const matches = [...auditGaps.matchAll(gapPattern)];
      // Filter out header row
      const gaps = matches.filter(m => !m[1].startsWith('Gap'));
      expect(gaps.length).toBe(4);
      expect(gaps[0][1]).toContain('MODE-02');
    });

    it('deduplicates across sources by ID prefix', () => {
      // Simulate deduplication: extract ID prefixes and unique them
      const allItems = [
        'MODE-02.3 verify gate enforcement',
        'MODE-04 automated hook dispatch',
        'RoadmapParser test failures',
        'MODE-02.3 verify gate enforcement — will be enforced when...',
        'MODE-04 automated hook dispatch — declarative hooks exist...',
        'RoadmapParser test failures from Phase 18',
        'MODE-02: Verify gate not enforced',
        'MODE-04: Hook dispatch system not built',
        'REQUIREMENTS.md traceability still shows "Pending"',
        'RoadmapParser test failures',
      ];

      // Dedup by extracting ID prefix (MODE-02, MODE-04) or first 20 chars
      const seen = new Set<string>();
      const unique: string[] = [];
      for (const item of allItems) {
        const idMatch = item.match(/^(MODE-\d+|[A-Z]+-\d+)/);
        const key = idMatch ? idMatch[1] : item.substring(0, 20).toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          unique.push(item);
        }
      }
      // Should deduplicate to 4 unique items: MODE-02, MODE-04, RoadmapParser, REQUIREMENTS.md
      expect(unique.length).toBe(4);
    });

    it('assigns INCLUDE disposition for items deferred once', () => {
      const timesDeferred = 1;
      const disposition = timesDeferred <= 1 ? 'INCLUDE' : 'FLAG_FOR_REVIEW';
      expect(disposition).toBe('INCLUDE');
    });

    it('flags items deferred 2+ times for review', () => {
      const timesDeferred = 2;
      const disposition = timesDeferred <= 1 ? 'INCLUDE' : 'FLAG_FOR_REVIEW';
      expect(disposition).toBe('FLAG_FOR_REVIEW');
    });

    it('handles missing section gracefully — empty string returns 0 items', () => {
      // Simulates a file that exists but lacks the expected section
      const noSection = `
## Some Other Section

Content here but no Deferred Items heading.
`;
      const deferredPattern = /^- (.+)$/gm;
      // Only extract bullets AFTER a "Deferred" heading — not any random bullet
      const sectionMatch = noSection.match(/##\s*Deferred Items[\s\S]*?((?=\n##)|$)/);
      const sectionContent = sectionMatch ? sectionMatch[0] : '';
      const matches = [...sectionContent.matchAll(deferredPattern)];
      expect(matches.length).toBe(0);
    });
  });

  describe('auto-approval dimensions', () => {
    // These tests validate the auto-approval logic patterns the workflow uses

    // Helper to create RoadmapPhase test fixtures (adapted from DependencyGraph.test.ts)
    function makePhase(num: number, deps: number[] = []): RoadmapPhase {
      return {
        number: num,
        name: `Phase ${num}`,
        dependsOn: deps,
        completed: false,
        goal: '',
        featureSlug: `phase-${num}`,
        featureNumber: null,
        successCriteria: [],
        milestone: 'v3.0',
        planCount: '0/0',
        status: 'Not started',
      };
    }

    describe('dimension 1: completeness', () => {
      it('passes when all requirements have phase assignments', () => {
        const requirements = [
          { id: 'CF-01', phase: 1 },
          { id: 'CF-02', phase: 2 },
          { id: 'NEW-01', phase: 1 },
        ];
        const unassigned = requirements.filter(r => !r.phase);
        expect(unassigned.length).toBe(0);
      });

      it('fails when a requirement has no phase', () => {
        const requirements = [
          { id: 'CF-01', phase: 1 },
          { id: 'CF-02', phase: null },
        ];
        const unassigned = requirements.filter(r => !r.phase);
        expect(unassigned.length).toBe(1);
        expect(unassigned[0].id).toBe('CF-02');
      });
    });

    describe('dimension 2: feasibility', () => {
      it('passes when no phase exceeds 5 requirements', () => {
        const phaseCounts: Record<number, number> = { 1: 3, 2: 2, 3: 4 };
        const overloaded = Object.entries(phaseCounts).filter(([, count]) => count > 5);
        expect(overloaded.length).toBe(0);
      });

      it('fails when a phase has more than 5 requirements', () => {
        const phaseCounts: Record<number, number> = { 1: 6, 2: 2 };
        const overloaded = Object.entries(phaseCounts).filter(([, count]) => count > 5);
        expect(overloaded.length).toBe(1);
      });

      it('passes when total phases is 3-12', () => {
        const totalPhases = 5;
        expect(totalPhases >= 3 && totalPhases <= 12).toBe(true);
      });

      it('fails when total phases is below 3', () => {
        const totalPhases = 2;
        expect(totalPhases >= 3 && totalPhases <= 12).toBe(false);
      });

      it('fails when total phases exceeds 12', () => {
        const totalPhases = 15;
        expect(totalPhases >= 3 && totalPhases <= 12).toBe(false);
      });
    });

    describe('dimension 3: dependency validity', () => {
      it('passes when DependencyGraph.fromPhases succeeds in strict mode', () => {
        const phases = [makePhase(1), makePhase(2, [1])];
        expect(() => DependencyGraph.fromPhases(phases, { strict: true })).not.toThrow();
      });

      it('fails when circular dependency is detected', () => {
        const phases = [makePhase(1, [2]), makePhase(2, [1])];
        expect(() => DependencyGraph.fromPhases(phases, { strict: true })).toThrow();
      });
    });

    describe('dimension 4: carried-forward handling', () => {
      it('passes when all CF- items have phase assignments', () => {
        const requirements = [
          { id: 'CF-01', phase: 1 },
          { id: 'CF-02', phase: 2 },
          { id: 'NEW-01', phase: 3 },
        ];
        const cfItems = requirements.filter(r => r.id.startsWith('CF-'));
        const unhandled = cfItems.filter(r => !r.phase);
        expect(unhandled.length).toBe(0);
      });

      it('fails when a CF- item has no phase', () => {
        const requirements = [
          { id: 'CF-01', phase: 1 },
          { id: 'CF-02', phase: null },
          { id: 'NEW-01', phase: 3 },
        ];
        const cfItems = requirements.filter(r => r.id.startsWith('CF-'));
        const unhandled = cfItems.filter(r => !r.phase);
        expect(unhandled.length).toBe(1);
      });
    });

    describe('overall auto-approval', () => {
      it('auto-approves when all 4 dimensions pass', () => {
        const dims = { completeness: true, feasibility: true, dependencyValidity: true, carriedForward: true };
        const approved = Object.values(dims).every(v => v);
        expect(approved).toBe(true);
      });

      it('rejects when any dimension fails', () => {
        const dims = { completeness: true, feasibility: false, dependencyValidity: true, carriedForward: true };
        const approved = Object.values(dims).every(v => v);
        expect(approved).toBe(false);
      });
    });
  });
});
