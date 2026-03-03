// src/core/quality/BugResolver.ts — Phase 34 Bug Hunter resolution engine

import { readFileSync, writeFileSync, readdirSync, existsSync, renameSync, mkdirSync } from 'fs';
import { join, basename, normalize, resolve } from 'path';
import { createHash } from 'crypto';
import yaml from 'js-yaml';
import chalk from 'chalk';
import type { StateManager } from '../StateManager.js';
import type { Bug, BugCategory } from './types.js';
import { BUG_CATEGORY_TO_LESSON_CATEGORY } from './types.js';

export class BugResolver {
  constructor(
    private projectRoot: string,
    private stateManager: StateManager,
  ) {}

  resolveBug(
    bugId: string,
    options?: { phase?: number; commit?: string },
  ): { success: boolean; errors: string[]; warnings: string[] } {
    const warnings: string[] = [];

    // (a) Find the bug file in open/
    const bugsOpenDir = join(this.projectRoot, '.planning', 'bugs', 'open');
    const bugFilePath = this.findBugFile(bugId, bugsOpenDir);
    if (!bugFilePath) {
      return { success: false, errors: ['Bug file not found in .planning/bugs/open/'], warnings: [] };
    }

    // (b) Parse the bug file
    const parsed = this.parseBugFile(bugFilePath);
    if (!parsed) {
      return { success: false, errors: ['Failed to parse bug file'], warnings: [] };
    }

    const { frontmatter, body } = parsed;

    // (c) Validate resolution gates
    const gates = this.validateResolutionGates(body);
    if (gates.warnings.length > 0) warnings.push(...gates.warnings);
    if (!gates.valid) {
      return { success: false, errors: gates.errors, warnings };
    }

    // Check regression guard test file existence
    if (gates.testFilePaths) {
      for (const guardPath of gates.testFilePaths) {
        if (!existsSync(normalize(resolve(this.projectRoot, guardPath)))) {
          return {
            success: false,
            errors: [`Regression guard references ${guardPath} which does not exist on disk.`],
            warnings,
          };
        }
      }
    }

    const now = new Date();
    const isoNow = now.toISOString();

    // (d) Update frontmatter
    frontmatter.status = 'resolved';
    frontmatter.resolved_at = isoNow;
    frontmatter.resolved_by_phase = options?.phase || null;
    frontmatter.resolved_by_commit = options?.commit || null;
    frontmatter.updated_at = isoNow;

    // Add timeline entry
    const updatedBody = body + `\n- ${isoNow} | Resolved | system\n`;

    // (e) Write updated file first, then move [H:C3-4]
    this.writeBugFile(bugFilePath, frontmatter, updatedBody);

    const resolvedDir = join(this.projectRoot, '.planning', 'bugs', 'resolved');
    mkdirSync(resolvedDir, { recursive: true });
    const destPath = join(resolvedDir, basename(bugFilePath));
    renameSync(bugFilePath, destPath);

    // (f) Write VERIFICATION.md marker [H:C3-5]
    if (frontmatter.source_file) {
      try {
        const verificationPath = resolve(this.projectRoot, frontmatter.source_file);
        if (existsSync(verificationPath)) {
          let verificationContent = readFileSync(verificationPath, 'utf-8');
          if (!verificationContent.includes('<!-- Bug Hunter Markers -->')) {
            verificationContent += '\n\n<!-- Bug Hunter Markers -->\n';
          }
          verificationContent += `<!-- ${bugId}: RESOLVED ${isoNow.split('T')[0]} -->\n`;
          writeFileSync(verificationPath, verificationContent, 'utf-8');
        }
      } catch (err) {
        warnings.push(`Failed to write VERIFICATION.md marker: ${(err as Error).message}`);
      }
    }

    // (g) Feed Learning Loop [H:C4-5]
    const bug = this.stateManager.getBug(bugId);
    if (bug) {
      try {
        this.insertLessonFromBug({ ...bug, ...frontmatter, root_cause: bug.root_cause || frontmatter.root_cause });
      } catch (err) {
        console.warn(chalk.yellow(`Warning: Failed to insert lesson for ${bugId}: ${(err as Error).message}`));
      }
    }

    // (h) Update StateManager
    this.stateManager.updateBug(bugId, {
      status: 'resolved',
      resolved_at: now.getTime(),
      resolved_by_phase: options?.phase || null,
      resolved_by_commit: options?.commit || null,
    });

    // (i) Insert timeline event
    this.stateManager.insertBugTimelineEvent(bugId, 'Status -> resolved', 'bug-resolver');

    return { success: true, errors: [], warnings };
  }

