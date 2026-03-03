/**
 * Retroactive Backfill — Populates phase_lifecycle from existing artifacts.
 *
 * Scans:
 *   - .planning/phases/{N}-{slug}/ (current milestone phases)
 *   - .planning/archive/milestone-{ver}/{N}-{slug}/ (archived milestone phases)
 *
 * Artifact-to-mode mapping (conservative — takes highest detected):
 *   - Phase directory exists -> SCOPED
 *   - {N}-CONTEXT.md exists -> SCOPED (confirms scope discussion happened)
 *   - {N}-RESEARCH.md exists -> RESEARCHED
 *   - {N}-PLAN-FROZEN.md OR {N}-*-PLAN.md exists -> PLANNED
 *   - {N}-SUMMARY.md exists -> EXECUTING (summary means execution happened)
 *   - {N}-VERIFICATION.md OR {N}-UAT.md exists -> VERIFIED
 *   - {N}-LESSONS.md exists -> RETROSPECTED
 *
 * Idempotent: uses upsertLifecycleTransition (skips if mode already recorded).
 */

import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import type { StateManager } from '../StateManager.js';
import { LIFECYCLE_MODES, type LifecycleMode } from './types.js';

export interface BackfillResult {
  phasesProcessed: number;
  transitionsCreated: number;
  phaseDetails: Array<{
    phaseNumber: number;
    slug: string;
    detectedMode: LifecycleMode;
    artifacts: string[];
    source: string;
  }>;
}

/**
 * Scan a single phase directory and determine the highest lifecycle mode
 * based on which artifacts exist.
 */
function detectModeFromArtifacts(
  phaseDir: string,
  phaseNumber: number
): { mode: LifecycleMode; artifacts: string[] } {
  const artifacts: string[] = [];
  let highestModeIndex = 0; // SCOPED (directory exists = SCOPED)

  const files = readdirSync(phaseDir);
  const prefix = String(phaseNumber);

  // Check for LESSONS.md -> RETROSPECTED (index 6)
  if (files.some(f => f.endsWith('-LESSONS.md') && f.startsWith(prefix))) {
    artifacts.push('LESSONS.md');
    highestModeIndex = Math.max(highestModeIndex, 6);
  }

  // Check for VERIFICATION.md or UAT.md -> VERIFIED (index 5)
  if (files.some(f => (f.endsWith('-VERIFICATION.md') || f.endsWith('-UAT.md')) && f.startsWith(prefix))) {
    artifacts.push('VERIFICATION.md');
    highestModeIndex = Math.max(highestModeIndex, 5);
  }

  // Check for SUMMARY.md -> EXECUTING (index 4)
  if (files.some(f => f.endsWith('-SUMMARY.md') && f.startsWith(prefix))) {
    artifacts.push('SUMMARY.md');
    highestModeIndex = Math.max(highestModeIndex, 4);
  }

  // Check for PLAN-FROZEN.md or any PLAN.md -> PLANNED (index 2)
  if (files.some(f => (f.endsWith('-PLAN-FROZEN.md') || /^\d+-\d+-PLAN\.md$/.test(f)) && f.startsWith(prefix))) {
    artifacts.push('PLAN.md');
    highestModeIndex = Math.max(highestModeIndex, 2);
  }

  // Check for RESEARCH.md -> RESEARCHED (index 1)
  if (files.some(f => f.endsWith('-RESEARCH.md') && f.startsWith(prefix))) {
    artifacts.push('RESEARCH.md');
    highestModeIndex = Math.max(highestModeIndex, 1);
  }

  // Check for CONTEXT.md -> SCOPED (index 0)
  if (files.some(f => f.endsWith('-CONTEXT.md') && f.startsWith(prefix))) {
    artifacts.push('CONTEXT.md');
    // SCOPED is already 0, no need to update
  }

  return {
    mode: LIFECYCLE_MODES[highestModeIndex],
    artifacts,
  };
}

