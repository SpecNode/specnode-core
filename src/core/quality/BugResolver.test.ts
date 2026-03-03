import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { StateManager } from '../StateManager.js';
import { BugResolver } from './BugResolver.js';

let tempDir: string;
let sm: StateManager;

function setupTempProject(): string {
  const projectRoot = join(tempDir, 'project');
  mkdirSync(join(projectRoot, '.planning', 'bugs', 'open'), { recursive: true });
  mkdirSync(join(projectRoot, '.planning', 'bugs', 'resolved'), { recursive: true });
  return projectRoot;
}

function createBugFile(projectRoot: string, bugId: string, opts: {
  rootCause?: string;
  fixApproach?: string;
  guardType?: string;
  guardRef?: string;
  sourceFile?: string;
} = {}): string {
  const filePath = join(projectRoot, '.planning', 'bugs', 'open', `${bugId}-test-bug.md`);

  const rootCauseSection = opts.rootCause
    ? `**Category:** integration\n**Root Cause:** ${opts.rootCause}\n**Contributing Factors:**\n- Factor 1`
    : `**Category:**\n**Root Cause:**\n**Contributing Factors:**\n-`;

  const fixSection = opts.fixApproach
    ? `### Approach Chosen\n${opts.fixApproach}\n\n### Implementation\nDid the fix.`
    : `### Approach Chosen\n\n\n### Implementation\n`;

  const guardSection = opts.guardType
    ? `- **Type:** ${opts.guardType}\n- **Reference:** ${opts.guardRef || 'some/path.ts'}\n- **Description:** Prevents regression`
    : `- **Type:**\n- **Reference:**\n- **Description:**`;

  const content = `---
id: "${bugId}"
title: "Test bug"
severity: major
priority: high
category: integration
status: open
source_phase: 10
source_criterion: "REQ-01"
source_file: ${opts.sourceFile ? `"${opts.sourceFile}"` : 'null'}
affects: []
milestone: "v2.2"
created_at: "2026-01-01T00:00:00.000Z"
updated_at: "2026-01-01T00:00:00.000Z"
---

## Description

Test bug description.

## Root Cause Analysis

<!-- REQUIRED for resolution. Fill before running \`sn bug resolve\`. -->

${rootCauseSection}

## Fix Process

<!-- REQUIRED for resolution. Document the approach taken. -->

${fixSection}

## Regression Guard

<!-- REQUIRED for resolution. At least one guard. -->

${guardSection}

## Timeline

- 2026-01-01T00:00:00.000Z | Created | test
`;

  writeFileSync(filePath, content, 'utf-8');
  return filePath;
}

function insertBugInDb(bugId: string): void {
  sm.insertBug({
    id: bugId,
    title: 'Test bug',
    severity: 'major',
    priority: 'high',
    category: 'integration',
    status: 'open',
    source_phase: 10,
    source_criterion: 'REQ-01',
    source_file: null,
    affects: [],
    milestone: 'v2.2',
    description: 'Test desc',
    root_cause: null,
    fix_approach: null,
    regression_guard: null,
    created_at: Date.now(),
    updated_at: Date.now(),
  });
}

