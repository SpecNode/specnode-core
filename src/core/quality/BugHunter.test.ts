import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdirSync, writeFileSync, rmSync, existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { randomUUID } from 'crypto';
import { StateManager } from '../StateManager.js';
import { BugHunter } from './BugHunter.js';
import { generateBugSlug, formatBugId, findPhaseDirectories, findVerificationFiles } from './helpers.js';

// Fixtures
const STANDARD_VERIFICATION = `# Phase 10 Verification

## Requirements Coverage

### REQ-01: Data Validation
1. Validates input schema — **PASS**
2. Rejects malformed data — **FAIL**
3. Handles edge cases — **WARN**

**Verdict:** PASS

### REQ-02: Integration Layer
1. Connects to external API — **PASS**
2. Retries on failure — **FAIL**

**Verdict:** FAIL

### REQ-03: Test Coverage
1. Unit tests exist — **PASS**
2. Coverage above 80% — **WARN**

**Verdict:** WARN

## BOM Compliance
| Item | Status |
|------|--------|
| StateManager | MATCH |
| BugHunter | MISMATCH |
| Router | MISSING |

## Deferred Items
- OAuth2 PKCE implementation deferred to v3.0
- Performance optimization for large datasets
`;

const STRUCTURAL_VERIFICATION = `# Phase 11 Structural Verification

## Structural Verification

### 3-Level Artifact Check

Level 1: Command specs
- All specs present — PASS
- Frontmatter valid — PASS

Level 2: Workflow files
- MISSING: process-audit.md workflow
- WARN: incomplete cross-references

Level 3: Agent configs
- FAIL: agent sn-tester not found
`;

const VERIFICATION_WITH_USER_DECISIONS_BULLETS = `# Phase 14 Verification

## Requirements Coverage

### REQ-01: Auth Flow
1. Login works — **PASS**

**Verdict:** PASS

## User Decisions
- **WARN-01 / Token Expiry**: Token refresh not implemented — accepted, deferred to Phase 16
- **WARN-02 / Error Display**: Error toast missing on timeout — Fixed during verification
- **WARN-03 / Rate Limiting**: Rate limit header not forwarded — accepted as cosmetic issue
- **WARN-04 / False Alarm**: Duplicate log entry — FALSE POSITIVE, log is intentional

## Deferred Items
- None
`;

const VERIFICATION_WITH_USER_DECISIONS_TABLE = `# Phase 15 Verification

## Requirements Coverage

### REQ-01: Dashboard
1. Renders correctly — **PASS**

**Verdict:** PASS

## User Decisions
| ID | Status | Decision |
|----|--------|----------|
| WARN-05 | Accepted | Missing tooltip on hover — accepted, tracked separately |
| WARN-06 | Fixed | Button alignment off — Fixed during verification |
| WARN-07 | Deferred | Pagination not implemented — deferred to Phase 18 |

## Deferred Items
- None
`;

const VERIFICATION_WITH_GAPS = `# Phase 16 Verification

## Requirements Coverage

### REQ-01: Export Feature
1. Exports CSV — **PASS**

**Verdict:** PASS

## Gaps
| REQ-ID | Gap | Severity |
|--------|-----|----------|
| REQ-42 | No PDF export support | warning |
| REQ-43 | Missing bulk export | critical |
| REQ-44 | Export filename not configurable | cosmetic |

## Deferred Items
- None
`;

const VERIFICATION_WITH_NO_GAPS = `# Phase 17 Verification

## Requirements Coverage

### REQ-01: Import Feature
1. Imports JSON — **PASS**

**Verdict:** PASS

## Gaps
No gaps identified.

## Deferred Items
- None
`;

const CLEAN_VERIFICATION = `# Phase 12 Verification

## Requirements Coverage

### REQ-01: Feature A
1. Works correctly — **PASS**
2. Tests pass — **PASS**

**Verdict:** PASS

### REQ-02: Feature B
1. Works correctly — **PASS**

**Verdict:** PASS
`;

