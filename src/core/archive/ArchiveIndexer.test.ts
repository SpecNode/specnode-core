import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { StateManager } from '../StateManager.js';
import {
  parseSummary,
  parseVerification,
  indexMilestoneArchive,
  indexAllArchives,
} from './ArchiveIndexer.js';

// --- Unit tests for parsers ---

describe('parseSummary', () => {
  it('extracts shipped date from Executed frontmatter', () => {
    const content = '> Executed: 2026-03-01T16:01:00.000Z\n> Waves: 3\n';
    const result = parseSummary(content);
    expect(result.shipped_date).toBe('2026-03-01T16:01:00.000Z');
  });

  it('extracts shipped date from Date frontmatter', () => {
    const content = '> Date: 2026-03-01\n> Status: COMPLETE\n';
    const result = parseSummary(content);
    expect(result.shipped_date).toBe('2026-03-01');
  });

  it('extracts test count from test suites section', () => {
    const content = '### Test Suites (5 files, 166 tests)\n- file1.test.ts';
    const result = parseSummary(content);
    expect(result.test_count).toBe(166);
  });

  it('extracts files changed from Total row', () => {
    const content = '| **Total** | **19 files** |';
    const result = parseSummary(content);
    expect(result.files_changed).toBe(19);
  });

  it('extracts files from Created + Modified counts', () => {
    const content = '### Created (18 files)\n- file1\n### Modified (1 file)\n- file2';
    const result = parseSummary(content);
    expect(result.files_changed).toBe(19);
  });

  it('extracts BOM compliance', () => {
    const content = '- **BOM_COMPLIANCE:** 100%\n';
    const result = parseSummary(content);
    expect(result.bom_compliance).toBe(100);
  });

  it('returns defaults for empty content', () => {
    const result = parseSummary('');
    expect(result.shipped_date).toBeNull();
    expect(result.test_count).toBe(0);
    expect(result.files_changed).toBe(0);
    expect(result.bom_compliance).toBe(0);
  });
});

describe('parseVerification', () => {
  it('extracts overall verdict', () => {
    const content = '**Overall Verdict:** PASSED_WITH_WARNINGS\n';
    const result = parseVerification(content);
    expect(result.verification_status).toBe('PASSED_WITH_WARNINGS');
  });

  it('extracts BOM compliance percentage', () => {
    const content = '**BOM Compliance:** 100%\n';
    const result = parseVerification(content);
    expect(result.bom_compliance).toBe(100);
  });

  it('returns defaults for empty content', () => {
    const result = parseVerification('');
    expect(result.verification_status).toBe('unknown');
    expect(result.bom_compliance).toBe(0);
  });
});

// --- Integration tests with StateManager ---

describe('ArchiveIndexer integration', () => {
  let testDir: string;
  let dbPath: string;
  let sm: StateManager;

  beforeEach(() => {
    testDir = join(tmpdir(), `archive-indexer-test-${Date.now()}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'state.db');
    sm = new StateManager(dbPath);
    sm.initialize();
  });

  afterEach(() => {
    sm.close();
    rmSync(testDir, { recursive: true, force: true });
  });

  it('indexes a milestone archive directory', () => {
    // Create mock archive structure
    const msDir = join(testDir, 'milestone-v2.3');
    const phaseDir = join(msDir, '27-dependency-graph');
    mkdirSync(phaseDir, { recursive: true });

    writeFileSync(join(phaseDir, '27-SUMMARY.md'), `# Phase 27 Summary
> Date: 2026-03-01
> Status: COMPLETE

### Created (6 files)
- file1.ts

- **BOM_COMPLIANCE:** 100%
`);

    writeFileSync(join(phaseDir, '27-VERIFICATION.md'), `# Phase 27 Verification
**Overall Verdict:** PASSED
**BOM Compliance:** 100%
`);

    const result = indexMilestoneArchive(sm, msDir, 'v2.3');
    expect(result.indexed).toBe(1);
    expect(result.errors).toHaveLength(0);

    const entries = sm.getPhaseArchive('v2.3');
    expect(entries).toHaveLength(1);
    expect(entries[0].phase_number).toBe(27);
    expect(entries[0].slug).toBe('dependency-graph');
    expect(entries[0].milestone).toBe('v2.3');
    expect(entries[0].verification_status).toBe('PASSED');
    expect(entries[0].bom_compliance).toBe(100);
  });

  it('handles multiple phases in a milestone', () => {
    const msDir = join(testDir, 'milestone-v2.3');
    for (const phase of ['27-dep-graph', '28-wave-engine', '29-project-yolo']) {
      const dir = join(msDir, phase);
      mkdirSync(dir, { recursive: true });
      const num = phase.split('-')[0];
      writeFileSync(join(dir, `${num}-SUMMARY.md`), `> Date: 2026-03-01\n`);
    }

    const result = indexMilestoneArchive(sm, msDir, 'v2.3');
    expect(result.indexed).toBe(3);
  });

  it('upserts without duplicates on re-index', () => {
    const msDir = join(testDir, 'milestone-v2.3');
    const phaseDir = join(msDir, '27-dep-graph');
    mkdirSync(phaseDir, { recursive: true });
    writeFileSync(join(phaseDir, '27-SUMMARY.md'), '> Date: 2026-03-01\n');

    indexMilestoneArchive(sm, msDir, 'v2.3');
    indexMilestoneArchive(sm, msDir, 'v2.3'); // Re-index
    const entries = sm.getPhaseArchive('v2.3');
    expect(entries).toHaveLength(1);
  });

  it('indexAllArchives processes multiple milestones', () => {
    const archiveRoot = join(testDir, '.planning', 'archive');
    for (const ms of ['milestone-v1.0', 'milestone-v2.0']) {
      const phaseDir = join(archiveRoot, ms, '1-test-phase');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '1-SUMMARY.md'), '> Date: 2026-01-01\n');
    }

    const result = indexAllArchives(sm, testDir);
    expect(result.milestones_processed).toBe(2);
    expect(result.total_indexed).toBe(2);
  });

  it('returns empty result for missing archive directory', () => {
    const result = indexMilestoneArchive(sm, '/nonexistent', 'v9.9');
    expect(result.indexed).toBe(0);
    expect(result.errors).toHaveLength(1);
  });

  it('getPhaseArchiveEntry returns single entry', () => {
    const msDir = join(testDir, 'milestone-v2.3');
    const phaseDir = join(msDir, '27-dep-graph');
    mkdirSync(phaseDir, { recursive: true });
    writeFileSync(join(phaseDir, '27-SUMMARY.md'), '> Date: 2026-03-01\n- **BOM_COMPLIANCE:** 95%\n');

    indexMilestoneArchive(sm, msDir, 'v2.3');
    const entry = sm.getPhaseArchiveEntry(27);
    expect(entry).not.toBeNull();
    expect(entry!.phase_number).toBe(27);
    expect(entry!.bom_compliance).toBe(95);
  });

  it('getPhaseArchiveEntry returns null for missing phase', () => {
    const entry = sm.getPhaseArchiveEntry(999);
    expect(entry).toBeNull();
  });
});
