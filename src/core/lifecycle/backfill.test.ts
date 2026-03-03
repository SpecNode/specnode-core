import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { StateManager } from '../StateManager.js';
import { runBackfill, _detectModeFromArtifacts } from './backfill.js';

describe('backfill', () => {
  let sm: StateManager;
  let tempRoot: string;

  beforeEach(() => {
    sm = new StateManager(':memory:');
    sm.initialize();
    tempRoot = join(tmpdir(), `sn-backfill-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(join(tempRoot, '.planning', 'phases'), { recursive: true });
    mkdirSync(join(tempRoot, '.specnode'), { recursive: true });
  });

  afterEach(() => {
    sm.close();
    try { rmSync(tempRoot, { recursive: true, force: true }); } catch {}
  });

  describe('detectModeFromArtifacts', () => {
    it('detects SCOPED when only directory exists', () => {
      const phaseDir = join(tempRoot, '.planning', 'phases', '19-learning-loop');
      mkdirSync(phaseDir, { recursive: true });
      const result = _detectModeFromArtifacts(phaseDir, 19);
      expect(result.mode).toBe('SCOPED');
      expect(result.artifacts).toHaveLength(0);
    });

    it('detects RESEARCHED when RESEARCH.md exists', () => {
      const phaseDir = join(tempRoot, '.planning', 'phases', '19-learning-loop');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '19-RESEARCH.md'), '# Research');
      const result = _detectModeFromArtifacts(phaseDir, 19);
      expect(result.mode).toBe('RESEARCHED');
    });

    it('detects PLANNED when PLAN-FROZEN.md exists', () => {
      const phaseDir = join(tempRoot, '.planning', 'phases', '19-learning-loop');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '19-PLAN-FROZEN.md'), '# Frozen');
      const result = _detectModeFromArtifacts(phaseDir, 19);
      expect(result.mode).toBe('PLANNED');
    });

    it('detects PLANNED when numbered plan files exist', () => {
      const phaseDir = join(tempRoot, '.planning', 'phases', '19-learning-loop');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '19-01-PLAN.md'), '# Plan 01');
      const result = _detectModeFromArtifacts(phaseDir, 19);
      expect(result.mode).toBe('PLANNED');
    });

    it('detects VERIFIED when VERIFICATION.md exists', () => {
      const phaseDir = join(tempRoot, '.planning', 'phases', '19-learning-loop');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '19-VERIFICATION.md'), '# Verification');
      const result = _detectModeFromArtifacts(phaseDir, 19);
      expect(result.mode).toBe('VERIFIED');
      expect(result.artifacts).toContain('VERIFICATION.md');
    });

    it('detects RETROSPECTED when LESSONS.md exists', () => {
      const phaseDir = join(tempRoot, '.planning', 'phases', '19-learning-loop');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '19-LESSONS.md'), '# Lessons');
      const result = _detectModeFromArtifacts(phaseDir, 19);
      expect(result.mode).toBe('RETROSPECTED');
    });

    it('takes highest mode when multiple artifacts exist', () => {
      const phaseDir = join(tempRoot, '.planning', 'phases', '19-learning-loop');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '19-CONTEXT.md'), '# Context');
      writeFileSync(join(phaseDir, '19-RESEARCH.md'), '# Research');
      writeFileSync(join(phaseDir, '19-PLAN-FROZEN.md'), '# Frozen');
      writeFileSync(join(phaseDir, '19-SUMMARY.md'), '# Summary');
      writeFileSync(join(phaseDir, '19-VERIFICATION.md'), '# Verification');
      const result = _detectModeFromArtifacts(phaseDir, 19);
      expect(result.mode).toBe('VERIFIED');
    });
  });

  describe('runBackfill', () => {
    it('processes phase directories and creates transitions', async () => {
      const phaseDir = join(tempRoot, '.planning', 'phases', '19-learning-loop');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '19-SUMMARY.md'), '# Summary');

      const result = await runBackfill(sm, tempRoot);
      expect(result.phasesProcessed).toBe(1);
      // SCOPED(0) through EXECUTING(4) = 5 transitions
      expect(result.transitionsCreated).toBe(5);

      const mode = sm.getCurrentLifecycleMode(19);
      expect(mode).not.toBeNull();
      // Highest mode recorded is EXECUTING (index 4), but getCurrentLifecycleMode
      // returns the last inserted which is EXECUTING
    });

    it('backfill is idempotent', async () => {
      const phaseDir = join(tempRoot, '.planning', 'phases', '19-learning-loop');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '19-CONTEXT.md'), '# Context');

      const result1 = await runBackfill(sm, tempRoot);
      const result2 = await runBackfill(sm, tempRoot);
      expect(result1.phasesProcessed).toBe(result2.phasesProcessed);
      // Second run should still process but upsert skips duplicates
    });

    it('scans archive directories', async () => {
      const archiveDir = join(tempRoot, '.planning', 'archive', 'milestone-v2.1', '14-todo-assessment');
      mkdirSync(archiveDir, { recursive: true });
      writeFileSync(join(archiveDir, '14-VERIFICATION.md'), '# Verification');

      const result = await runBackfill(sm, tempRoot);
      expect(result.phasesProcessed).toBe(1);
      const detail = result.phaseDetails.find(d => d.phaseNumber === 14);
      expect(detail).toBeDefined();
      expect(detail!.detectedMode).toBe('VERIFIED');
    });

    it('phases/ takes precedence over archive/', async () => {
      // Create phase in both locations
      const activeDir = join(tempRoot, '.planning', 'phases', '14-todo-assessment');
      const archiveDir = join(tempRoot, '.planning', 'archive', 'milestone-v2.1', '14-todo-assessment');
      mkdirSync(activeDir, { recursive: true });
      mkdirSync(archiveDir, { recursive: true });
      writeFileSync(join(activeDir, '14-CONTEXT.md'), '# Context');
      writeFileSync(join(archiveDir, '14-VERIFICATION.md'), '# Verification');

      const result = await runBackfill(sm, tempRoot);
      const detail = result.phaseDetails.find(d => d.phaseNumber === 14);
      expect(detail).toBeDefined();
      // phases/ takes precedence, so only SCOPED detected (from CONTEXT.md)
      expect(detail!.source).toBe('.planning/phases/');
    });

    it('handles empty project gracefully', async () => {
      const result = await runBackfill(sm, tempRoot);
      expect(result.phasesProcessed).toBe(0);
    });
  });
});