const VERIFICATION_WITH_CODE_BLOCKS = `# Phase 13 Verification

## Requirements Coverage

### REQ-01: Parser
1. Parses correctly — **PASS**

**Verdict:** PASS

\`\`\`typescript
// This code block should NOT trigger findings
if (verdict === 'FAIL') {
  throw new Error('WARN: something failed');
}
// MISMATCH in code should be ignored
\`\`\`

### REQ-02: Validator
1. Validates — **FAIL**

**Verdict:** FAIL
`;

let tempDir: string;
let sm: StateManager;

function setupTempProject(milestone: string = 'v2.2'): string {
  const projectRoot = join(tempDir, 'project');
  mkdirSync(join(projectRoot, '.planning', 'phases'), { recursive: true });
  mkdirSync(join(projectRoot, '.planning', 'bugs', 'open'), { recursive: true });
  mkdirSync(join(projectRoot, '.planning', 'bugs', 'resolved'), { recursive: true });

  // STATE.md
  writeFileSync(
    join(projectRoot, '.planning', 'STATE.md'),
    `---\nmilestone: "${milestone}"\n---\n# State\n`,
  );

  return projectRoot;
}

function addPhase(projectRoot: string, phaseNum: number, slug: string, content: string, location: string = 'phases'): string {
  const dir = join(projectRoot, '.planning', location, `${phaseNum}-${slug}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${phaseNum}-VERIFICATION.md`), content);
  return dir;
}

