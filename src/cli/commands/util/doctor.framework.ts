/**
 * Framework documentation validation checks for `sn doctor --framework`.
 *
 * Validates:
 * 1. FRAMEWORK.md existence and section completeness
 * 2. Principle reference existence and template conformance
 * 3. FRAMEWORK-CHANGELOG.md existence
 * 4. Cross-reference spot-check between FRAMEWORK.md and principle references
 *
 * All checks use filesystem operations only — no database, network, or LLM calls.
 */

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

export interface FrameworkCheckResult {
  check: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  details: string;
}

export const PRINCIPLE_REFERENCES = [
  'spec-before-code.md',
  'verify-dont-trust.md',
  'compound-learning.md',
  'phase-locked-scope.md',
  'ai-as-participant.md',
] as const;

const EXPECTED_SECTIONS = [
  '## Introduction',
  '## Heritage',
  '## Principles',
  '## Lifecycle',
  '## Accountability',
  '## Component Architecture',
  '## Adoption Guide',
] as const;

const EXPECTED_REF_SECTIONS = [
  '<scope>',
  '<rules>',
  '<consumers>',
] as const;

export function checkFrameworkDocs(rootDir: string): FrameworkCheckResult[] {
  const results: FrameworkCheckResult[] = [];

  // --- Check 1: FRAMEWORK.md existence ---
  const frameworkPath = join(rootDir, 'FRAMEWORK.md');
  const frameworkExists = existsSync(frameworkPath);

  if (!frameworkExists) {
    results.push({
      check: 'FRAMEWORK.md',
      status: 'WARN',
      details: 'Not found — create with Phase 25 or sn phase execute 25',
    });
  } else {
    results.push({
      check: 'FRAMEWORK.md',
      status: 'PASS',
      details: 'Found',
    });
  }

  // --- Check 2: FRAMEWORK.md section completeness ---
  if (frameworkExists) {
    const content = readFileSync(frameworkPath, 'utf-8');
    const contentLower = content.toLowerCase();
    const missingSections: string[] = [];

    for (const section of EXPECTED_SECTIONS) {
      const sectionLower = section.toLowerCase();
      if (!contentLower.includes(sectionLower)) {
        missingSections.push(section.replace('## ', ''));
      }
    }

    if (missingSections.length === 0) {
      results.push({
        check: 'FRAMEWORK.md sections',
        status: 'PASS',
        details: `${EXPECTED_SECTIONS.length}/${EXPECTED_SECTIONS.length} required sections present`,
      });
    } else {
      results.push({
        check: 'FRAMEWORK.md sections',
        status: 'FAIL',
        details: `Missing: ${missingSections.join(', ')}`,
      });
    }
  }

  // --- Check 3: Principle references existence ---
  const missingRefs: string[] = [];
  const foundRefs: string[] = [];

  for (const ref of PRINCIPLE_REFERENCES) {
    const refPath = join(rootDir, 'specnode', 'references', ref);
    if (existsSync(refPath)) {
      foundRefs.push(ref);
    } else {
      missingRefs.push(ref);
    }
  }

  if (!frameworkExists) {
    // If FRAMEWORK.md doesn't exist, WARN instead of FAIL for references too
    results.push({
      check: 'Principle references',
      status: 'WARN',
      details: `${foundRefs.length}/${PRINCIPLE_REFERENCES.length} found (framework not set up yet)`,
    });
  } else if (missingRefs.length === 0) {
    results.push({
      check: 'Principle references',
      status: 'PASS',
      details: `${PRINCIPLE_REFERENCES.length}/${PRINCIPLE_REFERENCES.length} principle references found`,
    });
  } else {
    results.push({
      check: 'Principle references',
      status: 'FAIL',
      details: `Missing: ${missingRefs.join(', ')}`,
    });
  }

  // --- Check 4: Principle reference template conformance ---
  if (foundRefs.length > 0) {
    const nonConforming: string[] = [];

    for (const ref of foundRefs) {
      const refPath = join(rootDir, 'specnode', 'references', ref);
      const refContent = readFileSync(refPath, 'utf-8');

      // Check for required sections
      for (const section of EXPECTED_REF_SECTIONS) {
        if (!refContent.includes(section)) {
          nonConforming.push(`${ref} missing ${section}`);
        }
      }

      // Check for domain: framework in frontmatter (first 20 lines)
      const frontmatterLines = refContent.split('\n').slice(0, 20).join('\n');
      if (!frontmatterLines.includes('domain: framework')) {
        nonConforming.push(`${ref} missing domain: framework`);
      }
    }

    if (nonConforming.length === 0) {
      results.push({
        check: 'Reference conformance',
        status: 'PASS',
        details: 'All references conform to template',
      });
    } else {
      results.push({
        check: 'Reference conformance',
        status: 'FAIL',
        details: nonConforming.join('; '),
      });
    }
  }

  // --- Check 5: FRAMEWORK-CHANGELOG.md existence ---
  const changelogPath = join(rootDir, 'FRAMEWORK-CHANGELOG.md');
  const changelogExists = existsSync(changelogPath);

  if (changelogExists) {
    results.push({
      check: 'FRAMEWORK-CHANGELOG.md',
      status: 'PASS',
      details: 'Changelog found',
    });
  } else if (frameworkExists) {
    results.push({
      check: 'FRAMEWORK-CHANGELOG.md',
      status: 'FAIL',
      details: 'Not found — required when FRAMEWORK.md exists',
    });
  } else {
    results.push({
      check: 'FRAMEWORK-CHANGELOG.md',
      status: 'WARN',
      details: 'Not found — create with Phase 25',
    });
  }

  // --- Check 6: Cross-reference spot-check ---
  if (frameworkExists && foundRefs.length > 0) {
    const fwContent = readFileSync(frameworkPath, 'utf-8');
    const unreferenced: string[] = [];

    for (const ref of foundRefs) {
      if (!fwContent.includes(ref)) {
        unreferenced.push(ref);
      }
    }

    if (unreferenced.length === 0) {
      results.push({
        check: 'Cross-references',
        status: 'PASS',
        details: 'FRAMEWORK.md references all principle files',
      });
    } else {
      results.push({
        check: 'Cross-references',
        status: 'WARN',
        details: `FRAMEWORK.md does not reference: ${unreferenced.join(', ')}`,
      });
    }
  }

  return results;
}