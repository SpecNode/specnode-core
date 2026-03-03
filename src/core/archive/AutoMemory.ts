/**
 * AutoMemory — Automatically extracts key decisions and lessons from
 * SUMMARY.md files during phase transitions into memory topic files.
 *
 * Phase 36 — INFRA-07: Auto-Memory Extraction
 */

import { existsSync, readFileSync, appendFileSync, writeFileSync } from 'fs';
import { join } from 'path';

export interface ExtractionResult {
  decisions_extracted: number;
  lessons_extracted: number;
  milestone_updated: boolean;
  errors: string[];
}

export type OnExtractedCallback = (result: ExtractionResult & { phaseNumber: number; slug: string }) => void;

/**
 * Extract "## Key Decisions" section from SUMMARY.md content.
 * Returns an array of decision strings.
 */
export function extractDecisions(summaryContent: string): string[] {
  const decisions: string[] = [];
  const sectionMatch = summaryContent.match(/## Key Decisions\n([\s\S]*?)(?=\n## |\n---|\n$)/);
  if (!sectionMatch) return decisions;

  const lines = sectionMatch[1].split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('-') && trimmed.length > 3) {
      decisions.push(trimmed);
    }
  }

  return decisions;
}

/**
 * Extract "## Deviations" or "## Lessons" sections from SUMMARY.md content.
 * Returns an array of lesson strings.
 */
export function extractLessons(summaryContent: string): string[] {
  const lessons: string[] = [];

  // Try "## Lessons" first, then "## Deviations"
  for (const heading of ['## Lessons', '## Deviations']) {
    const sectionMatch = summaryContent.match(
      new RegExp(`${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n([\\s\\S]*?)(?=\\n## |\\n---|\\n$)`)
    );
    if (!sectionMatch) continue;

    const lines = sectionMatch[1].split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('-') && trimmed.length > 3) {
        lessons.push(trimmed);
      }
    }
  }

  return lessons;
}

/**
 * Append decisions to architecture.md memory file.
 */
export function appendDecisions(
  memoryDir: string,
  phaseNumber: number,
  slug: string,
  decisions: string[],
): number {
  if (decisions.length === 0) return 0;

  const archPath = join(memoryDir, 'architecture.md');
  if (!existsSync(archPath)) return 0;

  const existing = readFileSync(archPath, 'utf-8');

  // Check for duplicates — if phase decisions already recorded, skip
  const marker = `Phase ${phaseNumber} Decisions`;
  if (existing.includes(marker)) return 0;

  const block = `\n\n## Phase ${phaseNumber} Decisions (${slug}) — auto-extracted\n${decisions.map(d => d.startsWith('-') ? d : `- ${d}`).join('\n')}\n`;

  appendFileSync(archPath, block, 'utf-8');
  return decisions.length;
}

/**
 * Append lessons to conventions.md memory file.
 */
export function appendLessons(
  memoryDir: string,
  phaseNumber: number,
  slug: string,
  lessons: string[],
): number {
  if (lessons.length === 0) return 0;

  const convPath = join(memoryDir, 'conventions.md');
  if (!existsSync(convPath)) return 0;

  const existing = readFileSync(convPath, 'utf-8');

  // Check for duplicates
  const marker = `Phase ${phaseNumber} Lessons`;
  if (existing.includes(marker)) return 0;

  const block = `\n\n## Phase ${phaseNumber} Lessons (${slug}) — auto-extracted\n${lessons.map(l => l.startsWith('-') ? l : `- ${l}`).join('\n')}\n`;

  appendFileSync(convPath, block, 'utf-8');
  return lessons.length;
}

/**
 * Update milestones.md with a phase table for a completed milestone.
 */
export function updateMilestoneSummary(
  memoryDir: string,
  milestone: string,
  phases: Array<{ phase: number; slug: string; shipped_date: string | null }>,
): boolean {
  const msPath = join(memoryDir, 'milestones.md');
  if (!existsSync(msPath)) return false;

  const existing = readFileSync(msPath, 'utf-8');

  // Check if milestone already has a table
  if (existing.includes(`## ${milestone}`)) return false;

  const tableRows = phases.map(p =>
    `| ${p.phase} | ${p.slug} | SHIPPED ${p.shipped_date ?? 'unknown'} |`
  ).join('\n');

  const block = `\n\n## ${milestone} — auto-indexed\n| Phase | Slug | Status |\n|-------|------|--------|\n${tableRows}\n`;

  appendFileSync(msPath, block, 'utf-8');
  return true;
}

/**
 * Run full auto-memory extraction for a phase transition.
 * This is the main entry point called from `sn phase transition`.
 */
export function extractPhaseMemory(
  memoryDir: string,
  phaseNumber: number,
  slug: string,
  summaryContent: string,
  onExtracted?: OnExtractedCallback,
): ExtractionResult {
  const errors: string[] = [];
  let decisions_extracted = 0;
  let lessons_extracted = 0;

  if (!existsSync(memoryDir)) {
    return { decisions_extracted: 0, lessons_extracted: 0, milestone_updated: false, errors: [`Memory directory not found: ${memoryDir}`] };
  }

  // Extract and append decisions
  try {
    const decisions = extractDecisions(summaryContent);
    decisions_extracted = appendDecisions(memoryDir, phaseNumber, slug, decisions);
  } catch (err) {
    errors.push(`Decision extraction failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Extract and append lessons
  try {
    const lessons = extractLessons(summaryContent);
    lessons_extracted = appendLessons(memoryDir, phaseNumber, slug, lessons);
  } catch (err) {
    errors.push(`Lesson extraction failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  const result: ExtractionResult = {
    decisions_extracted,
    lessons_extracted,
    milestone_updated: false, // Only set by updateMilestoneSummary
    errors,
  };

  // SyncBus hook point (INFRA-07 criterion #5)
  if (onExtracted && (decisions_extracted > 0 || lessons_extracted > 0)) {
    try {
      onExtracted({ ...result, phaseNumber, slug });
    } catch (_e: unknown) {
      // Hook failure is non-blocking — advisory only
    }
  }

  return result;
}