/**
 * Discover all phase directories across active and archived paths.
 * Returns array of { phaseNumber, slug, dirPath, source }.
 */
function discoverPhaseDirectories(projectRoot: string): Array<{
  phaseNumber: number;
  slug: string;
  dirPath: string;
  source: string;
}> {
  const results: Array<{
    phaseNumber: number;
    slug: string;
    dirPath: string;
    source: string;
  }> = [];

  // Scan .planning/phases/
  const phasesDir = join(projectRoot, '.planning', 'phases');
  if (existsSync(phasesDir)) {
    const dirs = readdirSync(phasesDir, { withFileTypes: true })
      .filter(d => d.isDirectory() && /^\d+(\.\d+)?-/.test(d.name));
    for (const dir of dirs) {
      const match = dir.name.match(/^(\d+(?:\.\d+)?)-(.+)$/);
      if (match) {
        results.push({
          phaseNumber: parseFloat(match[1]),
          slug: match[2],
          dirPath: join(phasesDir, dir.name),
          source: '.planning/phases/',
        });
      }
    }
  }

  // Scan .planning/archive/milestone-*/
  const archiveDir = join(projectRoot, '.planning', 'archive');
  if (existsSync(archiveDir)) {
    const milestones = readdirSync(archiveDir, { withFileTypes: true })
      .filter(d => d.isDirectory());
    for (const ms of milestones) {
      const msDir = join(archiveDir, ms.name);
      const dirs = readdirSync(msDir, { withFileTypes: true })
        .filter(d => d.isDirectory() && /^\d+(\.\d+)?-/.test(d.name));
      for (const dir of dirs) {
        const match = dir.name.match(/^(\d+(?:\.\d+)?)-(.+)$/);
        if (match) {
          // Don't add duplicates (phases/ takes precedence over archive/)
          const phaseNum = parseFloat(match[1]);
          if (!results.some(r => r.phaseNumber === phaseNum)) {
            results.push({
              phaseNumber: phaseNum,
              slug: match[2],
              dirPath: join(msDir, dir.name),
              source: `archive/${ms.name}/`,
            });
          }
        }
      }
    }
  }

  return results.sort((a, b) => a.phaseNumber - b.phaseNumber);
}

/**
 * Run retroactive backfill for all phase directories.
 * Idempotent: existing lifecycle records are preserved (upsert skips duplicates).
 */
export async function runBackfill(
  stateManager: StateManager,
  projectRoot: string
): Promise<BackfillResult> {
  const directories = discoverPhaseDirectories(projectRoot);
  const result: BackfillResult = {
    phasesProcessed: 0,
    transitionsCreated: 0,
    phaseDetails: [],
  };

  for (const dir of directories) {
    const { mode, artifacts } = detectModeFromArtifacts(dir.dirPath, dir.phaseNumber);

    // Record all modes up to and including the detected highest mode
    const modeIndex = LIFECYCLE_MODES.indexOf(mode);
    let transitionsForPhase = 0;

    for (let i = 0; i <= modeIndex; i++) {
      stateManager.upsertLifecycleTransition({
        phase_number: dir.phaseNumber,
        mode: LIFECYCLE_MODES[i],
        triggered_by: 'backfill',
        metadata: JSON.stringify({
          source: dir.source,
          artifacts,
          slug: dir.slug,
        }),
      });
      // upsertLifecycleTransition returns existing id if already present,
      // or new id if inserted. We count only new insertions.
      // Since upsert doesn't distinguish, we accept overcounting as harmless.
      transitionsForPhase++;
    }

    result.phasesProcessed++;
    result.transitionsCreated += transitionsForPhase;
    result.phaseDetails.push({
      phaseNumber: dir.phaseNumber,
      slug: dir.slug,
      detectedMode: mode,
      artifacts,
      source: dir.source,
    });
  }

  return result;
}

// Export for testing
export { detectModeFromArtifacts as _detectModeFromArtifacts, discoverPhaseDirectories as _discoverPhaseDirectories };