describe('BugHunter', () => {
  beforeEach(() => {
    tempDir = join(tmpdir(), `bughunter-test-${randomUUID()}`);
    mkdirSync(tempDir, { recursive: true });
    sm = new StateManager(':memory:');
    sm.initialize();
  });

  afterEach(() => {
    sm.close();
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch { /* ignore cleanup errors */ }
  });

  describe('parseVerificationFile', () => {
    it('extracts FAIL verdicts', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(STANDARD_VERIFICATION, 10, '/test/10-VERIFICATION.md');
      const fails = findings.filter(f => f.type === 'verdict' && f.severity === 'major');
      expect(fails.length).toBeGreaterThan(0);
    });

    it('extracts WARN verdicts', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(STANDARD_VERIFICATION, 10, '/test/10-VERIFICATION.md');
      const warns = findings.filter(f => f.type === 'verdict' && f.severity === 'minor');
      expect(warns.length).toBeGreaterThan(0);
    });

    it('extracts FAIL criteria', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(STANDARD_VERIFICATION, 10, '/test/10-VERIFICATION.md');
      const criteria = findings.filter(f => f.type === 'criteria');
      expect(criteria.length).toBeGreaterThan(0);
    });

    it('extracts WARN criteria', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(STANDARD_VERIFICATION, 10, '/test/10-VERIFICATION.md');
      const warnCriteria = findings.filter(f => f.type === 'criteria' && f.severity === 'minor');
      expect(warnCriteria.length).toBeGreaterThan(0);
    });

    it('extracts BOM MISMATCH entries', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(STANDARD_VERIFICATION, 10, '/test/10-VERIFICATION.md');
      const bom = findings.filter(f => f.type === 'bom');
      expect(bom.length).toBeGreaterThanOrEqual(1);
    });

    it('extracts BOM MISSING entries', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(STANDARD_VERIFICATION, 10, '/test/10-VERIFICATION.md');
      const missing = findings.filter(f => f.type === 'bom' && f.title.includes('MISSING'));
      expect(missing.length).toBeGreaterThanOrEqual(1);
    });

    it('extracts deferred items', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(STANDARD_VERIFICATION, 10, '/test/10-VERIFICATION.md');
      const deferred = findings.filter(f => f.type === 'deferred');
      expect(deferred.length).toBe(2);
    });

    it('handles structural verification format', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(STRUCTURAL_VERIFICATION, 11, '/test/11-VERIFICATION.md');
      expect(findings.length).toBeGreaterThan(0);
    });

    it('strips code blocks to prevent false positives', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(VERIFICATION_WITH_CODE_BLOCKS, 13, '/test/13-VERIFICATION.md');
      // Should only find the actual FAIL, not the ones in code blocks
      const realFindings = findings.filter(f => f.source_criterion !== 'Phase 13 finding');
      expect(realFindings.length).toBeGreaterThan(0);
    });

    it('returns empty array for clean verification', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(CLEAN_VERIFICATION, 12, '/test/12-VERIFICATION.md');
      expect(findings.length).toBe(0);
    });

    it('returns empty array for empty content', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile('', 10, '/test/10-VERIFICATION.md');
      expect(findings.length).toBe(0);
    });

    it('classifies regression category correctly', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const content = `## Regression Check\n**Verdict:** FAIL\nRegression detected in output.`;
      const findings = hunter.parseVerificationFile(content, 10, '/test.md');
      const regressionFindings = findings.filter(f => f.category === 'regression');
      expect(regressionFindings.length).toBeGreaterThan(0);
    });

    it('classifies test-gap category correctly', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const content = `## Test Coverage\n**Verdict:** WARN\nTest coverage is below threshold.`;
      const findings = hunter.parseVerificationFile(content, 10, '/test.md');
      const testGap = findings.filter(f => f.category === 'test-gap');
      expect(testGap.length).toBeGreaterThan(0);
    });

    it('classifies performance category correctly', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const content = `## Performance\n**Verdict:** WARN\nSlow response times detected.`;
      const findings = hunter.parseVerificationFile(content, 10, '/test.md');
      const perf = findings.filter(f => f.category === 'performance');
      expect(perf.length).toBeGreaterThan(0);
    });

    it('classifies tooling category correctly', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const content = `## Build Config\n**Verdict:** FAIL\nBuild configuration error.`;
      const findings = hunter.parseVerificationFile(content, 10, '/test.md');
      const tooling = findings.filter(f => f.category === 'tooling');
      expect(tooling.length).toBeGreaterThan(0);
    });

    it('maps FAIL to major severity', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const content = `## Check\n**Verdict:** FAIL`;
      const findings = hunter.parseVerificationFile(content, 10, '/test.md');
      const verdicts = findings.filter(f => f.type === 'verdict');
      expect(verdicts.every(f => f.severity === 'major')).toBe(true);
    });

    it('maps WARN to minor severity', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const content = `## Check\n**Verdict:** WARN`;
      const findings = hunter.parseVerificationFile(content, 10, '/test.md');
      const verdicts = findings.filter(f => f.type === 'verdict');
      expect(verdicts.every(f => f.severity === 'minor')).toBe(true);
    });

    it('sets source_phase correctly', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const content = `## Check\n**Verdict:** FAIL`;
      const findings = hunter.parseVerificationFile(content, 42, '/test.md');
      expect(findings.every(f => f.source_phase === 42)).toBe(true);
    });

    it('extracts user decisions from bullet format', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(VERIFICATION_WITH_USER_DECISIONS_BULLETS, 14, '/test/14-VERIFICATION.md');
      const userDecisions = findings.filter(f => f.type === 'user-decision');
      // WARN-01 (deferred) and WARN-03 (accepted) — WARN-02 (fixed) and WARN-04 (false positive) skipped
      expect(userDecisions.length).toBe(2);
    });

    it('skips fixed-during-verification and false positive user decisions', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(VERIFICATION_WITH_USER_DECISIONS_BULLETS, 14, '/test/14-VERIFICATION.md');
      const userDecisions = findings.filter(f => f.type === 'user-decision');
      const titles = userDecisions.map(f => f.source_criterion);
      expect(titles).not.toContain(expect.stringContaining('WARN-02'));
      expect(titles).not.toContain(expect.stringContaining('WARN-04'));
    });

    it('maps deferred user decisions to minor severity', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(VERIFICATION_WITH_USER_DECISIONS_BULLETS, 14, '/test/14-VERIFICATION.md');
      const deferred = findings.filter(f => f.type === 'user-decision' && f.source_criterion.includes('WARN-01'));
      expect(deferred.length).toBe(1);
      expect(deferred[0].severity).toBe('minor');
    });

    it('maps accepted user decisions to cosmetic severity', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(VERIFICATION_WITH_USER_DECISIONS_BULLETS, 14, '/test/14-VERIFICATION.md');
      const accepted = findings.filter(f => f.type === 'user-decision' && f.source_criterion.includes('WARN-03'));
      expect(accepted.length).toBe(1);
      expect(accepted[0].severity).toBe('cosmetic');
    });

    it('extracts user decisions from table format', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(VERIFICATION_WITH_USER_DECISIONS_TABLE, 15, '/test/15-VERIFICATION.md');
      const userDecisions = findings.filter(f => f.type === 'user-decision');
      // WARN-05 (accepted) and WARN-07 (deferred) — WARN-06 (fixed) skipped
      expect(userDecisions.length).toBe(2);
    });

    it('extracts gaps with correct severity mapping', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(VERIFICATION_WITH_GAPS, 16, '/test/16-VERIFICATION.md');
      const gaps = findings.filter(f => f.type === 'gap');
      expect(gaps.length).toBe(3);
      const byReq = Object.fromEntries(gaps.map(g => [g.source_criterion, g.severity]));
      expect(byReq['Gaps: REQ-42']).toBe('minor');     // warning → minor
      expect(byReq['Gaps: REQ-43']).toBe('critical');   // critical → critical
      expect(byReq['Gaps: REQ-44']).toBe('cosmetic');   // cosmetic → cosmetic
    });

    it('includes REQ-ID in gap source_criterion', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(VERIFICATION_WITH_GAPS, 16, '/test/16-VERIFICATION.md');
      const gaps = findings.filter(f => f.type === 'gap');
      expect(gaps.every(g => g.source_criterion.startsWith('Gaps: REQ-'))).toBe(true);
    });

    it('skips "No gaps identified" section', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(VERIFICATION_WITH_NO_GAPS, 17, '/test/17-VERIFICATION.md');
      const gaps = findings.filter(f => f.type === 'gap');
      expect(gaps.length).toBe(0);
    });

    it('sets source_file correctly', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const content = `## Check\n**Verdict:** FAIL`;
      const findings = hunter.parseVerificationFile(content, 10, '/my/path.md');
      expect(findings.every(f => f.source_file === '/my/path.md')).toBe(true);
    });

    it('generates titles under 80 characters', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = hunter.parseVerificationFile(STANDARD_VERIFICATION, 10, '/test.md');
      expect(findings.every(f => f.title.length <= 80)).toBe(true);
    });
  });

  describe('reconcileFindings', () => {
    it('identifies new findings', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'REQ-01', severity: 'major' as const, category: 'integration' as const, title: 'Test', description: 'Test desc', source_file: '/test.md' },
      ];
      const result = hunter.reconcileFindings(findings, 'v2.2');
      expect(result.newFindings.length).toBe(1);
      expect(result.existing).toBe(0);
    });

    it('identifies existing findings via DB', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      // Insert existing bug
      sm.insertBug({
        id: 'BH-001', title: 'Existing', severity: 'major', priority: 'high', category: 'integration',
        status: 'open', source_phase: 10, source_criterion: 'REQ-01', source_file: null, affects: [],
        milestone: 'v2.2', description: '', root_cause: null, fix_approach: null, regression_guard: null,
        created_at: Date.now(), updated_at: Date.now(),
      });

      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'REQ-01', severity: 'major' as const, category: 'integration' as const, title: 'Test', description: '', source_file: '/test.md' },
      ];
      const result = hunter.reconcileFindings(findings, 'v2.2');
      expect(result.existing).toBe(1);
      expect(result.newFindings.length).toBe(0);
    });

    it('identifies resolved findings via resolved directory', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);

      // Create a resolved bug file
      writeFileSync(
        join(projectRoot, '.planning', 'bugs', 'resolved', 'BH-001-test.md'),
        '---\nid: BH-001\nsource_phase: 10\nsource_criterion: "REQ-01"\n---\n# Resolved',
      );

      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'REQ-01', severity: 'major' as const, category: 'integration' as const, title: 'Test', description: '', source_file: '/test.md' },
      ];
      const result = hunter.reconcileFindings(findings, 'v2.2');
      expect(result.resolved).toBe(1);
    });

    it('handles empty findings array', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const result = hunter.reconcileFindings([], 'v2.2');
      expect(result.newFindings.length).toBe(0);
      expect(result.existing).toBe(0);
      expect(result.resolved).toBe(0);
    });

    it('deduplicates findings with same phase and criterion', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      sm.insertBug({
        id: 'BH-001', title: 'Dup', severity: 'major', priority: 'high', category: 'integration',
        status: 'open', source_phase: 5, source_criterion: 'DUP-01', source_file: null, affects: [],
        milestone: 'v2.2', description: '', root_cause: null, fix_approach: null, regression_guard: null,
        created_at: Date.now(), updated_at: Date.now(),
      });

      const findings = [
        { type: 'verdict' as const, source_phase: 5, source_criterion: 'DUP-01', severity: 'major' as const, category: 'integration' as const, title: 'A', description: '', source_file: '/a.md' },
        { type: 'verdict' as const, source_phase: 5, source_criterion: 'DUP-01', severity: 'major' as const, category: 'integration' as const, title: 'B', description: '', source_file: '/b.md' },
      ];
      const result = hunter.reconcileFindings(findings, 'v2.2');
      expect(result.existing).toBe(2);
      expect(result.newFindings.length).toBe(0);
    });

    it('handles mixed new, existing, and resolved', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      sm.insertBug({
        id: 'BH-001', title: 'Existing', severity: 'major', priority: 'high', category: 'integration',
        status: 'open', source_phase: 10, source_criterion: 'OLD-01', source_file: null, affects: [],
        milestone: 'v2.2', description: '', root_cause: null, fix_approach: null, regression_guard: null,
        created_at: Date.now(), updated_at: Date.now(),
      });

      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'OLD-01', severity: 'major' as const, category: 'integration' as const, title: 'Existing', description: '', source_file: '/test.md' },
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'NEW-01', severity: 'minor' as const, category: 'test-gap' as const, title: 'New', description: '', source_file: '/test.md' },
      ];
      const result = hunter.reconcileFindings(findings, 'v2.2');
      expect(result.existing).toBe(1);
      expect(result.newFindings.length).toBe(1);
    });
  });

  describe('createBugFiles', () => {
    it('creates bug files in open directory', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'REQ-01', severity: 'major' as const, category: 'integration' as const, title: 'Test Bug', description: 'A bug', source_file: '/test.md' },
      ];
      const created = hunter.createBugFiles(findings, 'v2.2');
      expect(created.length).toBe(1);
      expect(existsSync(created[0])).toBe(true);
    });

    it('creates YAML frontmatter in bug files', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'REQ-01', severity: 'major' as const, category: 'integration' as const, title: 'YAML Bug', description: 'A bug', source_file: '/test.md' },
      ];
      const created = hunter.createBugFiles(findings, 'v2.2');
      const content = readFileSync(created[0], 'utf-8');
      expect(content).toContain('id: BH-001');
      expect(content).toContain('severity: major');
      expect(content).toContain('category: integration');
    });

    it('includes required sections in bug files', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'REQ-01', severity: 'major' as const, category: 'integration' as const, title: 'Section Bug', description: 'Desc', source_file: '/test.md' },
      ];
      const created = hunter.createBugFiles(findings, 'v2.2');
      const content = readFileSync(created[0], 'utf-8');
      expect(content).toContain('## Description');
      expect(content).toContain('## Root Cause Analysis');
      expect(content).toContain('## Fix Process');
      expect(content).toContain('## Regression Guard');
      expect(content).toContain('## Timeline');
    });

    it('assigns sequential IDs', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'A', severity: 'major' as const, category: 'integration' as const, title: 'First', description: '', source_file: '/test.md' },
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'B', severity: 'minor' as const, category: 'test-gap' as const, title: 'Second', description: '', source_file: '/test.md' },
      ];
      const created = hunter.createBugFiles(findings, 'v2.2');
      const content1 = readFileSync(created[0], 'utf-8');
      const content2 = readFileSync(created[1], 'utf-8');
      expect(content1).toContain('id: BH-001');
      expect(content2).toContain('id: BH-002');
    });

    it('inserts bugs into StateManager', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'REQ-01', severity: 'major' as const, category: 'integration' as const, title: 'DB Bug', description: '', source_file: '/test.md' },
      ];
      hunter.createBugFiles(findings, 'v2.2');
      const bug = sm.getBug('BH-001');
      expect(bug).not.toBeNull();
      expect(bug!.title).toBe('DB Bug');
    });

    it('creates bugs directory if it does not exist', () => {
      const projectRoot = setupTempProject();
      rmSync(join(projectRoot, '.planning', 'bugs'), { recursive: true, force: true });
      const hunter = new BugHunter(projectRoot, sm);
      const findings = [
        { type: 'verdict' as const, source_phase: 10, source_criterion: 'REQ-01', severity: 'major' as const, category: 'integration' as const, title: 'Auto Dir', description: '', source_file: '/test.md' },
      ];
      const created = hunter.createBugFiles(findings, 'v2.2');
      expect(created.length).toBe(1);
      expect(existsSync(created[0])).toBe(true);
    });

    it('handles empty findings array', () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const created = hunter.createBugFiles([], 'v2.2');
      expect(created.length).toBe(0);
    });
  });

  describe('scanPhase', () => {
    it('scans a phase directory and returns results', async () => {
      const projectRoot = setupTempProject();
      const phaseDir = addPhase(projectRoot, 10, 'test-feature', STANDARD_VERIFICATION);
      const hunter = new BugHunter(projectRoot, sm);
      const result = await hunter.scanPhase(phaseDir, 10, 'test-feature', 'v2.2');
      expect(result.phase).toBe(10);
      expect(result.slug).toBe('test-feature');
      expect(result.new_bugs).toBeGreaterThan(0);
    });

    it('returns zero counts for clean verification', async () => {
      const projectRoot = setupTempProject();
      const phaseDir = addPhase(projectRoot, 12, 'clean', CLEAN_VERIFICATION);
      const hunter = new BugHunter(projectRoot, sm);
      const result = await hunter.scanPhase(phaseDir, 12, 'clean', 'v2.2');
      expect(result.new_bugs).toBe(0);
    });

    it('does not create files in report-only mode', async () => {
      const projectRoot = setupTempProject();
      const phaseDir = addPhase(projectRoot, 10, 'report', STANDARD_VERIFICATION);
      const hunter = new BugHunter(projectRoot, sm);
      const result = await hunter.scanPhase(phaseDir, 10, 'report', 'v2.2', { reportOnly: true });
      expect(result.new_bugs).toBeGreaterThan(0);
      // In report mode, no files are actually created
      const openDir = join(projectRoot, '.planning', 'bugs', 'open');
      const bugFiles = readdirSync(openDir).filter(f => f.endsWith('.md'));
      expect(bugFiles.length).toBe(0);
    });
  });

  describe('scanMilestone', () => {
    it('scans all phases in a milestone', async () => {
      const projectRoot = setupTempProject();
      addPhase(projectRoot, 10, 'feature-a', STANDARD_VERIFICATION);
      addPhase(projectRoot, 11, 'feature-b', STRUCTURAL_VERIFICATION);
      const hunter = new BugHunter(projectRoot, sm);
      const results = await hunter.scanMilestone('v2.2');
      expect(results.length).toBe(2);
    });

    it('filters by specific phase number', async () => {
      const projectRoot = setupTempProject();
      addPhase(projectRoot, 10, 'feature-a', STANDARD_VERIFICATION);
      addPhase(projectRoot, 11, 'feature-b', STRUCTURAL_VERIFICATION);
      const hunter = new BugHunter(projectRoot, sm);
      const results = await hunter.scanMilestone('v2.2', { phase: 10 });
      expect(results.length).toBe(1);
      expect(results[0].phase).toBe(10);
    });

    it('returns empty array for milestone with no phases', async () => {
      const projectRoot = setupTempProject();
      const hunter = new BugHunter(projectRoot, sm);
      const results = await hunter.scanMilestone('v9.9');
      expect(results.length).toBe(0);
    });
  });
});

