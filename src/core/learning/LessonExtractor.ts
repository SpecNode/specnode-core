/**
 * LessonExtractor — Post-Phase Lesson Synthesis
 *
 * Reads phase artifacts (SUMMARY.md, VERIFICATION.md, BOM-AUDIT.md, git log),
 * calls LLM Tier 2 to synthesize structured lessons, writes LESSONS.md,
 * and upserts lessons into the phase_lessons SQLite table.
 *
 * Pipeline:
 *   1. Collect phase artifacts from disk (graceful on missing optional files).
 *   2. Call LLM Tier 2 with structured prompt requesting JSON array of lessons.
 *   3. Parse and validate the JSON response (fence-stripping, field validation).
 *   4. Write LESSONS.md to the phase directory.
 *   5. Upsert each lesson into phase_lessons via StateManager.insertLesson().
 *   6. Optionally record estimation calibration data.
 */

import { readFileSync, existsSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { createHash } from 'crypto';
import { execSync } from 'child_process';
import type { LLMRouter } from '../connectivity/LLMRouter.js';
import type { StateManager } from '../StateManager.js';

// Types
export interface ExtractedLesson {
  title: string;
  category: 'process' | 'technical' | 'estimation';
  severity: 'critical' | 'important' | 'minor';
  context: string;
  lesson: string;
  tags: string[];
}

export interface LessonGenerationResult {
  lessons: ExtractedLesson[];
  lessonsFilePath: string;
  phaseNumber: number;
  phaseSlug: string;
}

// LLM prompt constants
const LESSON_SYSTEM_PROMPT = `You are SpecNode's lesson extractor. Given phase artifacts from a completed software development phase, extract structured lessons learned.

For each lesson provide:
- title: one-line summary (max 100 chars)
- category: exactly one of "process", "technical", or "estimation"
- severity: exactly one of "critical", "important", or "minor"
- context: 1-2 sentences explaining what happened
- lesson: 1-2 sentences stating the actionable takeaway
- tags: 3-5 lowercase hyphenated keywords for search matching

OUTPUT FORMAT (JSON only, no explanation):
[
  {
    "title": "...",
    "category": "process|technical|estimation",
    "severity": "critical|important|minor",
    "context": "...",
    "lesson": "...",
    "tags": ["tag-1", "tag-2", "tag-3"]
  }
]

Rules:
- Extract 5-15 lessons per phase
- Focus on actionable takeaways, not observations
- Each lesson must be self-contained (understandable without reading the original artifact)
- Tags should be specific enough for matching (e.g., "sqlite-migration" not "database")
- Do NOT include raw artifact content — synthesize`;

const VALID_CATEGORIES = new Set(['process', 'technical', 'estimation']);
const VALID_SEVERITIES = new Set(['critical', 'important', 'minor']);

export class LessonExtractor {
  private readonly stateManager: StateManager;
  private readonly llmRouter: LLMRouter;

  constructor(stateManager: StateManager, llmRouter: LLMRouter) {
    this.stateManager = stateManager;
    this.llmRouter = llmRouter;
  }

  async generateLessons(phaseNumber: number, phaseDir: string, phaseSlug: string): Promise<LessonGenerationResult> {
    // Step 1: Collect artifacts
    const artifacts = this._collectArtifacts(phaseDir, phaseNumber);

    // Step 2: Validate SUMMARY.md exists
    if (!artifacts.summary) {
      throw new Error(`No SUMMARY.md found for Phase ${phaseNumber}. Cannot generate lessons without a completed phase summary.`);
    }

    // Step 3: Build prompt
    const prompt = this._buildPrompt(artifacts);

    // Step 4: Call LLM Tier 2
    const response = await this.llmRouter.execute(2, prompt, {
      systemPrompt: LESSON_SYSTEM_PROMPT,
      maxOutputTokens: 1024,
      estimatedInputTokens: Math.ceil(prompt.length / 4),
    });

    // Step 5: Parse response
    const lessons = this._parseLessonResponse(response.text);

    // Step 6: Handle empty lessons
    if (lessons.length === 0) {
      console.warn(`LLM returned no parseable lessons for Phase ${phaseNumber}. LESSONS.md will be empty.`);
    }

    // Step 7: Write LESSONS.md (always, idempotent)
    const lessonsFilePath = join(phaseDir, `${phaseNumber}-LESSONS.md`);
    const markdown = this._formatLessonsMarkdown(lessons, phaseNumber, phaseSlug);
    writeFileSync(lessonsFilePath, markdown, 'utf-8');

    // Step 8: Upsert lessons to database
    try {
      for (const lesson of lessons) {
        this.stateManager.insertLesson({
          phase_number: phaseNumber,
          phase_slug: phaseSlug,
          title: lesson.title,
          title_hash: createHash('sha256').update(lesson.title).digest('hex').slice(0, 16),
          category: lesson.category,
          severity: lesson.severity,
          context: lesson.context,
          lesson: lesson.lesson,
          tags: lesson.tags,
          created_at: Date.now(),
        });
      }
    } catch (err) {
      console.warn(`Warning: Failed to upsert some lessons to database: ${err instanceof Error ? err.message : String(err)}`);
    }

    return { lessons, lessonsFilePath, phaseNumber, phaseSlug };
  }

  _collectArtifacts(phaseDir: string, phaseNumber: number): { summary?: string; verification?: string; bomAudit?: string; gitLog?: string } {
    const artifacts: { summary?: string; verification?: string; bomAudit?: string; gitLog?: string } = {};

    // SUMMARY.md — required, may have multiple matching files
    if (existsSync(phaseDir)) {
      const files = readdirSync(phaseDir).filter(f => f.match(new RegExp(`^${phaseNumber}-.*SUMMARY\\.md$`)));
      if (files.length > 0) {
        artifacts.summary = files.map(f => readFileSync(join(phaseDir, f), 'utf-8')).join('\n\n---\n\n');
      }
    }
    // Fallback: check single SUMMARY.md
    if (!artifacts.summary) {
      const singlePath = join(phaseDir, `${phaseNumber}-SUMMARY.md`);
      if (existsSync(singlePath)) {
        artifacts.summary = readFileSync(singlePath, 'utf-8');
      }
    }

    // VERIFICATION.md — optional
    const verificationPath = join(phaseDir, `${phaseNumber}-VERIFICATION.md`);
    const uatPath = join(phaseDir, `${phaseNumber}-UAT.md`);
    if (existsSync(verificationPath)) {
      artifacts.verification = readFileSync(verificationPath, 'utf-8');
    } else if (existsSync(uatPath)) {
      artifacts.verification = readFileSync(uatPath, 'utf-8');
    }

    // BOM-AUDIT.md — optional
    const bomAuditPath = join(phaseDir, `${phaseNumber}-BOM-AUDIT.md`);
    if (existsSync(bomAuditPath)) {
      artifacts.bomAudit = readFileSync(bomAuditPath, 'utf-8');
    }

    // Git log — optional
    try {
      artifacts.gitLog = execSync('git log --oneline -20', { encoding: 'utf-8' });
    } catch {
      // non-fatal — git log is optional
    }

    return artifacts;
  }

  _buildPrompt(artifacts: { summary?: string; verification?: string; bomAudit?: string; gitLog?: string }): string {
    const sections: string[] = [];

    if (artifacts.summary) {
      sections.push(`## Phase Summary\n\n${artifacts.summary}`);
    }
    if (artifacts.verification) {
      sections.push(`## Verification Report\n\n${artifacts.verification}`);
    }
    if (artifacts.bomAudit) {
      sections.push(`## BOM Audit\n\n${artifacts.bomAudit}`);
    }
    if (artifacts.gitLog) {
      sections.push(`## Recent Git History\n\n${artifacts.gitLog}`);
    }

    return `Analyze the following completed phase artifacts and extract structured lessons:\n\n${sections.join('\n\n---\n\n')}`;
  }

  _parseLessonResponse(raw: string): ExtractedLesson[] {
    // Strip markdown fences (matching ADREngine pattern)
    let cleaned = raw;
    const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      cleaned = fenceMatch[1];
    }

    // Find first JSON array
    const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
    if (!arrayMatch) {
      return [];
    }

    let parsed: any[];
    try {
      parsed = JSON.parse(arrayMatch[0]);
    } catch {
      return [];
    }

    if (!Array.isArray(parsed)) {
      return [];
    }

    // Validate and filter
    return parsed.filter((item): item is ExtractedLesson => {
      if (!item || typeof item !== 'object') return false;
      if (typeof item.title !== 'string' || item.title.length === 0 || item.title.length > 100) return false;
      if (!VALID_CATEGORIES.has(item.category)) return false;
      if (!VALID_SEVERITIES.has(item.severity)) return false;
      if (typeof item.context !== 'string' || item.context.length === 0) return false;
      if (typeof item.lesson !== 'string' || item.lesson.length === 0) return false;
      if (!Array.isArray(item.tags) || !item.tags.every((t: any) => typeof t === 'string')) return false;
      return true;
    });
  }

  _formatLessonsMarkdown(lessons: ExtractedLesson[], phaseNumber: number, phaseSlug: string): string {
    const date = new Date().toISOString().split('T')[0];
    const lines: string[] = [
      `# Lessons Learned: Phase ${phaseNumber} — ${phaseSlug}`,
      `> Generated: ${date}`,
      `> Total: ${lessons.length} lessons`,
      '',
    ];

    const categories = ['process', 'technical', 'estimation'] as const;
    for (const cat of categories) {
      const catLessons = lessons.filter(l => l.category === cat);
      if (catLessons.length === 0) continue;

      lines.push(`### ${cat.charAt(0).toUpperCase() + cat.slice(1)}`);
      lines.push('');
      for (const l of catLessons) {
        const severityBadge = l.severity === 'critical' ? '**CRITICAL**' : l.severity === 'important' ? '*important*' : 'minor';
        lines.push(`- **${l.title}** [${severityBadge}]`);
        lines.push(`  - Context: ${l.context}`);
        lines.push(`  - Lesson: ${l.lesson}`);
        lines.push(`  - Tags: ${l.tags.map(t => '`' + t + '`').join(', ')}`);
        lines.push('');
      }
    }

    return lines.join('\n');
  }

  async recordCalibration(
    phaseNumber: number,
    phaseSlug: string,
    predicted: { plans: number; files: number; budget: number; duration: number },
    actual: { plans: number; files: number; budget: number; duration: number }
  ): Promise<void> {
    const dimensions = ['plans', 'files', 'budget', 'duration'] as const;
    for (const dim of dimensions) {
      const accuracy = predicted[dim] === 0 ? 0 : actual[dim] / predicted[dim];
      this.stateManager.insertCalibration({
        phase_number: phaseNumber,
        phase_slug: phaseSlug,
        dimension: dim,
        predicted: predicted[dim],
        actual: actual[dim],
        accuracy,
        created_at: Date.now(),
      });
    }
  }
}
