// src/core/risk/RiskCollector.ts — Phase 22 Risk Gate I/O gathering

import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import type { RiskInputs } from './types.js';
import { RISK_NEUTRAL_SCORE } from './types.js';
import { RoadmapParser } from '../explorer/RoadmapParser.js';
import type { RoadmapPhase } from '../explorer/types.js';

export class RiskCollector {
  private projectRoot: string;
  private warnings: string[];

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
    this.warnings = [];
  }

  /**
   * Collect risk inputs for a specific phase.
   * Each dimension collection is independently try/caught.
   */
  collect(phaseNumber: number): { inputs: RiskInputs; warnings: string[] } {
    this.warnings = [];

    const roadmapPath = join(this.projectRoot, '.planning/ROADMAP.md');
    const result = RoadmapParser.parseFile(roadmapPath);
    const allPhases = result.phases;

    const targetPhase = allPhases.find(p => p.number === phaseNumber);
    if (!targetPhase) {
      throw new Error(`Phase ${phaseNumber} not found in ROADMAP.md`);
    }

    const dependencyReadiness = this._collectDependencyReadiness(targetPhase, allPhases);
    const scopeComplexity = this._collectScopeComplexity(targetPhase, phaseNumber);
    const blastRadius = this._collectBlastRadius(targetPhase, allPhases);
    const coverageGap = this._collectCoverageGap(targetPhase);
    const historicalRisk = this._collectHistoricalRisk(allPhases, phaseNumber);

    return {
      inputs: {
        phaseNumber,
        phaseName: targetPhase.name,
        phaseSlug: targetPhase.featureSlug,
        dependencyReadiness,
        scopeComplexity,
        blastRadius,
        coverageGap,
        historicalRisk,
        warnings: [...this.warnings],
      },
      warnings: [...this.warnings],
    };
  }

  private _collectDependencyReadiness(
    targetPhase: RoadmapPhase,
    allPhases: RoadmapPhase[],
  ): RiskInputs['dependencyReadiness'] {
    try {
      const totalDeps = targetPhase.dependsOn.length;
      const unmetDeps: number[] = [];
      let metDeps = 0;

      for (const depNum of targetPhase.dependsOn) {
        const depPhase = allPhases.find(p => p.number === depNum);
        if (depPhase && depPhase.completed) {
          metDeps++;
        } else {
          unmetDeps.push(depNum);
        }
      }

      return { totalDeps, metDeps, unmetDeps };
    } catch (error: any) {
      this.warnings.push(`Failed to collect Dependency Readiness: ${error.message}`);
      return { totalDeps: 0, metDeps: 0, unmetDeps: [] };
    }
  }

  private _collectScopeComplexity(
    targetPhase: RoadmapPhase,
    phaseNumber: number,
  ): RiskInputs['scopeComplexity'] {
    try {
      const reqPath = join(this.projectRoot, '.planning/REQUIREMENTS.md');
      if (!existsSync(reqPath)) {
        return {
          requirementCount: 0,
          successCriteriaCount: targetPhase.successCriteria.length,
          requirementWordCount: 0,
          integrationMentions: 0,
        };
      }

      const content = readFileSync(reqPath, 'utf-8');
      const sections = content.split(/^### [A-Z]+-\d+:/m);

      let requirementCount = 0;
      let requirementWordCount = 0;
      const phaseRegex = new RegExp('\\*\\*Phase:\\*\\*\\s*' + phaseNumber + '\\b');

      for (let i = 1; i < sections.length; i++) {
        if (phaseRegex.test(sections[i])) {
          requirementCount++;
          requirementWordCount += sections[i].split(/\s+/).filter(w => w.length > 0).length;
        }
      }

      // [H:C4-6] Count integration mentions with word-boundary regex
      const integrationRegex = /\b(connects|integrates|extends|replaces|modifies|calls|imports)\b/gi;
      let integrationMentions = 0;
      const textToSearch = sections.filter((_, i) => i > 0 && phaseRegex.test(sections[i] || '')).join(' ') + ' ' + targetPhase.goal;
      const matches = textToSearch.match(integrationRegex);
      if (matches) integrationMentions = matches.length;

      return {
        requirementCount,
        successCriteriaCount: targetPhase.successCriteria.length,
        requirementWordCount,
        integrationMentions,
      };
    } catch (error: any) {
      this.warnings.push(`Failed to collect Scope Complexity: ${error.message}`);
      return { requirementCount: 0, successCriteriaCount: 0, requirementWordCount: 0, integrationMentions: 0 };
    }
  }

  private _collectBlastRadius(
    targetPhase: RoadmapPhase,
    allPhases: RoadmapPhase[],
  ): RiskInputs['blastRadius'] {
    try {
      // Count downstream phases that depend on this one
      const downstreamPhaseCount = allPhases.filter(p =>
        p.dependsOn.includes(targetPhase.number),
      ).length;

      // [H:C4-7] Estimate file count from success criteria
      const fileRegex = /(\d+)\s+(files?|tables?|commands?|modules?|classes?|functions?|references?|documents?|artifacts?|tests?)/gi;
      let estimatedFileCount = 0;
      for (const criteria of targetPhase.successCriteria) {
        let match: RegExpExecArray | null;
        const re = new RegExp(fileRegex.source, fileRegex.flags);
        while ((match = re.exec(criteria)) !== null) {
          estimatedFileCount += parseInt(match[1], 10);
        }
      }
      if (estimatedFileCount === 0) {
        estimatedFileCount = targetPhase.successCriteria.length;
      }

      // Detect documentation-only
      const docKeywords = /\b(document|guide|changelog|reference|FRAMEWORK\.MD|CHANGELOG)\b/i;
      const codeKeywords = /\b(table|command|CLI|module|function|class)\b/i;
      const allDoc = targetPhase.successCriteria.every(c => docKeywords.test(c));
      const anyCode = targetPhase.successCriteria.some(c => codeKeywords.test(c));
      const isDocumentationOnly = allDoc && !anyCode;

      return { downstreamPhaseCount, estimatedFileCount, isDocumentationOnly };
    } catch (error: any) {
      this.warnings.push(`Failed to collect Blast Radius: ${error.message}`);
      return { downstreamPhaseCount: 0, estimatedFileCount: 0, isDocumentationOnly: false };
    }
  }

  private _collectCoverageGap(
    targetPhase: RoadmapPhase,
  ): RiskInputs['coverageGap'] {
    try {
      // [H:C1-5] Multi-heuristic directory lookup
      const slug = targetPhase.featureSlug;
      const candidates = [
        join(this.projectRoot, 'src/core', slug),
        join(this.projectRoot, 'src/core', slug.replace(/-/g, '')),
        join(this.projectRoot, 'src/core', slug.replace(/-[^-]+$/, '')),
        join(this.projectRoot, 'src/cli/commands', slug + '.ts'),
      ];

      let sourceDir: string | null = null;
      for (const candidate of candidates) {
        if (existsSync(candidate)) {
          sourceDir = candidate;
          break;
        }
      }

      if (!sourceDir) {
        return { relevantSourceFiles: 0, relevantTestFiles: 0, testRatio: null };
      }

      // If it's a file (not directory), check just that file
      const stats = statSync(sourceDir);
      if (!stats.isDirectory()) {
        const hasTest = existsSync(sourceDir.replace(/\.ts$/, '.test.ts'));
        return {
          relevantSourceFiles: 1,
          relevantTestFiles: hasTest ? 1 : 0,
          testRatio: hasTest ? 1.0 : 0.0,
        };
      }

      const files = readdirSync(sourceDir).filter(f => f.endsWith('.ts'));
      const sourceFiles = files.filter(f => !f.endsWith('.test.ts') && !f.endsWith('.d.ts'));
      const testFiles = files.filter(f => f.endsWith('.test.ts'));

      const testRatio = sourceFiles.length > 0 ? testFiles.length / sourceFiles.length : null;

      return {
        relevantSourceFiles: sourceFiles.length,
        relevantTestFiles: testFiles.length,
        testRatio,
      };
    } catch (error: any) {
      this.warnings.push(`Failed to collect Coverage Gap: ${error.message}`);
      return { relevantSourceFiles: 0, relevantTestFiles: 0, testRatio: null };
    }
  }

  private _collectHistoricalRisk(
    allPhases: RoadmapPhase[],
    currentPhaseNumber: number,
  ): RiskInputs['historicalRisk'] {
    try {
      // [H:C1-3] Find milestone peers: completed phases in same milestone, only from .planning/phases/
      const currentPhase = allPhases.find(p => p.number === currentPhaseNumber);
      if (!currentPhase) {
        return { priorPhaseCount: 0, avgRetryRate: null, avgBomGaps: null, avgVerificationFailures: null, avgPlanCount: null };
      }

      const peers = allPhases.filter(
        p => p.milestone === currentPhase.milestone && p.completed && p.number !== currentPhaseNumber,
      );

      if (peers.length === 0) {
        return { priorPhaseCount: 0, avgRetryRate: null, avgBomGaps: null, avgVerificationFailures: null, avgPlanCount: null };
      }

      let totalRetries = 0;
      let totalBomGaps = 0;
      let totalVerFails = 0;
      let totalPlanCount = 0;
      let retryCount = 0;
      let bomCount = 0;
      let verCount = 0;
      let planCount = 0;

      const phasesDir = join(this.projectRoot, '.planning/phases');

      for (const peer of peers) {
        const slug = peer.featureSlug;
        const dirName = `${peer.number}-${slug}`;
        const phaseDir = join(phasesDir, dirName);

        if (!existsSync(phaseDir)) continue;

        // [H:C3-6] File size guard — skip files > 1MB
        const summaryPath = join(phaseDir, 'SUMMARY.md');
        if (existsSync(summaryPath)) {
          const stats = statSync(summaryPath);
          if (stats.size <= 1_000_000) {
            const summary = readFileSync(summaryPath, 'utf-8');
            const retryMatches = summary.match(/retry/gi);
            if (retryMatches) {
              totalRetries += retryMatches.length > 0 ? 1 : 0;
            }
            retryCount++;

            const bomGapMatch = summary.match(/MISSING_FROM_BOM[:\s]*(\d+)|UNPLANNED_ADDITIONS[:\s]*(\d+)/g);
            if (bomGapMatch) {
              const gapValues = bomGapMatch.map(m => {
                const numMatch = m.match(/(\d+)/);
                return numMatch ? parseInt(numMatch[1], 10) : 0;
              });
              const hasGaps = gapValues.some(v => v > 0);
              totalBomGaps += hasGaps ? 1 : 0;
            }
            bomCount++;
          }
        }

        const verPath = join(phaseDir, 'VERIFICATION.md');
        if (existsSync(verPath)) {
          const stats = statSync(verPath);
          if (stats.size <= 1_000_000) {
            const ver = readFileSync(verPath, 'utf-8');
            const failMatches = ver.match(/FAIL/g);
            if (failMatches && failMatches.length > 0) {
              totalVerFails++;
            }
            verCount++;
          }
        }

        // Count plan files
        const dirFiles = readdirSync(phaseDir);
        const planFiles = dirFiles.filter(f => new RegExp(`^${peer.number}-\\d+-PLAN\\.md$`).test(f));
        totalPlanCount += planFiles.length > 0 ? planFiles.length : 1;
        planCount++;
      }

      return {
        priorPhaseCount: peers.length,
        avgRetryRate: retryCount > 0 ? totalRetries / retryCount : null,
        avgBomGaps: bomCount > 0 ? totalBomGaps / bomCount : null,
        avgVerificationFailures: verCount > 0 ? totalVerFails / verCount : null,
        avgPlanCount: planCount > 0 ? totalPlanCount / planCount : null,
      };
    } catch (error: any) {
      this.warnings.push(`Failed to collect Historical Risk: ${error.message}`);
      return { priorPhaseCount: 0, avgRetryRate: null, avgBomGaps: null, avgVerificationFailures: null, avgPlanCount: null };
    }
  }
}