describe('Helper functions', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = join(tmpdir(), `helpers-test-${randomUUID()}`);
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    try {
      rmSync(tempDir, { recursive: true, force: true });
    } catch { /* ignore */ }
  });

  describe('generateBugSlug', () => {
    it('converts title to lowercase slug', () => {
      expect(generateBugSlug('Hello World Test')).toBe('hello-world-test');
    });

    it('removes special characters', () => {
      expect(generateBugSlug('Bug: Fix (ASAP)!')).toBe('bug-fix-asap');
    });

    it('truncates to 50 characters', () => {
      const longTitle = 'A'.repeat(100);
      expect(generateBugSlug(longTitle).length).toBeLessThanOrEqual(50);
    });

    it('returns untitled for empty input', () => {
      expect(generateBugSlug('')).toBe('untitled');
    });

    it('collapses multiple dashes', () => {
      expect(generateBugSlug('a---b')).toBe('a-b');
    });
  });

  describe('formatBugId', () => {
    it('formats single digit with zero padding', () => {
      expect(formatBugId(1)).toBe('BH-001');
    });

    it('formats double digit with zero padding', () => {
      expect(formatBugId(42)).toBe('BH-042');
    });

    it('formats triple digit without padding', () => {
      expect(formatBugId(123)).toBe('BH-123');
    });

    it('formats large numbers', () => {
      expect(formatBugId(1000)).toBe('BH-1000');
    });
  });

  describe('findPhaseDirectories', () => {
    it('finds phase directories in phases/', () => {
      const projectRoot = join(tempDir, 'proj');
      mkdirSync(join(projectRoot, '.planning', 'phases', '10-feature-a'), { recursive: true });
      mkdirSync(join(projectRoot, '.planning', 'phases', '11-feature-b'), { recursive: true });

      const result = findPhaseDirectories(projectRoot, 'v2.2');
      expect(result.length).toBe(2);
      expect(result[0].phase).toBe(10);
      expect(result[1].phase).toBe(11);
    });

    it('finds phase directories in archive/', () => {
      const projectRoot = join(tempDir, 'proj');
      mkdirSync(join(projectRoot, '.planning', 'archive', 'milestone-v2.2', '10-feature-a'), { recursive: true });

      const result = findPhaseDirectories(projectRoot, 'v2.2');
      expect(result.length).toBe(1);
      expect(result[0].phase).toBe(10);
    });

    it('deduplicates across archive and phases', () => {
      const projectRoot = join(tempDir, 'proj');
      mkdirSync(join(projectRoot, '.planning', 'archive', 'milestone-v2.2', '10-feature-a'), { recursive: true });
      mkdirSync(join(projectRoot, '.planning', 'phases', '10-feature-a'), { recursive: true });

      const result = findPhaseDirectories(projectRoot, 'v2.2');
      expect(result.length).toBe(1);
    });

    it('returns empty for non-existent milestone', () => {
      const projectRoot = join(tempDir, 'proj');
      mkdirSync(join(projectRoot, '.planning', 'phases'), { recursive: true });

      const result = findPhaseDirectories(projectRoot, 'v9.9');
      expect(result.length).toBe(0);
    });

    it('sorts by phase number', () => {
      const projectRoot = join(tempDir, 'proj');
      mkdirSync(join(projectRoot, '.planning', 'phases', '20-z'), { recursive: true });
      mkdirSync(join(projectRoot, '.planning', 'phases', '5-a'), { recursive: true });
      mkdirSync(join(projectRoot, '.planning', 'phases', '10-m'), { recursive: true });

      const result = findPhaseDirectories(projectRoot, 'v2.2');
      expect(result[0].phase).toBe(5);
      expect(result[1].phase).toBe(10);
      expect(result[2].phase).toBe(20);
    });
  });

  describe('findVerificationFiles', () => {
    it('finds standard verification file', () => {
      const phaseDir = join(tempDir, '10-test');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '10-VERIFICATION.md'), '# V');

      const files = findVerificationFiles(phaseDir, 10);
      expect(files.length).toBe(1);
    });

    it('finds structural verification file', () => {
      const phaseDir = join(tempDir, '10-test');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, '10-VERIFICATION.md'), '# V');
      writeFileSync(join(phaseDir, '10-STRUCTURAL-VERIFICATION.md'), '# SV');

      const files = findVerificationFiles(phaseDir, 10);
      expect(files.length).toBe(2);
    });

    it('falls back to any VERIFICATION file', () => {
      const phaseDir = join(tempDir, '10-test');
      mkdirSync(phaseDir, { recursive: true });
      writeFileSync(join(phaseDir, 'CUSTOM-VERIFICATION-REPORT.md'), '# V');

      const files = findVerificationFiles(phaseDir, 10);
      expect(files.length).toBe(1);
    });

    it('returns empty for missing directory', () => {
      const files = findVerificationFiles(join(tempDir, 'nonexistent'), 10);
      expect(files.length).toBe(0);
    });
  });
});
