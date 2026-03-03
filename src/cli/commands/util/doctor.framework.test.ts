import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { checkFrameworkDocs, PRINCIPLE_REFERENCES } from './doctor.framework.js';

/**
 * Creates a valid FRAMEWORK.md with all 7 expected section headings.
 */
function createFrameworkMd(dir: string, options?: { omitSections?: string[]; omitRefLinks?: string[] }): void {
  const sections = [
    '## Introduction',
    '## Heritage',
    '## Principles',
    '## Lifecycle',
    '## Accountability',
    '## Component Architecture',
    '## Adoption Guide',
  ];

  const activeSections = options?.omitSections
    ? sections.filter(s => !options.omitSections!.some(o => s.includes(o)))
    : sections;

  const refLinks = options?.omitRefLinks
    ? PRINCIPLE_REFERENCES.filter(r => !options.omitRefLinks!.includes(r))
    : [...PRINCIPLE_REFERENCES];

  const content = [
    '# The SpecNode Framework',
    '> Version: 1.0.0',
    '',
    ...activeSections.map(s => `${s}\n\nContent for ${s}.\n`),
    '## Reference Links',
    ...refLinks.map(r => `See \`specnode/references/${r}\` for detailed rules.`),
  ].join('\n');

  writeFileSync(join(dir, 'FRAMEWORK.md'), content, 'utf-8');
}

/**
 * Creates a minimal FRAMEWORK-CHANGELOG.md.
 */
function createChangelog(dir: string): void {
  writeFileSync(
    join(dir, 'FRAMEWORK-CHANGELOG.md'),
    '# Framework Changelog\n\n## [1.0.0] - 2026-02-28\n\n### Added\n- Initial release\n',
    'utf-8',
  );
}

/**
 * Creates a valid principle reference file with required sections.
 */
function createPrincipleRef(dir: string, filename: string, options?: { omitSection?: string }): void {
  const refsDir = join(dir, 'specnode', 'references');
  mkdirSync(refsDir, { recursive: true });

  const parts = [
    '---',
    `name: ${filename.replace('.md', '')}`,
    'version: 1.0.0',
    'description: "Test principle reference"',
    'domain: framework',
    'authority: "Test authority"',
    'token-estimate: 800',
    'last-validated-with: "Claude Opus 4.6"',
    '---',
    '',
  ];

  if (options?.omitSection !== '<scope>') {
    parts.push('## <scope>', '  COVERS: ["Test"]', '  DOES_NOT_COVER: ["Nothing"]', '  CONSULT_WHEN: "Testing"', '</scope>', '');
  }

  if (options?.omitSection !== '<rules>') {
    parts.push('## <rules>', '  ### TEST-1: Test rule', '  **Rationale:** Test rationale.', '</rules>', '');
  }

  if (options?.omitSection !== '<consumers>') {
    parts.push('## <consumers>', '  LOADED_BY: []', '</consumers>', '');
  }

  writeFileSync(join(refsDir, filename), parts.join('\n'), 'utf-8');
}

/**
 * Creates all 5 principle reference files.
 */
function createAllRefs(dir: string): void {
  for (const ref of PRINCIPLE_REFERENCES) {
    createPrincipleRef(dir, ref);
  }
}

describe('when no framework docs exist', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'sn-fw-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns WARN for FRAMEWORK.md (not FAIL)', () => {
    const results = checkFrameworkDocs(tmpDir);
    const fwResult = results.find(r => r.check === 'FRAMEWORK.md');
    expect(fwResult).toBeDefined();
    expect(fwResult!.status).toBe('WARN');
  });

  it('returns WARN for FRAMEWORK-CHANGELOG.md (not FAIL)', () => {
    const results = checkFrameworkDocs(tmpDir);
    const clResult = results.find(r => r.check === 'FRAMEWORK-CHANGELOG.md');
    expect(clResult).toBeDefined();
    expect(clResult!.status).toBe('WARN');
  });
});

describe('when FRAMEWORK.md exists but is incomplete', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'sn-fw-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns FAIL when sections are missing', () => {
    createFrameworkMd(tmpDir, {
      omitSections: ['Lifecycle', 'Accountability', 'Component Architecture', 'Adoption Guide', 'Heritage'],
    });
    const results = checkFrameworkDocs(tmpDir);
    const sectionResult = results.find(r => r.check === 'FRAMEWORK.md sections');
    expect(sectionResult).toBeDefined();
    expect(sectionResult!.status).toBe('FAIL');
    expect(sectionResult!.details).toContain('Missing:');
  });
});