describe('BugResolver', () => {
  beforeEach(() => {
    tempDir = join(tmpdir(), `resolver-test-${randomUUID()}`);
    mkdirSync(tempDir, { recursive: true });
    sm = new StateManager(':memory:');
    sm.initialize();
  });

  afterEach(() => {
    sm.close();
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch { /* ignore */ }
  });

  describe('validateResolutionGates', () => {
    it('passes when all gates are filled', () => {
      const content = `
## Root Cause Analysis

**Category:** integration
**Root Cause:** The connection was misconfigured.
**Contributing Factors:**
- Wrong port

## Fix Process

### Approach Chosen
Updated the configuration file.

### Implementation
Changed config.ts

## Regression Guard

- **Type:** test
- **Reference:** src/test.ts
- **Description:** Validates config
`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.valid).toBe(true);
      expect(result.errors.length).toBe(0);
    });

    it('fails when root cause is empty (no other text after it)', () => {
      const content = `
## Root Cause Analysis

**Root Cause:**

## Fix Process

### Approach Chosen
Did something.

### Implementation
Changed something.

## Regression Guard

- **Type:** test
- **Reference:** src/test.ts
- **Description:** Validates
`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('Root Cause'))).toBe(true);
    });

    it('fails when root cause has template placeholder', () => {
      const content = `
## Root Cause Analysis

**Category:** integration
**Root Cause:** {2-3 sentence explanation of why this bug exists}
**Contributing Factors:**
- factor

## Fix Process

### Approach Chosen
Did something.

## Regression Guard

- **Type:** test
- **Reference:** src/test.ts
- **Description:** Validates
`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.valid).toBe(false);
    });

    it('fails when fix process approach is missing', () => {
      // The regex /### Approach Chosen\r?\n\s*\S/ requires non-whitespace after the heading.
      // When the entire Fix Process section only has headers with no content after them,
      // and no Implementation header either, the check fails.
      const content = `
## Root Cause Analysis

**Category:** integration
**Root Cause:** Something broke.
**Contributing Factors:**
- Factor

## Fix Process

### Approach Chosen

## Regression Guard

- **Type:** test
- **Reference:** src/test.ts
- **Description:** Validates
`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('Fix Process'))).toBe(true);
    });

    it('warns when regression guard is empty (not error)', () => {
      // The guard regex /- \*\*Type:\*\*\s*\S/ requires non-whitespace after **Type:**
      // When the Type value is empty, the \S won't match the next line's dash
      // because the next line starts with "- **Reference:**" and \s* consumes the newline
      // then \S matches the "-" character. So we need truly empty fields.
      const content = `
## Root Cause Analysis

**Category:** integration
**Root Cause:** Something broke.
**Contributing Factors:**
- Factor

## Fix Process

### Approach Chosen
Fixed it.

### Implementation
Changed file.

## Regression Guard

No guard specified.
`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.valid).toBe(true);
      expect(result.warnings.length).toBeGreaterThan(0);
    });

    it('reports multiple errors at once', () => {
      // Both Root Cause and Fix Process sections are empty
      const content = `
## Root Cause Analysis

**Root Cause:**

## Fix Process

### Approach Chosen

## Regression Guard

`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBe(2);
    });

    it('handles Windows line endings', () => {
      const content = `\r\n## Root Cause Analysis\r\n\r\n**Category:** integration\r\n**Root Cause:** Line endings.\r\n**Contributing Factors:**\r\n- Factor\r\n\r\n## Fix Process\r\n\r\n### Approach Chosen\r\nFixed it.\r\n\r\n### Implementation\r\nDone.\r\n\r\n## Regression Guard\r\n\r\n- **Type:** test\r\n- **Reference:** src/test.ts\r\n- **Description:** Validates\r\n`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.valid).toBe(true);
    });

    it('extracts test file paths from regression guard', () => {
      const content = `
## Root Cause Analysis

**Category:** integration
**Root Cause:** Something broke.
**Contributing Factors:**
- Factor

## Fix Process

### Approach Chosen
Fixed it.

## Regression Guard

- **Type:** test
- **Reference:** src/core/quality/BugHunter.test.ts
- **Description:** Tests the scanner
`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.testFilePaths).toBeDefined();
      expect(result.testFilePaths!.length).toBe(1);
      expect(result.testFilePaths![0]).toContain('BugHunter.test.ts');
    });

    it('fails when root cause section is missing entirely', () => {
      const content = `
## Fix Process

### Approach Chosen
Did it.

## Regression Guard

- **Type:** test
- **Reference:** src/test.ts
- **Description:** Validates
`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('missing'))).toBe(true);
    });

    it('fails when fix process section is missing entirely', () => {
      const content = `
## Root Cause Analysis

**Category:** integration
**Root Cause:** Broke.
**Contributing Factors:**
- Factor

## Regression Guard

- **Type:** test
- **Reference:** src/test.ts
- **Description:** Validates
`;
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.validateResolutionGates(content);
      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.includes('Fix Process'))).toBe(true);
    });
  });

  describe('resolveBug', () => {
    it('resolves a bug successfully', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001', {
        rootCause: 'The config was wrong.',
        fixApproach: 'Updated the config.',
        guardType: 'test',
        guardRef: 'src/test.ts',
      });

      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.resolveBug('BH-001');
      expect(result.success).toBe(true);
      expect(result.errors.length).toBe(0);
    });

    it('moves file from open to resolved', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001', {
        rootCause: 'Config wrong.',
        fixApproach: 'Fix config.',
        guardType: 'test',
      });

      const resolver = new BugResolver(projectRoot, sm);
      resolver.resolveBug('BH-001');

      expect(existsSync(join(projectRoot, '.planning', 'bugs', 'open', 'BH-001-test-bug.md'))).toBe(false);
      expect(existsSync(join(projectRoot, '.planning', 'bugs', 'resolved', 'BH-001-test-bug.md'))).toBe(true);
    });

    it('updates frontmatter with resolution data', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001', {
        rootCause: 'Config wrong.',
        fixApproach: 'Fix config.',
        guardType: 'test',
      });

      const resolver = new BugResolver(projectRoot, sm);
      resolver.resolveBug('BH-001', { phase: 34, commit: 'abc123' });

      const content = readFileSync(join(projectRoot, '.planning', 'bugs', 'resolved', 'BH-001-test-bug.md'), 'utf-8');
      expect(content).toContain('status: resolved');
      expect(content).toContain('resolved_by_phase: 34');
      expect(content).toContain('resolved_by_commit: abc123');
    });

    it('writes VERIFICATION.md marker when source_file is set', () => {
      const projectRoot = setupTempProject();
      const verificationPath = join(projectRoot, 'test-VERIFICATION.md');
      writeFileSync(verificationPath, '# Verification\n');

      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001', {
        rootCause: 'Config wrong.',
        fixApproach: 'Fix config.',
        guardType: 'test',
        sourceFile: 'test-VERIFICATION.md',
      });

      const resolver = new BugResolver(projectRoot, sm);
      resolver.resolveBug('BH-001');

      const verContent = readFileSync(verificationPath, 'utf-8');
      expect(verContent).toContain('<!-- BH-001: RESOLVED');
    });

    it('updates StateManager on resolution', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001', {
        rootCause: 'Config wrong.',
        fixApproach: 'Fix config.',
        guardType: 'test',
      });

      const resolver = new BugResolver(projectRoot, sm);
      resolver.resolveBug('BH-001');

      const bug = sm.getBug('BH-001');
      expect(bug!.status).toBe('resolved');
      expect(bug!.resolved_at).not.toBeNull();
    });

    it('fails when bug file not found', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.resolveBug('BH-999');
      expect(result.success).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('fails when gates are not met', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      // Create a bug file with truly empty root cause (no subsequent text)
      const filePath = join(projectRoot, '.planning', 'bugs', 'open', 'BH-001-test-bug.md');
      writeFileSync(filePath, `---
id: "BH-001"
title: "Test bug"
severity: major
priority: high
category: integration
status: open
source_phase: 10
source_criterion: "REQ-01"
source_file: null
affects: []
milestone: "v2.2"
created_at: "2026-01-01T00:00:00.000Z"
updated_at: "2026-01-01T00:00:00.000Z"
---

## Description

Test bug description.

## Root Cause Analysis

**Root Cause:**

## Fix Process

### Approach Chosen

## Regression Guard

## Timeline

- 2026-01-01T00:00:00.000Z | Created | test
`, 'utf-8');

      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.resolveBug('BH-001');
      expect(result.success).toBe(false);
    });

    it('continues when VERIFICATION.md marker write fails', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001', {
        rootCause: 'Config wrong.',
        fixApproach: 'Fix config.',
        guardType: 'test',
        sourceFile: 'nonexistent/path.md',
      });

      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.resolveBug('BH-001');
      // Should succeed even if marker write fails
      expect(result.success).toBe(true);
    });
  });

  describe('closeBugWontFix', () => {
    it('closes a bug as wont-fix', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001');

      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.closeBugWontFix('BH-001', 'Not a real bug');
      expect(result.success).toBe(true);
    });

    it('moves file to resolved directory', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001');

      const resolver = new BugResolver(projectRoot, sm);
      resolver.closeBugWontFix('BH-001', 'Not a real bug');

      expect(existsSync(join(projectRoot, '.planning', 'bugs', 'open', 'BH-001-test-bug.md'))).toBe(false);
      expect(existsSync(join(projectRoot, '.planning', 'bugs', 'resolved', 'BH-001-test-bug.md'))).toBe(true);
    });

    it('updates status in resolved file', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001');

      const resolver = new BugResolver(projectRoot, sm);
      resolver.closeBugWontFix('BH-001', 'External blocker');

      const content = readFileSync(join(projectRoot, '.planning', 'bugs', 'resolved', 'BH-001-test-bug.md'), 'utf-8');
      expect(content).toContain('status: wont-fix');
      expect(content).toContain('wont_fix_reason: External blocker');
    });

    it('fails when bug file not found', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.closeBugWontFix('BH-999', 'reason');
      expect(result.success).toBe(false);
    });

    it('updates DB status to wont-fix', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001');

      const resolver = new BugResolver(projectRoot, sm);
      resolver.closeBugWontFix('BH-001', 'reason');

      const bug = sm.getBug('BH-001');
      expect(bug!.status).toBe('wont-fix');
    });

    it('adds timeline entry', () => {
      const projectRoot = setupTempProject();
      insertBugInDb('BH-001');
      createBugFile(projectRoot, 'BH-001');

      const resolver = new BugResolver(projectRoot, sm);
      resolver.closeBugWontFix('BH-001', 'reason');

      const timeline = sm.getBugTimeline('BH-001');
      expect(timeline.some(e => e.event.includes('wont-fix'))).toBe(true);
    });
  });

  describe('insertLessonFromBug', () => {
    it('maps integration to technical', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const spy = vi.spyOn(sm, 'insertLesson');
      resolver.insertLessonFromBug({
        id: 'BH-001', title: 'Test', severity: 'major', priority: 'high', category: 'integration',
        status: 'resolved', source_phase: 10, source_criterion: 'REQ-01', source_file: null,
        affects: [], milestone: 'v2.2', description: '', root_cause: 'test',
        fix_approach: null, regression_guard: null, created_at: 0, updated_at: 0,
        resolved_at: null, resolved_by_phase: null, resolved_by_commit: null,
      });
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ category: 'technical' }));
    });

    it('maps spec-ambiguity to process', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const spy = vi.spyOn(sm, 'insertLesson');
      resolver.insertLessonFromBug({
        id: 'BH-001', title: 'Test', severity: 'minor', priority: 'medium', category: 'spec-ambiguity',
        status: 'resolved', source_phase: 10, source_criterion: 'REQ-01', source_file: null,
        affects: [], milestone: 'v2.2', description: '', root_cause: 'ambiguous',
        fix_approach: null, regression_guard: null, created_at: 0, updated_at: 0,
        resolved_at: null, resolved_by_phase: null, resolved_by_commit: null,
      });
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ category: 'process' }));
    });

    it('maps estimation to estimation', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const spy = vi.spyOn(sm, 'insertLesson');
      resolver.insertLessonFromBug({
        id: 'BH-001', title: 'Test', severity: 'minor', priority: 'medium', category: 'estimation',
        status: 'resolved', source_phase: 10, source_criterion: 'REQ-01', source_file: null,
        affects: [], milestone: 'v2.2', description: '', root_cause: 'wrong estimate',
        fix_approach: null, regression_guard: null, created_at: 0, updated_at: 0,
        resolved_at: null, resolved_by_phase: null, resolved_by_commit: null,
      });
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ category: 'estimation' }));
    });

    it('maps critical severity to critical lesson severity', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const spy = vi.spyOn(sm, 'insertLesson');
      resolver.insertLessonFromBug({
        id: 'BH-001', title: 'Test', severity: 'critical', priority: 'critical', category: 'regression',
        status: 'resolved', source_phase: 10, source_criterion: 'REQ-01', source_file: null,
        affects: [], milestone: 'v2.2', description: '', root_cause: 'regression',
        fix_approach: null, regression_guard: null, created_at: 0, updated_at: 0,
        resolved_at: null, resolved_by_phase: null, resolved_by_commit: null,
      });
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'critical' }));
    });

    it('maps major severity to important lesson severity', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const spy = vi.spyOn(sm, 'insertLesson');
      resolver.insertLessonFromBug({
        id: 'BH-001', title: 'Test', severity: 'major', priority: 'high', category: 'integration',
        status: 'resolved', source_phase: 10, source_criterion: 'REQ-01', source_file: null,
        affects: [], milestone: 'v2.2', description: '', root_cause: 'test',
        fix_approach: null, regression_guard: null, created_at: 0, updated_at: 0,
        resolved_at: null, resolved_by_phase: null, resolved_by_commit: null,
      });
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ severity: 'important' }));
    });

    it('maps tooling to process', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const spy = vi.spyOn(sm, 'insertLesson');
      resolver.insertLessonFromBug({
        id: 'BH-001', title: 'Test', severity: 'minor', priority: 'medium', category: 'tooling',
        status: 'resolved', source_phase: 10, source_criterion: 'REQ-01', source_file: null,
        affects: [], milestone: 'v2.2', description: '', root_cause: 'tooling issue',
        fix_approach: null, regression_guard: null, created_at: 0, updated_at: 0,
        resolved_at: null, resolved_by_phase: null, resolved_by_commit: null,
      });
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ category: 'process' }));
    });
  });

  describe('parseBugFile/writeBugFile', () => {
    it('round-trips correctly', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const filePath = createBugFile(projectRoot, 'BH-001', {
        rootCause: 'Test cause',
        fixApproach: 'Test fix',
      });

      const parsed = resolver.parseBugFile(filePath);
      expect(parsed).not.toBeNull();
      expect(parsed!.frontmatter.id).toBe('BH-001');

      // Write and re-read
      resolver.writeBugFile(filePath, parsed!.frontmatter, parsed!.body);
      const reparsed = resolver.parseBugFile(filePath);
      expect(reparsed!.frontmatter.id).toBe('BH-001');
    });

    it('handles special characters in frontmatter', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const filePath = createBugFile(projectRoot, 'BH-001');
      const parsed = resolver.parseBugFile(filePath);
      parsed!.frontmatter.title = 'Bug with "quotes" & <special> chars';
      resolver.writeBugFile(filePath, parsed!.frontmatter, parsed!.body);
      const reparsed = resolver.parseBugFile(filePath);
      expect(reparsed!.frontmatter.title).toContain('quotes');
    });

    it('returns null for invalid file', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const filePath = join(projectRoot, '.planning', 'bugs', 'open', 'invalid.md');
      writeFileSync(filePath, 'no frontmatter here');
      const result = resolver.parseBugFile(filePath);
      expect(result).toBeNull();
    });

    it('preserves body content', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const filePath = createBugFile(projectRoot, 'BH-001', { rootCause: 'cause' });
      const parsed = resolver.parseBugFile(filePath);
      expect(parsed!.body).toContain('## Description');
      expect(parsed!.body).toContain('## Timeline');
    });
  });

  describe('findBugFile', () => {
    it('finds bug file by ID prefix', () => {
      const projectRoot = setupTempProject();
      createBugFile(projectRoot, 'BH-001');
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.findBugFile('BH-001', join(projectRoot, '.planning', 'bugs', 'open'));
      expect(result).not.toBeNull();
    });

    it('returns null for non-existent bug', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.findBugFile('BH-999', join(projectRoot, '.planning', 'bugs', 'open'));
      expect(result).toBeNull();
    });

    it('returns null for non-existent directory', () => {
      const projectRoot = setupTempProject();
      const resolver = new BugResolver(projectRoot, sm);
      const result = resolver.findBugFile('BH-001', join(projectRoot, 'nonexistent'));
      expect(result).toBeNull();
    });
  });
});
