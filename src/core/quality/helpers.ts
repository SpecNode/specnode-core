// src/core/quality/helpers.ts — Phase 34 Bug Hunter shared helper functions

import { existsSync, readdirSync, readFileSync } from 'fs';
import { join, dirname, resolve } from 'path';
import yaml from 'js-yaml';
import chalk from 'chalk';
import { BUG_ID_PREFIX, BUG_ID_PAD_WIDTH } from './types.js';

/**
 * Find phase directories for a milestone, checking both archive and active phases.
 */
export function findPhaseDirectories(
  projectRoot: string,
  milestone: string,
): Array<{ dir: string; phase: number; slug: string }> {
  const results: Array<{ dir: string; phase: number; slug: string }> = [];
  const seen = new Set<string>();

  const archiveDir = join(projectRoot, '.planning', 'archive', `milestone-${milestone}`);
  const phasesDir = join(projectRoot, '.planning', 'phases');

  for (const baseDir of [archiveDir, phasesDir]) {
    if (!existsSync(baseDir)) continue;

    const entries = readdirSync(baseDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const name = entry.name;
      const match = name.match(/^(\d+(?:\.\d+)?)-(.+)$/);
      if (!match) continue;

      const phase = parseFloat(match[1]);
      const slug = match[2];
      const key = `${phase}-${slug}`;
      if (seen.has(key)) continue;
      seen.add(key);

      results.push({ dir: join(baseDir, name), phase, slug });
    }
  }

  return results.sort((a, b) => a.phase - b.phase);
}

/**
 * Find VERIFICATION.md files within a phase directory.
 */
export function findVerificationFiles(phaseDir: string, phaseNumber: number): string[] {
  if (!existsSync(phaseDir)) return [];

  const files: string[] = [];
  const entries = readdirSync(phaseDir);
  const phaseStr = String(phaseNumber);

  // (a) Standard: {N}-VERIFICATION.md
  const standard = entries.find(f => f === `${phaseStr}-VERIFICATION.md`);
  if (standard) files.push(join(phaseDir, standard));

  // (b) Structural: {N}-STRUCTURAL-VERIFICATION.md
  const structural = entries.find(f => f === `${phaseStr}-STRUCTURAL-VERIFICATION.md`);
  if (structural) files.push(join(phaseDir, structural));

  // (c) Fallback: any *VERIFICATION*.md
  if (files.length === 0) {
    for (const f of entries) {
      if (f.includes('VERIFICATION') && f.endsWith('.md')) {
        files.push(join(phaseDir, f));
      }
    }
  }

  return files;
}

/**
 * Generate a URL-safe slug from a bug title.
 */
export function generateBugSlug(title: string): string {
  let slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '');

  slug = slug.slice(0, 50);

  if (!slug) return 'untitled';
  return slug;
}

/**
 * Format a numeric bug ID with the BH- prefix and zero-padding.
 */
export function formatBugId(num: number): string {
  return `${BUG_ID_PREFIX}${String(num).padStart(BUG_ID_PAD_WIDTH, '0')}`;
}

/**
 * Walk up from cwd to find the project root (contains .planning/STATE.md).
 */
export function findProjectRoot(): string | null {
  let dir = process.cwd();
  let depth = 0;
  const maxDepth = 10;

  while (depth < maxDepth) {
    if (existsSync(join(dir, '.planning', 'STATE.md'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break; // filesystem root
    dir = parent;
    depth++;
  }

  return null;
}

/**
 * Read the current milestone from STATE.md frontmatter.
 */
export function readMilestone(projectRoot: string): string {
  try {
    const statePath = join(projectRoot, '.planning', 'STATE.md');
    const content = readFileSync(statePath, 'utf-8');
    const parts = content.split('---');
    if (parts.length < 3) {
      console.warn(chalk.yellow('Warning: Could not determine milestone from STATE.md, using "unknown"'));
      return 'unknown';
    }
    const frontmatter = yaml.load(parts[1]) as Record<string, any>;
    if (frontmatter && typeof frontmatter.milestone === 'string') {
      return frontmatter.milestone;
    }
    console.warn(chalk.yellow('Warning: Could not determine milestone from STATE.md, using "unknown"'));
    return 'unknown';
  } catch {
    console.warn(chalk.yellow('Warning: Could not determine milestone from STATE.md, using "unknown"'));
    return 'unknown';
  }
}

/**
 * Find the SQLite database path.
 */
export function findDbPath(projectRoot: string): string | null {
  const dbPath = join(projectRoot, '.specnode', 'state.db');
  if (existsSync(dbPath)) return dbPath;
  return null;
}