describe('when FRAMEWORK.md is complete', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'sn-fw-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns PASS for FRAMEWORK.md sections', () => {
    createFrameworkMd(tmpDir);
    const results = checkFrameworkDocs(tmpDir);
    const sectionResult = results.find(r => r.check === 'FRAMEWORK.md sections');
    expect(sectionResult).toBeDefined();
    expect(sectionResult!.status).toBe('PASS');
    expect(sectionResult!.details).toContain('7/7');
  });

  it('returns FAIL for missing principle references', () => {
    createFrameworkMd(tmpDir);
    const results = checkFrameworkDocs(tmpDir);
    const refResult = results.find(r => r.check === 'Principle references');
    expect(refResult).toBeDefined();
    expect(refResult!.status).toBe('FAIL');
  });
});

describe('when all principle references exist', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'sn-fw-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns PASS for principle references', () => {
    createFrameworkMd(tmpDir);
    createAllRefs(tmpDir);
    const results = checkFrameworkDocs(tmpDir);
    const refResult = results.find(r => r.check === 'Principle references');
    expect(refResult).toBeDefined();
    expect(refResult!.status).toBe('PASS');
    expect(refResult!.details).toContain('5/5');
  });

  it('returns PASS for reference conformance', () => {
    createFrameworkMd(tmpDir);
    createAllRefs(tmpDir);
    const results = checkFrameworkDocs(tmpDir);
    const confResult = results.find(r => r.check === 'Reference conformance');
    expect(confResult).toBeDefined();
    expect(confResult!.status).toBe('PASS');
  });

  it('returns FAIL for non-conforming reference', () => {
    createFrameworkMd(tmpDir);
    // Create 4 valid references
    for (const ref of PRINCIPLE_REFERENCES.slice(0, 4)) {
      createPrincipleRef(tmpDir, ref);
    }
    // Create 1 non-conforming reference (missing <rules>)
    createPrincipleRef(tmpDir, PRINCIPLE_REFERENCES[4], { omitSection: '<rules>' });
    const results = checkFrameworkDocs(tmpDir);
    const confResult = results.find(r => r.check === 'Reference conformance');
    expect(confResult).toBeDefined();
    expect(confResult!.status).toBe('FAIL');
  });
});

describe('when FRAMEWORK-CHANGELOG.md', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'sn-fw-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns PASS when changelog exists', () => {
    createFrameworkMd(tmpDir);
    createChangelog(tmpDir);
    const results = checkFrameworkDocs(tmpDir);
    const clResult = results.find(r => r.check === 'FRAMEWORK-CHANGELOG.md');
    expect(clResult).toBeDefined();
    expect(clResult!.status).toBe('PASS');
  });

  it('returns FAIL when FRAMEWORK.md exists but changelog is missing', () => {
    createFrameworkMd(tmpDir);
    const results = checkFrameworkDocs(tmpDir);
    const clResult = results.find(r => r.check === 'FRAMEWORK-CHANGELOG.md');
    expect(clResult).toBeDefined();
    expect(clResult!.status).toBe('FAIL');
  });
});

describe('cross-references', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'sn-fw-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns PASS when FRAMEWORK.md references all principle files', () => {
    createFrameworkMd(tmpDir);
    createAllRefs(tmpDir);
    const results = checkFrameworkDocs(tmpDir);
    const xrefResult = results.find(r => r.check === 'Cross-references');
    expect(xrefResult).toBeDefined();
    expect(xrefResult!.status).toBe('PASS');
  });

  it('returns WARN when FRAMEWORK.md is missing a reference', () => {
    createFrameworkMd(tmpDir, { omitRefLinks: ['ai-as-participant.md'] });
    createAllRefs(tmpDir);
    const results = checkFrameworkDocs(tmpDir);
    const xrefResult = results.find(r => r.check === 'Cross-references');
    expect(xrefResult).toBeDefined();
    expect(xrefResult!.status).toBe('WARN');
    expect(xrefResult!.details).toContain('ai-as-participant.md');
  });
});

describe('PRINCIPLE_REFERENCES constant', () => {
  it('exports exactly 5 principle reference filenames', () => {
    expect(PRINCIPLE_REFERENCES).toHaveLength(5);
    expect(PRINCIPLE_REFERENCES).toContain('spec-before-code.md');
    expect(PRINCIPLE_REFERENCES).toContain('verify-dont-trust.md');
    expect(PRINCIPLE_REFERENCES).toContain('compound-learning.md');
    expect(PRINCIPLE_REFERENCES).toContain('phase-locked-scope.md');
    expect(PRINCIPLE_REFERENCES).toContain('ai-as-participant.md');
  });
});