  closeBugWontFix(
    bugId: string,
    reason: string,
  ): { success: boolean; errors: string[] } {
    const bugsOpenDir = join(this.projectRoot, '.planning', 'bugs', 'open');
    const bugFilePath = this.findBugFile(bugId, bugsOpenDir);
    if (!bugFilePath) {
      return { success: false, errors: ['Bug file not found in .planning/bugs/open/'] };
    }

    const parsed = this.parseBugFile(bugFilePath);
    if (!parsed) {
      return { success: false, errors: ['Failed to parse bug file'] };
    }

    const { frontmatter, body } = parsed;
    const now = new Date();
    const isoNow = now.toISOString();

    frontmatter.status = 'wont-fix';
    frontmatter.wont_fix_reason = reason;
    frontmatter.updated_at = isoNow;

    const updatedBody = body + `\n- ${isoNow} | Closed (won't fix): ${reason} | system\n`;

    this.writeBugFile(bugFilePath, frontmatter, updatedBody);

    const resolvedDir = join(this.projectRoot, '.planning', 'bugs', 'resolved');
    mkdirSync(resolvedDir, { recursive: true });
    renameSync(bugFilePath, join(resolvedDir, basename(bugFilePath)));

    this.stateManager.updateBug(bugId, { status: 'wont-fix' as any });
    this.stateManager.insertBugTimelineEvent(bugId, `Status -> wont-fix: ${reason}`, 'bug-resolver');

    return { success: true, errors: [] };
  }

  validateResolutionGates(
    content: string,
  ): { valid: boolean; errors: string[]; warnings: string[]; testFilePaths?: string[] } {
    const errors: string[] = [];
    const warnings: string[] = [];
    const testFilePaths: string[] = [];

    // Root Cause Analysis [H:C3-9]
    const rootCauseMatch = content.match(/## Root Cause Analysis\r?\n([\s\S]*?)(?=\r?\n## |$)/);
    if (!rootCauseMatch) {
      errors.push('Root Cause Analysis section is missing.');
    } else {
      const rootCauseContent = rootCauseMatch[1].trim();
      const hasRootCause = /\*\*Root Cause:\*\*\s*\S/.test(rootCauseContent);
      const isPlaceholder = rootCauseContent.includes('{2-3 sentence explanation');
      if (!hasRootCause || isPlaceholder) {
        errors.push('Root Cause Analysis section is empty. Fill in the root cause before resolving.');
      }
    }

    // Fix Process
    const fixProcessMatch = content.match(/## Fix Process\r?\n([\s\S]*?)(?=\r?\n## |$)/);
    if (!fixProcessMatch) {
      errors.push('Fix Process section is missing.');
    } else {
      const fixContent = fixProcessMatch[1].trim();
      const hasApproach = /### Approach Chosen\r?\n\s*\S/.test(fixContent);
      if (!hasApproach) {
        errors.push('Fix Process section is empty. Document the approach before resolving.');
      }
    }

    // Regression Guard
    const guardMatch = content.match(/## Regression Guard\r?\n([\s\S]*?)(?=\r?\n## |$)/);
    if (!guardMatch) {
      warnings.push('Regression guard section is empty. Consider adding a guard.');
    } else {
      const guardContent = guardMatch[1].trim();
      const hasGuard = /- \*\*Type:\*\*\s*\S/.test(guardContent);
      if (!hasGuard) {
        warnings.push('Regression guard section is empty. Consider adding a guard.');
      } else {
        // Check for test file references
        const refMatch = guardContent.match(/\*\*Reference:\*\*\s*(\S+\.test\.[tj]s)/g);
        if (refMatch) {
          for (const r of refMatch) {
            const path = r.replace(/\*\*Reference:\*\*\s*/, '').trim();
            testFilePaths.push(path);
          }
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      testFilePaths: testFilePaths.length > 0 ? testFilePaths : undefined,
    };
  }

  insertLessonFromBug(bug: Bug): void {
    const lessonCategory = BUG_CATEGORY_TO_LESSON_CATEGORY[bug.category as BugCategory] || 'technical';

    const severityMap: Record<string, 'critical' | 'important' | 'minor'> = {
      critical: 'critical',
      major: 'important',
      minor: 'minor',
      cosmetic: 'minor',
    };
    const lessonSeverity = severityMap[bug.severity] || 'minor';

    const lessonTitle = `Bug ${bug.id}: ${bug.title}`;
    const titleHash = createHash('sha256').update(lessonTitle).digest('hex').slice(0, 16);

    this.stateManager.insertLesson({
      phase_number: bug.source_phase || 0,
      phase_slug: 'bug-resolution',
      title: lessonTitle,
      title_hash: titleHash,
      category: lessonCategory,
      severity: lessonSeverity,
      context: `Resolved bug from ${bug.milestone} Phase ${bug.source_phase}: ${bug.source_criterion}`,
      lesson: bug.root_cause || 'No root cause documented',
      tags: ['bug-hunter', bug.category, bug.severity],
      created_at: Date.now(),
    });
  }

  parseBugFile(filePath: string): { frontmatter: Record<string, any>; body: string } | null {
    try {
      const content = readFileSync(filePath, 'utf-8');
      const parts = content.split(/^---\s*$/m);
      if (parts.length < 3) return null;

      const frontmatter = yaml.load(parts[1]) as Record<string, any>;
      const body = parts.slice(2).join('---');
      return { frontmatter, body };
    } catch {
      return null;
    }
  }

  writeBugFile(filePath: string, frontmatter: Record<string, any>, body: string): void {
    const content = '---\n' + yaml.dump(frontmatter, { lineWidth: -1 }) + '---\n' + body;
    writeFileSync(filePath, content, 'utf-8');
  }

  findBugFile(bugId: string, directory: string): string | null {
    if (!existsSync(directory)) return null;
    const files = readdirSync(directory);
    const match = files.find(f => f.startsWith(`${bugId}-`) && f.endsWith('.md'));
    return match ? join(directory, match) : null;
  }
}
