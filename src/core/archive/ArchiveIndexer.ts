/**
 * ArchiveIndexer — Parses archived phase SUMMARY.md and VERIFICATION.md files
 * and indexes metadata into the phase_archive SQLite table.
 *
 * Phase 36 — INFRA-05: Archive Indexer
 */

import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import type { StateManager } from '../StateManager.js';

export interface ArchiveEntry {
  phase_number: number;
  slug: string;
  milestone: string;
  shipped_date: string | null;
  test_count: number;
  files_changed: number;
  verification_status: string;
  bom_compliance: number;
  summary_json: string | null;
}

/**
 * Parse a SUMMARY.md file to extract phase metadata.
 */
export function parseSummary(content: string): {
  shipped_date: string | null;
  test_count: number;
  files_changed: number;
  bom_compliance: number;
} {
  // Date from frontmatter: > Executed: or > Date:
  let shipped_date: string | null = null;
  const dateMatch = content.match(/>\s*(?:Executed|Date):\s*(.+)/);
  if (dateMatch) {
    shipped_date = dateMatch[1].trim();
  }

  // Test count: look for "X tests" patterns in test suite sections
  let test_count = 0;
  const testPatterns = [
    /(\d+)\s+tests?\)/g,           // "53 tests)" in parentheses
    /\*\*(\d+)\s+tests?\*\*/g,      // "**166 tests**" bold
    /Tests?:\s*(\d+)/gi,            // "Tests: 44" or "Test: 1"
  ];
  // Try the total test line first: "### Test Suites (X files, Y tests)"
  const totalTestMatch = content.match(/Test\s+Suites?\s*\(\d+\s+files?,\s*(\d+)\s+tests?\)/i);
  if (totalTestMatch) {
    test_count = parseInt(totalTestMatch[1], 10);
  } else {
    // Sum individual test counts from parenthetical mentions
    const testCounts = new Set<number>();
    for (const pattern of testPatterns) {
      let match;
      while ((match = pattern.exec(content)) !== null) {
        testCounts.add(parseInt(match[1], 10));
      }
    }
    // Take the largest single count as the test count (most reliable)
    if (testCounts.size > 0) {
      test_count = Math.max(...testCounts);
    }
  }

  // Files changed: look for "Total" row or "Created (N files)" + "Modified (N files)"
  let files_changed = 0;
  const totalFilesMatch = content.match(/\*\*Total\*\*\s*\|\s*\*\*(\d+)\s*files?\*\*/i);
  if (totalFilesMatch) {
    files_changed = parseInt(totalFilesMatch[1], 10);
  } else {
    const createdMatch = content.match(/Created\s*\((\d+)\s*files?\)/i);
    const modifiedMatch = content.match(/Modified\s*\((\d+)\s*files?\)/i);
    if (createdMatch) files_changed += parseInt(createdMatch[1], 10);
    if (modifiedMatch) files_changed += parseInt(modifiedMatch[1], 10);
  }

  // BOM compliance: look for "BOM_COMPLIANCE: N%" or "BOM Compliance: N%" (may be inside bold)
  let bom_compliance = 0;
  const bomMatch = content.match(/BOM[_ ]COMPLIANCE\*{0,2}[:\s]*\*{0,2}\s*(\d+)%?/i);
  if (bomMatch) {
    bom_compliance = parseInt(bomMatch[1], 10);
  }

  return { shipped_date, test_count, files_changed, bom_compliance };
}

/**
 * Parse a VERIFICATION.md file to extract verification status.
 */
export function parseVerification(content: string): {
  verification_status: string;
  bom_compliance: number;
} {
  // Overall Verdict
  let verification_status = 'unknown';
  const verdictMatch = content.match(/\*\*Overall Verdict:\*\*\s*(\S+)/);
  if (verdictMatch) {
    verification_status = verdictMatch[1].trim();
  }

  // BOM Compliance (may override summary's value)
  let bom_compliance = 0;
  const bomMatch = content.match(/\*\*BOM Compliance:\*\*\s*(\d+)%?/);
  if (bomMatch) {
    bom_compliance = parseInt(bomMatch[1], 10);
  }

  return { verification_status, bom_compliance };
}

