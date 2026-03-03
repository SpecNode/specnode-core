/**
 * MilestoneDataLoader — Loads milestone metrics from filesystem for comparison.
 *
 * Scans two directory patterns:
 * - .planning/milestones/{version}-ROADMAP.md (active milestones)
 * - .planning/archive/milestone-{version}/ (archived milestones)
 *
 * For the current milestone, uses .planning/ROADMAP.md directly.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { RoadmapParser } from '../explorer/RoadmapParser.js';
import type { MilestoneMetrics, MilestoneComparison } from './types.js';

export class MilestoneDataLoader {
  private projectRoot: string;
  private warnings: string[];

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
    this.warnings = [];
  }

  getWarnings(): string[] {
    return [...this.warnings];
  }

  /**
   * Load metrics for a specific milestone version.
   * @param version - Milestone version string, e.g. 'v1.0', 'v2.1'
   * @returns MilestoneMetrics with null for unavailable fields
   */
  loadMilestoneMetrics(version: string): MilestoneMetrics {
    const result: MilestoneMetrics = {
      version,
      phaseCount: 0,
      completedPhases: 0,
      avgBomCompliance: null,
      testFileCount: null,
      totalDurationDays: null,
      unplannedAdditions: null,
      requirementCount: null,
    };

    // Determine which ROADMAP.md and phase directories to use
    let roadmapPath: string | null = null;
    let phaseBaseDir: string | null = null;
    let isCurrentMilestone = false;

    // Check if this is the current milestone by reading STATE.md
    try {
      const statePath = join(this.projectRoot, '.planning', 'STATE.md');
      if (existsSync(statePath)) {
        const stateContent = readFileSync(statePath, 'utf-8');
        const fmMatch = stateContent.match(/^---\n([\s\S]*?)\n---/);
        if (fmMatch) {
          const milestoneMatch = fmMatch[1].match(/milestone:\s*(\S+)/);
          if (milestoneMatch && milestoneMatch[1] === version) {
            isCurrentMilestone = true;
          }
        }
      }
    } catch {
      // Ignore STATE.md read errors
    }

    if (isCurrentMilestone) {
      roadmapPath = join(this.projectRoot, '.planning', 'ROADMAP.md');
      phaseBaseDir = join(this.projectRoot, '.planning', 'phases');
    }

    // Pattern (a): .planning/milestones/{version}-ROADMAP.md
    if (!roadmapPath) {
      const milestonePath = join(this.projectRoot, '.planning', 'milestones', `${version}-ROADMAP.md`);
      if (existsSync(milestonePath)) {
        roadmapPath = milestonePath;
        phaseBaseDir = join(this.projectRoot, '.planning', 'milestones', `${version}-phases`);
      }
    }

    // Pattern (b): .planning/archive/milestone-{version}/
    if (!roadmapPath) {
      const archivePath = join(this.projectRoot, '.planning', 'archive', `milestone-${version}`, 'ROADMAP.md');
      if (existsSync(archivePath)) {
        roadmapPath = archivePath;
        phaseBaseDir = join(this.projectRoot, '.planning', 'archive', `milestone-${version}`);
      }
    }

    if (!roadmapPath) {
      this.warnings.push(`MilestoneDataLoader: No ROADMAP.md found for ${version}`);
      return result;
    }

    // Parse ROADMAP.md for phase counts
    try {
      const parseResult = RoadmapParser.parseFile(roadmapPath);
      result.phaseCount = parseResult.phases.length;
      result.completedPhases = parseResult.phases.filter(p => p.completed).length;
    } catch (e) {
      this.warnings.push(`MilestoneDataLoader: Failed to parse ROADMAP.md for ${version}: ${e instanceof Error ? e.message : String(e)}`);
    }

    // Scan phase directories for SUMMARY.md files
    if (phaseBaseDir && existsSync(phaseBaseDir)) {
      const bomValues: number[] = [];
      let unplannedTotal = 0;
      let foundUnplanned = false;
      const planMtimes: number[] = [];
      const summaryMtimes: number[] = [];

      try {
        const subdirs = readdirSync(phaseBaseDir, { withFileTypes: true })
          .filter(d => d.isDirectory())
          .map(d => d.name);

        for (const subdir of subdirs) {
          const subdirPath = join(phaseBaseDir, subdir);
          let files: string[];
          try {
            files = readdirSync(subdirPath);
          } catch {
            continue;
          }

          // Collect SUMMARY.md metrics
          const summaryFiles = files.filter(f => f.endsWith('SUMMARY.md'));
          for (const sf of summaryFiles) {
            const sfPath = join(subdirPath, sf);
            try {
              const content = readFileSync(sfPath, 'utf-8');

              // Extract BOM_COMPLIANCE
              const bomMatch = content.match(/BOM_COMPLIANCE[:\s]+(\d+(?:\.\d+)?)\s*%/i);
              if (bomMatch) {
                bomValues.push(parseFloat(bomMatch[1]));
              }

              // Extract UNPLANNED_ADDITIONS
              const uaMatch = content.match(/UNPLANNED_ADDITIONS[:\s]+(\d+|None)/i);
              if (uaMatch) {
                foundUnplanned = true;
                const val = uaMatch[1];
                if (!/^none$/i.test(val)) {
                  unplannedTotal += parseInt(val, 10);
                }
              }

              // Collect mtime for duration calculation
              try {
                summaryMtimes.push(statSync(sfPath).mtimeMs);
              } catch {
                // skip
              }
            } catch (e) {
              this.warnings.push(`MilestoneDataLoader: Failed to read ${sfPath}: ${e instanceof Error ? e.message : String(e)}`);
            }
          }

          // Collect PLAN.md mtimes for duration calculation
          const planFiles = files.filter(f => f.endsWith('PLAN.md') || /\d+-\d+-PLAN\.md/.test(f));
          for (const pf of planFiles) {
            try {
              planMtimes.push(statSync(join(subdirPath, pf)).mtimeMs);
            } catch {
              // skip
            }
          }
        }
      } catch (e) {
        this.warnings.push(`MilestoneDataLoader: Failed to scan phase directories for ${version}: ${e instanceof Error ? e.message : String(e)}`);
      }

      // Compute avgBomCompliance
      if (bomValues.length > 0) {
        result.avgBomCompliance = bomValues.reduce((sum, v) => sum + v, 0) / bomValues.length;
      }

      // Compute unplannedAdditions
      if (foundUnplanned) {
        result.unplannedAdditions = unplannedTotal;
      }

      /**
       * Compute totalDurationDays for archived milestones ONLY.
       * Uses mtime of earliest PLAN.md minus mtime of latest SUMMARY.md.
       * CAVEAT: mtime-based duration is approximate and can be affected by
       * git operations, file copies, or filesystem behaviors.
       */
      if (!isCurrentMilestone && planMtimes.length > 0 && summaryMtimes.length > 0) {
        const earliestPlan = Math.min(...planMtimes);
        const latestSummary = Math.max(...summaryMtimes);
        if (latestSummary > earliestPlan) {
          result.totalDurationDays = (latestSummary - earliestPlan) / (1000 * 60 * 60 * 24);
        }
      }
    }

    /**
     * Test file counting: only for current milestone.
     * For archived milestones, testFileCount remains null.
     * This reflects cumulative test state, not a milestone-specific snapshot.
     */
    if (isCurrentMilestone) {
      try {
        const { globSync } = require('glob');
        const testFiles = globSync('src/**/*.test.ts', { cwd: this.projectRoot });
        result.testFileCount = testFiles.length;
      } catch {
        // glob not available, try manual count
        try {
          const countTestFiles = (dir: string): number => {
            let count = 0;
            if (!existsSync(dir)) return 0;
            const entries = readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
              const fullPath = join(dir, entry.name);
              if (entry.isDirectory()) {
                count += countTestFiles(fullPath);
              } else if (entry.name.endsWith('.test.ts')) {
                count++;
              }
            }
            return count;
          };
          result.testFileCount = countTestFiles(join(this.projectRoot, 'src'));
        } catch {
          // Cannot count test files
        }
      }
    }

    // Count requirements
    try {
      const reqPaths = [
        join(this.projectRoot, '.planning', 'REQUIREMENTS.md'),
        join(this.projectRoot, '.planning', 'archive', `milestone-${version}`, 'REQUIREMENTS.md'),
        join(this.projectRoot, '.planning', 'milestones', `${version}-REQUIREMENTS.md`),
      ];
      for (const reqPath of reqPaths) {
        if (existsSync(reqPath)) {
          const content = readFileSync(reqPath, 'utf-8');
          const matches = content.match(/^### [A-Z]+-\d+/gm);
          if (matches) {
            result.requirementCount = matches.length;
          }
          break;
        }
      }
    } catch (e) {
      this.warnings.push(`MilestoneDataLoader: Failed to count requirements for ${version}: ${e instanceof Error ? e.message : String(e)}`);
    }

    return result;
  }

  /**
   * Compare two milestones side-by-side.
   */
  compareMilestones(leftVersion: string, rightVersion: string): MilestoneComparison {
    const left = this.loadMilestoneMetrics(leftVersion);
    const right = this.loadMilestoneMetrics(rightVersion);

    const numericFields: Array<{ key: string; field: keyof MilestoneMetrics; lowerIsBetter?: boolean }> = [
      { key: 'phaseCount', field: 'phaseCount' },
      { key: 'completedPhases', field: 'completedPhases' },
      { key: 'avgBomCompliance', field: 'avgBomCompliance' },
      { key: 'testFileCount', field: 'testFileCount' },
      { key: 'totalDurationDays', field: 'totalDurationDays', lowerIsBetter: true },
      { key: 'unplannedAdditions', field: 'unplannedAdditions', lowerIsBetter: true },
      { key: 'requirementCount', field: 'requirementCount' },
    ];

    const deltas: MilestoneComparison['deltas'] = {};

    for (const { key, field, lowerIsBetter } of numericFields) {
      const leftVal = left[field] as number | null;
      const rightVal = right[field] as number | null;
      const delta = (leftVal !== null && rightVal !== null) ? rightVal - leftVal : null;
      let improved: boolean | null = null;
      if (delta !== null) {
        improved = lowerIsBetter ? delta < 0 : delta > 0;
      }
      deltas[key] = { left: leftVal, right: rightVal, delta, improved };
    }

    return { left, right, deltas };
  }
}
