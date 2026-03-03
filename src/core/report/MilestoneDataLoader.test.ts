import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MilestoneDataLoader } from './MilestoneDataLoader.js';

vi.mock('fs');
vi.mock('../explorer/RoadmapParser.js');

import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { RoadmapParser } from '../explorer/RoadmapParser.js';

const mockExistsSync = vi.mocked(existsSync);
const mockReaddirSync = vi.mocked(readdirSync);
const mockReadFileSync = vi.mocked(readFileSync);
const mockStatSync = vi.mocked(statSync);
const mockParseFile = vi.mocked(RoadmapParser.parseFile);

describe('MilestoneDataLoader', () => {
  let loader: MilestoneDataLoader;

  beforeEach(() => {
    vi.clearAllMocks();
    loader = new MilestoneDataLoader('/project');

    // Default: STATE.md exists with v2.2 as current
    mockExistsSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return true;
      return false;
    });
    mockReadFileSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) {
        return '---\nmilestone: v2.2\nactive_phase: 21\n---';
      }
      return '';
    });
  });

  it('loads metrics from milestones/ directory pattern', () => {
    mockExistsSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return true;
      if (s.includes('v1.0-ROADMAP.md')) return true;
      if (s.includes('v1.0-phases')) return true;
      return false;
    });

    mockReadFileSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return '---\nmilestone: v2.2\n---';
      if (s.endsWith('SUMMARY.md')) return 'BOM_COMPLIANCE: 100%\nUNPLANNED_ADDITIONS: None';
      return '';
    });

    mockParseFile.mockReturnValue({
      phases: [
        { number: 1, name: 'A', completed: true, goal: '', dependsOn: [], featureSlug: 'a', featureNumber: 1, successCriteria: [], milestone: 'v1.0', planCount: '3/3', status: 'Complete' },
        { number: 2, name: 'B', completed: true, goal: '', dependsOn: [], featureSlug: 'b', featureNumber: 2, successCriteria: [], milestone: 'v1.0', planCount: '3/3', status: 'Complete' },
      ],
      warnings: [],
    });

    mockReaddirSync.mockImplementation((p: any, opts?: any) => {
      const s = String(p);
      if (s.includes('v1.0-phases') && opts?.withFileTypes) {
        return [{ name: '1-a', isDirectory: () => true }] as any;
      }
      if (s.includes('1-a')) {
        return ['1-SUMMARY.md'] as any;
      }
      return [] as any;
    });

    mockStatSync.mockReturnValue({ mtimeMs: Date.now() } as any);

    const result = loader.loadMilestoneMetrics('v1.0');
    expect(result.version).toBe('v1.0');
    expect(result.phaseCount).toBe(2);
    expect(result.completedPhases).toBe(2);
    expect(result.avgBomCompliance).toBe(100);
  });

  it('loads metrics from archive/ directory pattern', () => {
    mockExistsSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return true;
      if (s.includes('milestone-v2.1') && s.endsWith('ROADMAP.md')) return true;
      if (s.includes('milestone-v2.1') && !s.endsWith('ROADMAP.md') && !s.endsWith('REQUIREMENTS.md')) return true;
      return false;
    });

    mockReadFileSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return '---\nmilestone: v2.2\n---';
      if (s.endsWith('SUMMARY.md')) return 'BOM_COMPLIANCE: 95%\nUNPLANNED_ADDITIONS: 2';
      return '';
    });

    mockParseFile.mockReturnValue({
      phases: [
        { number: 14, name: 'Todo', completed: true, goal: '', dependsOn: [], featureSlug: 'todo', featureNumber: 14, successCriteria: [], milestone: 'v2.1', planCount: '4/4', status: 'Complete' },
      ],
      warnings: [],
    });

    mockReaddirSync.mockImplementation((p: any, opts?: any) => {
      const s = String(p);
      if (s.includes('milestone-v2.1') && opts?.withFileTypes) {
        return [{ name: '14-todo', isDirectory: () => true }] as any;
      }
      if (s.includes('14-todo')) {
        return ['14-SUMMARY.md'] as any;
      }
      return [] as any;
    });

    mockStatSync.mockReturnValue({ mtimeMs: Date.now() } as any);

    const result = loader.loadMilestoneMetrics('v2.1');
    expect(result.phaseCount).toBe(1);
    expect(result.avgBomCompliance).toBe(95);
    expect(result.unplannedAdditions).toBe(2);
  });

  it('returns defaults for nonexistent milestone', () => {
    mockExistsSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return true;
      return false;
    });

    const result = loader.loadMilestoneMetrics('v9.9');
    expect(result.version).toBe('v9.9');
    expect(result.phaseCount).toBe(0);
    expect(result.avgBomCompliance).toBeNull();
    expect(result.testFileCount).toBeNull();
    expect(result.totalDurationDays).toBeNull();
  });

  it('compares two milestones with correct deltas', () => {
    const origLoad = loader.loadMilestoneMetrics.bind(loader);
    vi.spyOn(loader, 'loadMilestoneMetrics').mockImplementation((v: string) => {
      if (v === 'v1.0') return { version: 'v1.0', phaseCount: 6, completedPhases: 6, avgBomCompliance: 90, testFileCount: 50, totalDurationDays: 5, unplannedAdditions: 3, requirementCount: 20 };
      return { version: 'v2.0', phaseCount: 8, completedPhases: 8, avgBomCompliance: 95, testFileCount: 80, totalDurationDays: 3, unplannedAdditions: 1, requirementCount: 29 };
    });

    const result = loader.compareMilestones('v1.0', 'v2.0');
    expect(result.left.version).toBe('v1.0');
    expect(result.right.version).toBe('v2.0');
    expect(result.deltas['phaseCount'].delta).toBe(2);
    expect(result.deltas['phaseCount'].improved).toBe(true);
    expect(result.deltas['unplannedAdditions'].delta).toBe(-2);
    expect(result.deltas['unplannedAdditions'].improved).toBe(true);
  });

  it('returns null avgBomCompliance when no SUMMARY.md has BOM field', () => {
    mockExistsSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return true;
      if (s.includes('v1.0-ROADMAP.md')) return true;
      if (s.includes('v1.0-phases')) return true;
      return false;
    });

    mockReadFileSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return '---\nmilestone: v2.2\n---';
      if (s.endsWith('SUMMARY.md')) return 'No BOM data here';
      return '';
    });

    mockParseFile.mockReturnValue({ phases: [{ number: 1, name: 'A', completed: true, goal: '', dependsOn: [], featureSlug: 'a', featureNumber: 1, successCriteria: [], milestone: 'v1.0', planCount: '1/1', status: 'Complete' }], warnings: [] });
    mockReaddirSync.mockImplementation((p: any, opts?: any) => {
      const s = String(p);
      if (opts?.withFileTypes) return [{ name: '1-a', isDirectory: () => true }] as any;
      return ['1-SUMMARY.md'] as any;
    });

    const result = loader.loadMilestoneMetrics('v1.0');
    expect(result.avgBomCompliance).toBeNull();
  });

  it('returns 0 unplannedAdditions when all SUMMARY files say None', () => {
    mockExistsSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return true;
      if (s.includes('v1.0-ROADMAP.md')) return true;
      if (s.includes('v1.0-phases')) return true;
      return false;
    });

    mockReadFileSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return '---\nmilestone: v2.2\n---';
      if (s.endsWith('SUMMARY.md')) return 'UNPLANNED_ADDITIONS: None';
      return '';
    });

    mockParseFile.mockReturnValue({ phases: [], warnings: [] });
    mockReaddirSync.mockImplementation((p: any, opts?: any) => {
      if (opts?.withFileTypes) return [{ name: '1-a', isDirectory: () => true }] as any;
      return ['1-SUMMARY.md'] as any;
    });

    const result = loader.loadMilestoneMetrics('v1.0');
    expect(result.unplannedAdditions).toBe(0);
  });

  it('handles graceful degradation when readFileSync throws for a SUMMARY', () => {
    mockExistsSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return true;
      if (s.includes('v1.0-ROADMAP.md')) return true;
      if (s.includes('v1.0-phases')) return true;
      return false;
    });

    let callCount = 0;
    mockReadFileSync.mockImplementation((p: any) => {
      const s = String(p);
      if (s.endsWith('STATE.md')) return '---\nmilestone: v2.2\n---';
      if (s.endsWith('SUMMARY.md')) {
        callCount++;
        if (callCount === 1) throw new Error('Permission denied');
        return 'BOM_COMPLIANCE: 100%';
      }
      return '';
    });

    mockParseFile.mockReturnValue({ phases: [], warnings: [] });
    mockReaddirSync.mockImplementation((p: any, opts?: any) => {
      if (opts?.withFileTypes) return [{ name: '1-a', isDirectory: () => true }, { name: '2-b', isDirectory: () => true }] as any;
      return ['1-SUMMARY.md'] as any;
    });

    const result = loader.loadMilestoneMetrics('v1.0');
    expect(loader.getWarnings().length).toBeGreaterThan(0);
  });
});