/**
 * Index all phases in a milestone archive directory.
 */
export function indexMilestoneArchive(
  sm: StateManager,
  archiveDir: string,
  milestone: string,
): { indexed: number; errors: string[] } {
  const errors: string[] = [];
  let indexed = 0;

  if (!existsSync(archiveDir)) {
    return { indexed: 0, errors: [`Archive directory not found: ${archiveDir}`] };
  }

  const phaseDirs = readdirSync(archiveDir, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^\d+(\.\d+)?-/.test(d.name));

  for (const dir of phaseDirs) {
    try {
      const phaseMatch = dir.name.match(/^(\d+(?:\.\d+)?)-(.+)$/);
      if (!phaseMatch) continue;

      const phaseNumber = parseFloat(phaseMatch[1]);
      const slug = phaseMatch[2];
      const phaseDir = join(archiveDir, dir.name);

      // Find SUMMARY.md (may be prefixed with phase number)
      let summaryContent = '';
      const summaryNames = [
        `${Math.floor(phaseNumber)}-SUMMARY.md`,
        'SUMMARY.md',
      ];
      for (const name of summaryNames) {
        const path = join(phaseDir, name);
        if (existsSync(path)) {
          summaryContent = readFileSync(path, 'utf-8');
          break;
        }
      }

      // Find VERIFICATION.md
      let verificationContent = '';
      const verifyNames = [
        `${Math.floor(phaseNumber)}-VERIFICATION.md`,
        'VERIFICATION.md',
      ];
      for (const name of verifyNames) {
        const path = join(phaseDir, name);
        if (existsSync(path)) {
          verificationContent = readFileSync(path, 'utf-8');
          break;
        }
      }

      const summaryData = parseSummary(summaryContent);
      const verificationData = verificationContent
        ? parseVerification(verificationContent)
        : { verification_status: 'unknown', bom_compliance: 0 };

      const entry: ArchiveEntry = {
        phase_number: phaseNumber,
        slug,
        milestone,
        shipped_date: summaryData.shipped_date,
        test_count: summaryData.test_count,
        files_changed: summaryData.files_changed,
        verification_status: verificationData.verification_status,
        bom_compliance: verificationData.bom_compliance || summaryData.bom_compliance,
        summary_json: summaryContent ? JSON.stringify({
          test_count: summaryData.test_count,
          files_changed: summaryData.files_changed,
        }) : null,
      };

      sm.upsertPhaseArchive(entry);
      indexed++;
    } catch (err) {
      errors.push(`${dir.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { indexed, errors };
}

/**
 * Index all milestones in the archive directory.
 */
export function indexAllArchives(
  sm: StateManager,
  projectRoot: string,
): { total_indexed: number; milestones_processed: number; errors: string[] } {
  const archiveRoot = join(projectRoot, '.planning', 'archive');
  if (!existsSync(archiveRoot)) {
    return { total_indexed: 0, milestones_processed: 0, errors: ['No archive directory found'] };
  }

  const milestoneDirs = readdirSync(archiveRoot, { withFileTypes: true })
    .filter(d => d.isDirectory() && d.name.startsWith('milestone-'));

  let total_indexed = 0;
  let milestones_processed = 0;
  const allErrors: string[] = [];

  for (const msDir of milestoneDirs) {
    const milestone = msDir.name.replace('milestone-', '');
    const result = indexMilestoneArchive(sm, join(archiveRoot, msDir.name), milestone);
    total_indexed += result.indexed;
    milestones_processed++;
    allErrors.push(...result.errors);
  }

  return { total_indexed, milestones_processed, errors: allErrors };
}
