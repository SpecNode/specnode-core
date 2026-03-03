/**
 * FrameworkDetector — Detect web framework from project files.
 *
 * Three-phase detection:
 *   1. package.json dependency scan
 *   2. Config file pattern matching
 *   3. Import pattern grep
 *
 * Pure deterministic — no LLM.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FileScanner } from '../mapper/FileScanner.js';
import type { FrameworkId, FrameworkDetectionResult } from './types.js';

// ---------------------------------------------------------------------------
// Detection rules
// ---------------------------------------------------------------------------

interface DetectionRule {
  framework: FrameworkId;
  /** package.json dependency names (any match triggers). */
  dependencies: string[];
  /** Config files whose existence signals this framework. */
  configFiles: string[];
  /** Import patterns to grep for (regex). */
  importPatterns: RegExp[];
}

const RULES: DetectionRule[] = [
  {
    framework: 'nextjs',
    dependencies: ['next'],
    configFiles: ['next.config.js', 'next.config.mjs', 'next.config.ts'],
    importPatterns: [/from\s+['"]next\//],
  },
  {
    framework: 'nestjs',
    dependencies: ['@nestjs/core', '@nestjs/common'],
    configFiles: ['nest-cli.json'],
    importPatterns: [/from\s+['"]@nestjs\//],
  },
  {
    framework: 'fastify',
    dependencies: ['fastify'],
    configFiles: [],
    importPatterns: [/from\s+['"]fastify['"]/],
  },
  {
    framework: 'express',
    dependencies: ['express'],
    configFiles: [],
    importPatterns: [/require\(['"]express['"]\)/, /from\s+['"]express['"]/],
  },
  {
    framework: 'koa',
    dependencies: ['koa'],
    configFiles: [],
    importPatterns: [/from\s+['"]koa['"]/],
  },
  {
    framework: 'hapi',
    dependencies: ['@hapi/hapi'],
    configFiles: [],
    importPatterns: [/from\s+['"]@hapi\/hapi['"]/],
  },
  {
    framework: 'django',
    dependencies: [],
    configFiles: ['manage.py', 'settings.py'],
    importPatterns: [/from\s+django/, /import\s+django/],
  },
  {
    framework: 'flask',
    dependencies: [],
    configFiles: [],
    importPatterns: [/from\s+flask\s+import/, /import\s+flask/],
  },
  {
    framework: 'fastapi',
    dependencies: [],
    configFiles: [],
    importPatterns: [/from\s+fastapi\s+import/, /import\s+fastapi/],
  },
  {
    framework: 'spring',
    dependencies: [],
    configFiles: ['pom.xml', 'build.gradle', 'build.gradle.kts'],
    importPatterns: [/import\s+org\.springframework/],
  },
  {
    framework: 'gin',
    dependencies: [],
    configFiles: [],
    importPatterns: [/github\.com\/gin-gonic\/gin/],
  },
  {
    framework: 'fiber',
    dependencies: [],
    configFiles: [],
    importPatterns: [/github\.com\/gofiber\/fiber/],
  },
  {
    framework: 'rails',
    dependencies: [],
    configFiles: ['Gemfile', 'config/routes.rb'],
    importPatterns: [/Rails\.application/],
  },
];

// ---------------------------------------------------------------------------
// Detector
// ---------------------------------------------------------------------------

export class FrameworkDetector {
  private scanner: FileScanner;

  constructor(scanner?: FileScanner) {
    this.scanner = scanner ?? new FileScanner();
  }

  /**
   * Detect the framework used in a project directory.
   * Returns the highest-confidence match, or 'unknown' if none detected.
   */
  async detect(projectRoot: string): Promise<FrameworkDetectionResult> {
    const scores = new Map<FrameworkId, { score: number; evidence: string[] }>();

    for (const rule of RULES) {
      const evidence: string[] = [];
      let score = 0;

      // Phase 1: package.json deps
      score += this._checkDependencies(projectRoot, rule, evidence);

      // Phase 2: config files
      score += this._checkConfigFiles(projectRoot, rule, evidence);

      if (score > 0) {
        scores.set(rule.framework, { score, evidence });
      }
    }

    // Phase 3: import pattern grep (only if no clear winner from phases 1-2)
    const topScore = Math.max(0, ...[...scores.values()].map(s => s.score));
    if (topScore < 0.6) {
      await this._checkImportPatterns(projectRoot, scores);
    }

    // Pick winner
    let best: FrameworkId = 'unknown';
    let bestScore = 0;
    let bestEvidence: string[] = [];

    for (const [fw, { score, evidence }] of scores) {
      if (score > bestScore) {
        best = fw;
        bestScore = score;
        bestEvidence = evidence;
      }
    }

    return {
      framework: best,
      confidence: Math.min(bestScore, 1),
      evidence: bestEvidence,
    };
  }

  /**
   * Detect all frameworks in a project (multi-framework support).
   */
  async detectAll(projectRoot: string): Promise<FrameworkDetectionResult[]> {
    const scores = new Map<FrameworkId, { score: number; evidence: string[] }>();

    for (const rule of RULES) {
      const evidence: string[] = [];
      let score = 0;
      score += this._checkDependencies(projectRoot, rule, evidence);
      score += this._checkConfigFiles(projectRoot, rule, evidence);

      if (score > 0) {
        scores.set(rule.framework, { score, evidence });
      }
    }

    await this._checkImportPatterns(projectRoot, scores);

    const results: FrameworkDetectionResult[] = [];
    for (const [fw, { score, evidence }] of scores) {
      if (score >= 0.2) {
        results.push({
          framework: fw,
          confidence: Math.min(score, 1),
          evidence,
        });
      }
    }

    return results.sort((a, b) => b.confidence - a.confidence);
  }

  // -----------------------------------------------------------------------
  // Phase 1: package.json
  // -----------------------------------------------------------------------

  private _checkDependencies(
    projectRoot: string,
    rule: DetectionRule,
    evidence: string[]
  ): number {
    if (rule.dependencies.length === 0) return 0;

    const pkgPath = join(projectRoot, 'package.json');
    if (!existsSync(pkgPath)) return 0;

    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
      const allDeps = {
        ...pkg.dependencies,
        ...pkg.devDependencies,
      };

      let matched = 0;
      for (const dep of rule.dependencies) {
        if (allDeps[dep]) {
          matched++;
          evidence.push(`package.json: ${dep}@${allDeps[dep]}`);
        }
      }

      if (matched > 0) {
        return matched / rule.dependencies.length * 0.5;
      }
    } catch {
      // Malformed package.json — skip
    }

    return 0;
  }

  // -----------------------------------------------------------------------
  // Phase 2: Config files
  // -----------------------------------------------------------------------

  private _checkConfigFiles(
    projectRoot: string,
    rule: DetectionRule,
    evidence: string[]
  ): number {
    if (rule.configFiles.length === 0) return 0;

    let matched = 0;
    for (const cfg of rule.configFiles) {
      if (existsSync(join(projectRoot, cfg))) {
        matched++;
        evidence.push(`config: ${cfg}`);
      }
    }

    if (matched > 0) {
      return matched / rule.configFiles.length * 0.3;
    }

    return 0;
  }

  // -----------------------------------------------------------------------
  // Phase 3: Import patterns
  // -----------------------------------------------------------------------

  private async _checkImportPatterns(
    projectRoot: string,
    scores: Map<FrameworkId, { score: number; evidence: string[] }>
  ): Promise<void> {
    let files: string[];
    try {
      files = await this.scanner.scan(projectRoot);
    } catch {
      return;
    }

    // Sample up to 50 files for speed
    const sample = files.slice(0, 50);

    for (const filePath of sample) {
      let source: string;
      try {
        source = readFileSync(filePath, 'utf-8');
      } catch {
        continue;
      }

      for (const rule of RULES) {
        for (const pattern of rule.importPatterns) {
          if (pattern.test(source)) {
            const entry = scores.get(rule.framework) ?? { score: 0, evidence: [] };
            entry.score += 0.2;
            entry.evidence.push(`import: ${pattern.source} in ${filePath}`);
            scores.set(rule.framework, entry);
            break; // One match per rule per file is enough
          }
        }
      }
    }
  }
}
